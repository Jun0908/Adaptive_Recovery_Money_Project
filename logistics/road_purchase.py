"""Buy a signed road report with an invoice-bound RLUSD Payment on XRPL Testnet."""
import base64
import binascii
import json
import os
import re
import subprocess
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from hashlib import sha256

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from xrpl.core import keypairs
from xrpl.core.binarycodec import decode
from xrpl.models.transactions import Transaction

from .delivery_agent import select_action
from .relief import allocations
from .relief_ledger import ISSUER, RLUSD, LedgerError, canonical
from .simulation import ScenarioInput, find_routes, simulate

FACILITATOR = "https://xrpl-facilitator-testnet.t54.ai"
NETWORK = "xrpl:1"
ROAD = "osm-590"
PRICE = "0.01"
SOURCE_TAG = 804681468
REPORT_PREFIX = b"ARM/paid-road-report/v1\x00"


def encode_header(value):
    return base64.b64encode(canonical(value)).decode("ascii")


def read_header(value):
    if not value or len(value) > 16000:
        raise ValueError("Missing or oversized x402 header")
    decoded = json.loads(base64.b64decode(value, validate=True))
    if not isinstance(decoded, dict):
        raise ValueError("Expected an x402 object")
    return decoded


def exact_requirements(quote, payee):
    if quote["x402Version"] != 2:
        raise ValueError("Unexpected x402 version")
    matching = [row for row in quote["accepts"] if (row.get("scheme"), row.get("network"),
                row.get("asset"), row.get("payTo")) == ("exact", NETWORK, RLUSD, payee)]
    if len(matching) != 1:
        raise ValueError("A single official Testnet RLUSD quote is required")
    terms = matching[0]
    extra = terms["extra"]
    if not isinstance(terms["amount"], str) or type(terms["maxTimeoutSeconds"]) is not int:
        raise ValueError("Invalid payment amount or timeout")
    value = Decimal(terms["amount"])
    if (not value.is_finite() or not 0 < value <= Decimal(PRICE)
            or extra.get("issuer") != ISSUER
            or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", extra["invoiceId"])
            or extra.get("sourceTag") != SOURCE_TAG or "destinationTag" in extra
            or not 1 <= terms["maxTimeoutSeconds"] <= 600):
        raise ValueError("Quote is outside the authorized payment terms")
    return terms


def payment_fields(terms):
    return {"TransactionType": "Payment", "Destination": terms["payTo"],
            "Amount": {"currency": RLUSD, "issuer": ISSUER, "value": terms["amount"]},
            "SourceTag": SOURCE_TAG, "InvoiceID": sha256(terms["extra"]["invoiceId"].encode()).hexdigest().upper()}


def require_payment(tx, terms, payer):
    expected = payment_fields(terms)
    actual = {**tx, "Amount": tx.get("Amount", tx.get("DeliverMax"))}
    if (actual.get("Account") != payer or any(actual.get(key) != value for key, value in expected.items()
            if key != "Amount") or actual["Amount"] != expected["Amount"]
            or actual.get("Flags", 0) & 0x00020000 or actual.get("Paths") or actual.get("SendMax")
            or not 0 < int(actual["Fee"]) <= 100):
        raise ValueError("Payment differs from the accepted quote")


def expired_without_payment(net, invoice):
    first = invoice.get("first_ledger")
    last = invoice["last_ledger"]
    if first is None or int(net.ledger()["ledger_index"]) <= last or net.lookup(invoice["hash"]):
        return False
    ranges = net.rpc("server_info")["info"]["complete_ledgers"]
    return any(int(lo) <= first and int(hi) >= last
               for lo, hi in (span.split("-") for span in ranges.split(",") if "-" in span))


def verify_report(report, public_key, invoice):
    payload = {key: value for key, value in report.items() if key != "signature"}
    age = (datetime.now(UTC) - datetime.fromisoformat(payload["observed_at"])).total_seconds()
    if (payload.get("invoice_id") != invoice or payload.get("road_id") != ROAD
            or payload.get("status") not in {"open", "closed"} or not 0 <= age <= 3600
            or not keypairs.is_valid_message(REPORT_PREFIX + canonical(payload),
                                              bytes.fromhex(report["signature"]), public_key)):
        raise ValueError("Invalid, stale or unrelated road report")
    return payload


def route_comparison(dataset, oracle, report):
    baseline = find_routes(dataset.graph, dataset.warehouses)
    result = {}
    for scenario in ("manual", "tsunami"):
        assessments = {}
        for state, closed in (("before", True), ("after", report["status"] == "closed")):
            simulation, _ = simulate(dataset, baseline, ScenarioInput(
                scenario=scenario, closed_road_ids=[ROAD] if closed else []))
            district = next(row for row in simulation["districts"] if row["id"] == "peninsula")
            route = district["scenario"]
            isolated = bool(district["baseline"] and not route)
            score = oracle["score"] - (30 if oracle["isolated"] else 0) + (30 if isolated else 0)
            rows = allocations({**oracle, "isolated": isolated, "score": score})
            assessments[state] = {"road": "unconfirmed" if state == "before" else report["status"],
                                  "isolated": isolated, "minutes": route["minutes"] if route else None,
                                  "score": score, "foundation_RLUSD": None if state == "before" else next(
                                      (row["amount"] for row in rows if row["donor"] == "foundation"), 0)}
        result[scenario] = assessments
    return result


def road_purchase_router(service, dataset):
    router = APIRouter(prefix="/api/relief")

    @router.post("/road-report")
    def purchase(request: Request):
        service.check_admin(request)
        url = os.getenv("ROAD_REPORT_URL")
        if not service.net or not url or not {"research", "road-report"} <= service.net.wallets.keys():
            raise HTTPException(409, "Configure a Testnet research wallet, report provider, and report URL")
        net = service.net
        try:
            with service.lock, httpx.Client(timeout=18) as client:
                table = service.state.setdefault("road_purchase", {})
                if table.get("result"):
                    return table["result"]
                saved = table.get("invoice")
                if not saved:
                    response = client.get(url)
                    if response.status_code != 402:
                        raise ValueError("The configured seller did not issue an HTTP 402 invoice")
                    quote = read_header(response.headers.get("PAYMENT-REQUIRED"))
                    terms = exact_requirements(quote, net.account("road-report"))
                    if quote["resource"]["url"] != url:
                        raise ValueError("The invoice resource differs from the configured report URL")
                    decision = select_action(
                        "The bridge is unconfirmed. Select obtain_road_evidence if this exact quote is within "
                        "the approved research budget and confirmation can change routing. Otherwise hold.",
                        {"road": ROAD, "amount": terms["amount"], "currency": "Testnet RLUSD",
                         "max": PRICE, "road_status": "unconfirmed"}, ("obtain_road_evidence", "hold"),
                    )
                    if decision == "hold":
                        return {"status": "hold", "road": ROAD, "reason": "agent_held"}
                    first_ledger = int(net.ledger()["ledger_index"])
                    signed = net.prepare("research", payment_fields(terms))
                    require_payment(decode(signed["blob"]), terms, net.account("research"))
                    saved = table["invoice"] = {"terms": terms, **signed, "url": url, "first_ledger": first_ledger}
                    service.save()
                if saved["url"] != url:
                    raise ValueError("The report URL changed while the original invoice was open")
                terms = saved["terms"]
                resource = {"url": url, "description": "Karakuwa road report", "mimeType": "application/json"}
                proof = {"x402Version": 2, "resource": resource, "accepted": terms,
                         "payload": {"signedTxBlob": saved["blob"], "invoiceId": terms["extra"]["invoiceId"]}}
                paid = client.get(url, headers={"PAYMENT-SIGNATURE": encode_header(proof)})
                if paid.status_code == 402:
                    detail = paid.json()
                    if expired_without_payment(net, saved):
                        del table["invoice"]
                        service.save()
                    return {"status": "hold", "road": ROAD, "reason": detail.get("reason") or "settlement_pending_or_rejected",
                            "payment": {"hash": saved["hash"], "amount": terms["amount"]}}
                paid.raise_for_status()
                receipt = read_header(paid.headers.get("PAYMENT-RESPONSE"))
                if (receipt.get("success") is not True or receipt.get("network") != NETWORK
                        or receipt.get("transaction") != saved["hash"]):
                    raise ValueError("Payment receipt is not bound to the signed transaction")
                tx = net.lookup(saved["hash"])
                if not tx or not tx.get("validated") or tx["meta"]["TransactionResult"] != "tesSUCCESS":
                    return {"status": "hold", "road": ROAD, "reason": "testnet_validation_pending"}
                require_payment(tx["tx_json"], terms, net.account("research"))
                report = paid.json()
                evidence = verify_report(report, net.wallets["road-report"].public_key, terms["extra"]["invoiceId"])
                result = {"status": "verified", "road": ROAD, "report": evidence,
                          "report_sha256": sha256(canonical(report)).hexdigest(),
                          "payment": {"hash": saved["hash"], "ledger": tx["ledger_index"],
                                      "amount": terms["amount"], "asset": "Testnet RLUSD"},
                          "routing": route_comparison(dataset, service.oracle, evidence)}
                table["result"] = result
                service.save()
                return result
        except (ValueError, TypeError, KeyError, LedgerError, OSError, httpx.HTTPError,
                binascii.Error, subprocess.SubprocessError, InvalidOperation):
            return {"status": "hold", "road": ROAD, "reason": "road_evidence_unavailable"}

    @router.get("/road-report-fixture")
    def fixture(request: Request):
        if (os.getenv("ROAD_REPORT_FIXTURE") != "1" or not service.net
                or not {"research", "road-report"} <= service.net.wallets.keys()):
            raise HTTPException(404)
        net = service.net
        merchant = net.wallets["road-report"]
        payer = net.account("research")
        invoice = os.getenv("ROAD_REPORT_INVOICE", "karakuwa-osm-590-drill-v1")
        terms = {"scheme": "exact", "network": NETWORK, "asset": RLUSD, "payTo": merchant.classic_address,
                 "amount": PRICE, "maxTimeoutSeconds": 180,
                 "extra": {"invoiceId": invoice, "issuer": ISSUER, "sourceTag": SOURCE_TAG}}
        resource = {"url": str(request.url), "description": "Karakuwa road report", "mimeType": "application/json"}
        envelope = {"x402Version": 2, "resource": resource, "accepts": [terms]}
        required = {"PAYMENT-REQUIRED": encode_header(envelope)}
        provided = request.headers.get("PAYMENT-SIGNATURE")
        if not provided:
            return JSONResponse({"status": "payment_required"}, status_code=402, headers=required)
        try:
            proof = read_header(provided)
            if (proof["accepted"] != terms or proof["x402Version"] != 2
                    or proof["payload"].get("invoiceId") != invoice):
                raise ValueError("Unexpected invoice")
            payment = decode(proof["payload"]["signedTxBlob"])
            require_payment(payment, terms, payer)
            tx_hash = Transaction.from_xrpl(payment).get_hash()
            tx = net.lookup(tx_hash)
            if not tx or not tx.get("validated"):
                body = {"x402Version": 2, "paymentPayload": proof, "paymentRequirements": terms}
                with httpx.Client(base_url=FACILITATOR, timeout=12) as client:
                    checked = client.post("/verify", json=body)
                    checked.raise_for_status()
                    verification = checked.json()
                    if verification.get("isValid") is not True:
                        return JSONResponse({"status": "verification_rejected",
                                             "reason": verification.get("invalidReason")}, status_code=402, headers=required)
                    settled = client.post("/settle", json=body)
                    settled.raise_for_status()
                    tx = net.lookup(tx_hash)
            if not tx or not tx.get("validated") or tx["meta"]["TransactionResult"] != "tesSUCCESS":
                return JSONResponse({"status": "pending"}, status_code=402, headers=required)
            require_payment(tx["tx_json"], terms, payer)
            report = {"road_id": ROAD, "invoice_id": invoice, "status": "open", "kind": "signed_simulation",
                      "observed_at": datetime.now(UTC).isoformat()}
            signature = keypairs.sign(REPORT_PREFIX + canonical(report), merchant.private_key)
            return JSONResponse({**report, "signature": signature}, headers={"PAYMENT-RESPONSE": encode_header({
                "success": True, "transaction": tx_hash, "network": NETWORK, "payer": payer,
            })})
        except (ValueError, TypeError, KeyError, LedgerError, OSError, httpx.HTTPError, binascii.Error):
            return JSONResponse({"status": "unavailable"}, status_code=402, headers=required)

    return router
