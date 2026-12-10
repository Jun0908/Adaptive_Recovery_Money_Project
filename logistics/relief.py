import json
import os
import re
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from xrpl.core import keypairs
from xrpl.core.keypairs.exceptions import XRPLKeypairsException
from xrpl.wallet import Wallet

from .data import ROOT, load_dataset
from .relief_ledger import RIPPLE_EPOCH, LedgerError, Testnet, canonical, escrow_proof
from .relief_setup import save_private
from .simulation import ScenarioInput, find_routes, simulate

KIND = "relief-claim"
EVENT = "kesennuma-drill-v1"
CREDENTIAL = "41524D3A4B4553454E4E554D413A4452494C4C"
CLAIM_PREFIX = b"ARM/relief-claim/v1\x00"
ROLES = ("city", "foundation", "household-a", "household-b", "authority", "operator")
REGISTER = {"household-a": "peninsula", "household-b": "peninsula"}
DONOR_BUDGETS = {"city": 200, "foundation": 50}


class SignedClaim(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(strict=True, ge=1, le=1)
    network: str = Field(pattern="^xrpl-testnet$")
    type: str = Field(pattern="^relief-claim$")
    event_id: str = Field(pattern="^kesennuma-(drill-v1|a40-[0-9a-f]{12})$")
    claim_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    wallet: str = Field(pattern=r"^r[1-9A-HJ-NP-Za-km-z]{24,34}$")
    grants: list[str] = Field(min_length=1, max_length=2)
    expires_at: int = Field(strict=True, gt=0)
    nonce: str = Field(pattern=r"^[0-9a-f]{32}$")
    public_key: str = Field(pattern=r"^(?:ED|02|03)[0-9A-F]{64}$")
    signature: str = Field(pattern=r"^[0-9A-F]{128,144}$")


def verify_claim(claim, ticket):
    payload = claim.model_dump(exclude={"public_key", "signature"})
    try:
        return (payload == ticket and keypairs.derive_classic_address(claim.public_key) == claim.wallet and
                keypairs.is_valid_message(CLAIM_PREFIX + canonical(payload), bytes.fromhex(claim.signature),
                                          claim.public_key))
    except (ValueError, TypeError, XRPLKeypairsException):
        return False


def sign_claim(ticket, wallet):
    if wallet.classic_address != ticket["wallet"]:
        raise ValueError("The ticket belongs to another wallet")
    return {**ticket, "public_key": wallet.public_key,
            "signature": keypairs.sign(CLAIM_PREFIX + canonical(ticket), wallet.private_key)}


def score_road_reports(reports, observed_at):
    unique = {report["id"]: report for report in reports}
    observed = datetime.fromisoformat(observed_at)
    if len(unique) != len(reports) or not reports:
        return None
    for report in unique.values():
        try:
            age = (observed - datetime.fromisoformat(report["time"])).total_seconds()
        except (TypeError, ValueError, KeyError):
            return None
        if not 0 <= age <= 3600 or not report["confirmed"]:
            return None
    statuses = {}
    for report in unique.values():
        statuses.setdefault(report.get("road_id") or report["road"], set()).add(report["closed"])
    if any(len(values) > 1 for values in statuses.values()):
        return None
    return 30 if any(report["closed"] for report in unique.values()) else 0


def damage_snapshot(dataset):
    # Fixed audit fixture. J-SHIS layers are context for preparedness, not shaking observations.
    timestamp = "2026-12-10T10:10:00+09:00"
    result, _ = simulate(dataset, find_routes(dataset.graph, dataset.warehouses),
                         ScenarioInput(scenario="compound"))
    closed = set(result["closed_road_ids"])
    road = next((feature for feature in dataset.geo["features"]
                 if feature["properties"].get("kind") == "road" and feature["properties"].get("id") in closed), None)
    evaluated_at = "2026-12-10T10:20:00+09:00"
    reports = []
    if road:
        prop = road["properties"]
        road_id, name = prop["id"], prop["name"]
        at = "2026-12-10T10:16:00+09:00"
        reports.append({"id": "R-01", "event_id": EVENT, "zone": "peninsula", "time": at,
                        "source": "模擬現地報告", "kind": "simulated", "road": name, "road_id": road_id,
                        "coordinates": road["geometry"]["coordinates"][0], "confirmed": True, "closed": True,
                        "value": f"{at} 気仙沼市・唐桑方面。道路 {road_id}（{name}）の通行止めを確認。"})
    road_score = score_road_reports(reports, evaluated_at)
    observations = [
        {"id": "S-01", "event_id": EVENT, "zone": "peninsula", "time": timestamp, "kind": "simulated",
         "source": "模擬震度観測", "value": "6弱", "points": 40},
    ]
    observations.extend({**report, "points": road_score or 0} for report in reports)
    district = next(item for item in result["districts"] if item["id"] == "peninsula")
    isolated = district["scenario"] is None
    observations.append({"id": "G-01", "event_id": EVENT, "zone": "peninsula", "time": timestamp,
                         "kind": "modelled", "source": "NetworkX 配送シミュレーション",
                         "scenario": result["scenario"], "closed_road_ids": sorted(closed),
                         "value": "到達不能" if isolated else "到達可能", "points": 30 if isolated else 0})
    return {"id": EVENT, "zone": "peninsula", "rule": "2026-demo-1", "simulated": True,
            "isolated": isolated, "review_required": road_score is None,
            "evaluated_at": evaluated_at, "road_reports": reports, "dataset_mode": dataset.geo["mode"],
            "score": sum(item["points"] for item in observations),
            "observations": observations}


def historical_snapshot():
    path = ROOT / "data" / "oracle" / "tohoku-2011.json"
    evidence = json.loads(path.read_text(encoding="utf-8"))
    weights = {"jma_intensity": (5.5, 40), "offshore_tsunami_lower_bound_m": (3.0, 30)}
    for observation in evidence["observations"]:
        rule = weights.get(observation["indicator"])
        observation["points"] = (rule[1] if observation["measurement"] >= rule[0] else 0) if rule else None
    evidence["score"] = sum(row["points"] or 0 for row in evidence["observations"])
    return evidence


def replay_oracle(drill, evidence):
    *roads, route = drill["observations"][1:]
    return {**drill, "rule": "observed-2011-routing-replay-1", "profile": "historical_replay",
            "score": evidence["score"] + route["points"],
            "observations": [*evidence["observations"], *[{**road, "points": 0} for road in roads], route]}


def tsunami_oracle(dataset, history):
    result, _ = simulate(dataset, find_routes(dataset.graph, dataset.warehouses), ScenarioInput(scenario="tsunami"))
    district = next(row for row in result["districts"] if row["id"] == "peninsula")
    policy = dataset.geo["flood_policy"]
    closed = set(result["closed_road_ids"])
    baseline = district["baseline"]
    after = district["scenario"]
    affected = [key for key in (baseline or {}).get("road_ids", []) if key in closed]
    roads = [{"id": key, "osm_way_ids": dataset.roads[key]["osm_way_ids"],
              "depth_band_m": dataset.roads[key]["depth_band_m"]} for key in affected]
    route = {"id": "G-01", "kind": "modelled", "scenario": "tsunami", "zone": "peninsula",
             "source": policy["version"], "closed_road_ids": sorted(closed), "policy": policy,
             "baseline_route": baseline, "scenario_route": after, "affected_route_segments": roads,
             "value": "到達可能" if after else "到達不能", "points": 30 if baseline and not after else 0}
    observations = [*history["observations"], route]
    digest = sha256(canonical(observations)).hexdigest()
    return {"id": "kesennuma-a40-" + digest[:12], "profile": "historical_replay", "rule": policy["policy"],
            "zone": "peninsula", "dataset_mode": dataset.geo["mode"], "isolated": bool(baseline and not after),
            "score": history["score"] + route["points"], "review_required": baseline is None,
            "grant_amounts": {"base": 2, "isolated-top-up": 1},
            "road_reports": [], "observations": observations, "evidence_sha256": digest}


def allocations(oracle):
    if oracle.get("review_required"):
        return []
    base = [
        {"id": "city-a", "donor": "city", "household": "household-a", "amount": 100, "rule": "base"},
        {"id": "city-b", "donor": "city", "household": "household-b", "amount": 100, "rule": "base"},
    ]
    if oracle["isolated"] and oracle["score"] >= 70:
        base.insert(1, {"id": "foundation-a", "donor": "foundation", "household": "household-a",
                        "amount": 50, "rule": "isolated-top-up"})
    amounts = oracle.get("grant_amounts", {})
    return [{**row, "amount": amounts.get(row["rule"], row["amount"]),
             "funding_key": f"{oracle['id']}/{row['household']}/{row['donor']}/{row['rule']}"}
            for row in base if REGISTER.get(row["household"]) == oracle["zone"]]


def donor_totals(rows):
    return {role: sum(row["amount"] for row in rows if row["donor"] == role)
            for role in dict.fromkeys(row["donor"] for row in rows)}


def escrow_memos(oracle, row):
    reference = "/".join(filter(None, [oracle["id"], row["id"], oracle.get("evidence_sha256")]))
    return [{"Memo": {"MemoData": reference.encode().hex().upper()}}]


class Relief:
    def __init__(self, dataset):
        self.historical = historical_snapshot()
        self.lock = threading.RLock()
        self.admin = os.getenv("RELIEF_ADMIN_TOKEN")
        self.draft = None
        config_path = os.getenv("RELIEF_CONFIG")
        self.net = Testnet(json.loads(Path(config_path).read_text(encoding="utf-8"))) if config_path else None
        default_file = "relief-live.json" if self.net else "relief-practice.json"
        self.path = Path(os.getenv("RELIEF_STATE", str(ROOT / "data/local" / default_file)))
        self.binding = [self.net.issuer, self.net.currency, *[self.net.account(role) for role in ROLES]] if self.net else []
        self.state = {"binding": self.binding, "grants": {}, "tickets": {}, "journal": {}, "id_check": {}}
        if self.path.exists():
            self.state = json.loads(self.path.read_text(encoding="utf-8"))
            if self.state["binding"] != self.binding:
                raise ValueError("RELIEF_STATE belongs to a different set of wallets")
        if "oracle" in self.state:
            self.oracle = self.state["oracle"]
        elif self.state["grants"]:
            # Completed grants from before oracle versioning used the bundled drill inputs.
            self.oracle = damage_snapshot(load_dataset(""))
        else:
            synthetic = os.getenv("RELIEF_ORACLE_PROFILE") == "synthetic_drill"
            if dataset.geo.get("flood_policy") and not synthetic:
                self.oracle = tsunami_oracle(dataset, self.historical)
            else:
                drill = damage_snapshot(dataset)
                self.oracle = drill if synthetic else replay_oracle(drill, self.historical)
        self.practice_wallet = None
        if not self.net:
            self.practice_wallet = Wallet.from_seed(self.state["practice_seed"]) if "practice_seed" in self.state else Wallet.create()
            self.state["practice_seed"] = self.practice_wallet.seed

    def save(self):
        save_private(self.path, self.state)

    def check_admin(self, request):
        if self.net and (not self.admin or not secrets_equal(request.headers.get("X-Relief-Admin"), self.admin)):
            raise HTTPException(403, "Testnet operator approval token is required")

    def public(self):
        with self.lock:
            rows = [{key: value for key, value in grant.items() if key not in {"fulfillment", "condition", "claim_id"}}
                    for grant in self.state["grants"].values()]
            count = lambda states: sum(row["amount"] for row in rows if row["status"] in states)
            return {"mode": "testnet" if self.net else "practice", "asset": self.net.asset if self.net else "Simulated RLUSD",
                    "road_purchase_enabled": bool(self.net and os.getenv("ROAD_REPORT_URL")
                                                  and {"research", "road-report"} <= self.net.wallets.keys()),
                    "oracle": self.oracle, "historical_oracle": self.historical,
                    "rows": rows, "policy": allocations(self.oracle),
                    "households": [{"id": role, "zone": zone,
                                    **self.state["id_check"].get(role, {})} for role, zone in REGISTER.items()],
                    "wallets": {role: self.net.account(role) for role in ROLES[:4]} if self.net else {},
                    "summary": {"allocated": count({"locked", "paid", "expired", "returned"}),
                                "locked": count({"locked", "expired"}), "paid": count({"paid"}),
                                "expired": count({"expired"}), "returned": count({"returned"})}}

    def now(self):
        return int(self.net.ledger()["close_time"]) + RIPPLE_EPOCH if self.net else int(time.time())

    def transact(self, name, role, fields):
        journal = self.state["journal"]
        if name not in journal:
            if any(entry.get("role") == role and "receipt" not in entry for entry in journal.values()):
                return None
            first = int(self.net.ledger()["ledger_index"])
            journal[name] = {**self.net.prepare(role, fields), "first_ledger": first, "role": role}
            self.save()
        pending = journal[name]
        if "receipt" not in pending:
            try:
                receipt = self.net.submit(pending)
            except LedgerError as error:
                if str(error) == "Transaction expired without validation":
                    del journal[name]
                    self.save()
                raise
            if receipt is None:
                return None
            pending["receipt"] = receipt
            self.save()
        receipt = pending["receipt"]
        if receipt["result"] != "tesSUCCESS":
            raise LedgerError(receipt["result"])
        return receipt

    def credential(self, household, ledger_index="validated"):
        key = {"subject": self.net.account(household), "issuer": self.net.account("authority"),
               "credential_type": CREDENTIAL}
        try:
            result = self.net.rpc("ledger_entry", credential=key, ledger_index=ledger_index)
        except LedgerError as error:
            if str(error) in {"entryNotFound", "objectNotFound"}:
                return None
            raise
        return result["node"]

    def id_check(self, household, issue=False, generation="", lifetime=86400):
        # The synthetic register binds a household and zone to a signing account.
        if REGISTER.get(household) != self.oracle["zone"]:
            return False
        wallet = self.net.wallets[household]
        if sum(self.net.account(role) == wallet.classic_address for role in REGISTER) != 1:
            return False
        if issue and household not in self.state["id_check"]:
            challenge = f"{self.oracle['id']}/{household}/{uuid4().hex}".encode()
            signature = bytes.fromhex(keypairs.sign(challenge, wallet.private_key))
            if (keypairs.derive_classic_address(wallet.public_key) != wallet.classic_address or
                    not keypairs.is_valid_message(challenge, signature, wallet.public_key)):
                raise LedgerError("Wallet ownership proof failed")
            self.state["id_check"][household] = {"zone": self.oracle["zone"], "wallet": wallet.classic_address,
                                                 "wallet_proof_sha256": sha256(challenge + signature).hexdigest()}
            self.save()
        node = self.credential(household)
        if not node and issue:
            self.transact("issue-" + household + generation, "authority", {
                "TransactionType": "CredentialCreate", "Subject": wallet.classic_address,
                "CredentialType": CREDENTIAL,
                "Expiration": self.now() - RIPPLE_EPOCH + lifetime,
            })
            return False
        if node and "issue-" + household + generation in self.state["journal"]:
            self.transact("issue-" + household + generation, "authority", {})
        if (not node or node.get("Subject") != wallet.classic_address
                or node.get("Issuer") != self.net.account("authority") or node.get("CredentialType") != CREDENTIAL
                or node.get("Expiration", 0) <= self.now() - RIPPLE_EPOCH):
            return False
        if "accept-" + household + generation in self.state["journal"]:
            self.transact("accept-" + household + generation, household, {})
        if not node.get("Flags", 0) & 0x00010000:
            if issue:
                self.transact("accept-" + household + generation, household, {"TransactionType": "CredentialAccept",
                              "Issuer": self.net.account("authority"), "CredentialType": CREDENTIAL})
            return False
        record = self.state["id_check"].get(household, {})
        if record.get("wallet") != wallet.classic_address:
            return False
        evidence = {"credential_id": node["index"], "credential_hash": node["PreviousTxnID"],
                    "credential_ledger": node["PreviousTxnLgrSeq"],
                    "credential_expires_at": node["Expiration"] + RIPPLE_EPOCH}
        if any(record.get(key) != value for key, value in evidence.items()):
            record.update(evidence)
            self.save()
        return True

    def renew_credential(self, household, min_valid_seconds):
        with self.lock:
            if not self.net:
                raise HTTPException(409, "Credential renewal requires Testnet")
            if household not in REGISTER or REGISTER[household] != self.oracle["zone"]:
                raise HTTPException(404, "The household is outside the registered district")
            renewals = self.state.setdefault("credential_renewals", {})
            pending = renewals.get(household)
            if not pending:
                if self.id_check(household):
                    record = self.state["id_check"][household]
                    if record["credential_expires_at"] - self.now() >= min_valid_seconds:
                        return {"status": "valid", **record}
                node = self.credential(household)
                pending = renewals[household] = {"generation": "-" + uuid4().hex, "delete": bool(node)}
                self.save()
            generation = pending["generation"]
            if pending["delete"]:
                if not self.transact("delete-" + household + generation, "authority", {
                    "TransactionType": "CredentialDelete",
                    "Subject": self.net.account(household), "CredentialType": CREDENTIAL,
                }):
                    return {"status": "pending"}
                pending["delete"] = False
                self.save()
            if not self.id_check(household, issue=True, generation=generation, lifetime=7 * 86400):
                return {"status": "pending"}
            del renewals[household]
            self.save()
            return {"status": "valid", **self.state["id_check"][household]}

    def preview(self, rows, expiry_seconds=150):
        now = self.now()
        return [{**row, "expires_at": now + (expiry_seconds if row["id"] == "city-b" else 3600)}
                for row in rows]

    def allocate(self, expiry_seconds, plan_id=None, *, require_preview=False):
        with self.lock:
            if not self.state["grants"]:
                if self.oracle["review_required"]:
                    raise LedgerError("Oracle observations require review")
                rows = allocations(self.oracle)
                if not rows:
                    raise HTTPException(409, "No households qualify for the current oracle")
                if require_preview:
                    if not self.draft or self.draft["id"] != plan_id:
                        raise HTTPException(409, "Review a current transaction plan before approving")
                    preview = self.draft["rows"]
                    if min(row["expires_at"] for row in preview) <= self.now() + 15:
                        raise HTTPException(409, "The reviewed plan expired. Request an updated plan.")
                    if [{key: row[key] for key in rows[0]} for row in preview] != rows:
                        raise HTTPException(409, "The current donor rules differ from the reviewed plan")
                else:
                    preview = self.preview(rows, expiry_seconds)
                if self.net:
                    issuer = self.net.rpc("account_info", account=self.net.issuer, ledger_index="validated")
                    if not issuer["account_flags"].get("allowTrustLineLocking"):
                        raise LedgerError("The issuer has not enabled token escrow")
                    for role, required in donor_totals(rows).items():
                        if required > DONOR_BUDGETS[role] or self.net.balance(role) < required:
                            raise LedgerError(f"{role} needs {required} {self.net.asset} and a funded Trust Line")
                    for household in {row["household"] for row in rows}:
                        if not self.net.line(household):
                            raise LedgerError(f"{household} needs a Trust Line for {self.net.asset}")
                self.state["oracle"] = self.oracle
                for row in preview:
                    condition, proof = escrow_proof()
                    grant = {**row, "condition": condition, "fulfillment": proof, "status": "planned"}
                    self.state["grants"][row["id"]] = grant
                self.save()
            self.advance_allocation()
            return self.public()

    def advance_allocation(self):
        for grant in self.state["grants"].values():
            if grant["status"] != "planned":
                continue
            if self.net:
                if grant["household"] in self.state.get("credential_renewals", {}):
                    continue
                if not self.id_check(grant["household"], issue=True):
                    continue
                receipt = self.transact("create-" + grant["id"], grant["donor"], {
                    "TransactionType": "EscrowCreate", "Destination": self.net.account(grant["household"]),
                    "Amount": self.net.amount(grant["amount"]), "Condition": grant["condition"],
                    "CancelAfter": grant["expires_at"] - RIPPLE_EPOCH,
                    "Memos": escrow_memos(self.oracle, grant),
                })
                if not receipt:
                    continue
                info = self.net.lookup(receipt["hash"])
                escrow = next(node["CreatedNode"] for node in receipt["nodes"]
                              if node.get("CreatedNode", {}).get("LedgerEntryType") == "Escrow")
                grant.update(create_hash=receipt["hash"], ledger=receipt["ledger"],
                             escrow_id=escrow["LedgerIndex"], sequence=info["tx_json"]["Sequence"])
            grant["status"] = "locked"
            self.save()

    def ticket(self):
        with self.lock:
            rows = [row for row in self.state["grants"].values() if row["household"] == "household-a"]
            if not rows or not all(row["status"] == "locked" for row in rows):
                raise HTTPException(409, "Household A's grants must be locked before exporting a claim")
            wallet = self.net.wallets["household-a"] if self.net else self.practice_wallet
            ticket = {"version": 1, "network": "xrpl-testnet", "type": KIND, "event_id": self.oracle["id"],
                      "claim_id": uuid4().hex, "wallet": wallet.classic_address,
                      "grants": [row["id"] for row in rows], "expires_at": min(row["expires_at"] for row in rows),
                      "nonce": uuid4().hex}
            self.state["tickets"][ticket["claim_id"]] = ticket
            self.save()
            return sign_claim(ticket, wallet)

    def claim(self, claim):
        with self.lock:
            ticket = self.state["tickets"].get(claim.claim_id)
            if not ticket or not verify_claim(claim, ticket):
                raise HTTPException(422, "Claim signature or authorization is invalid")
            rows = [self.state["grants"][key] for key in claim.grants]
            if not all(row["status"] == "paid" for row in rows):
                if self.now() >= claim.expires_at:
                    raise HTTPException(409, "Claim expired")
                if self.net and not self.id_check("household-a"):
                    raise HTTPException(409, "Household credential is no longer valid")
                for row in rows:
                    if row["status"] == "locked":
                        row.setdefault("claim_id", claim.claim_id)
                self.save()
                self.settle()
            return {"claim_id": claim.claim_id,
                    "status": "paid" if all(row["status"] == "paid" for row in rows) else "pending",
                    "mode": "testnet" if self.net else "practice",
                    "settlements": [
                        {"grant_id": row["id"], "donor": row["donor"],
                         "hash": row["settlement_hash"], "ledger": row["settlement_ledger"]}
                        for row in rows
                        if row["status"] == "paid" and row.get("claim_id") == claim.claim_id
                        and row.get("settlement_hash")
                    ]}

    def settle(self):
        if not any(row["status"] in {"locked", "expired"} for row in self.state["grants"].values()):
            return
        now = self.now()
        checked_credential = None
        for row in self.state["grants"].values():
            if row["status"] not in {"locked", "expired"}:
                continue
            expired = now >= row["expires_at"]
            pending_finish = self.state["journal"].get("finish-" + row["id"])
            if not expired and "claim_id" not in row:
                continue
            if self.net:
                if not expired and not pending_finish:
                    if checked_credential is None:
                        checked_credential = self.id_check("household-a")
                    if not checked_credential:
                        continue
                if pending_finish and expired:
                    tx = self.net.lookup(pending_finish["hash"])
                    if tx and tx.get("validated"):
                        pending_finish["receipt"] = self.net.receipt(tx)
                        if pending_finish["receipt"]["result"] == "tesSUCCESS":
                            row.update(status="paid", settlement_hash=pending_finish["hash"],
                                       settlement_ledger=pending_finish["receipt"]["ledger"])
                            self.save()
                            continue
                    elif not pending_finish.get("receipt"):
                        # Reconcile the outstanding operator sequence before creating its cancellation.
                        try:
                            self.transact("finish-" + row["id"], "operator", {})
                        except LedgerError:
                            if "finish-" + row["id"] in self.state["journal"] and "receipt" not in pending_finish:
                                raise
                        continue
                if expired and row["status"] != "expired":
                    row["status"] = "expired"
                    self.save()
                    continue
                fields = {"TransactionType": "EscrowCancel" if expired else "EscrowFinish",
                          "Owner": self.net.account(row["donor"]), "OfferSequence": row["sequence"]}
                if not expired:
                    fields.update(Condition=row["condition"], Fulfillment=row["fulfillment"])
                receipt = self.transact(("cancel-" if expired else "finish-") + row["id"], "operator", fields)
                if not receipt:
                    continue
                row["settlement_hash"] = receipt["hash"]
                row["settlement_ledger"] = receipt["ledger"]
            elif expired and row["status"] != "expired":
                row["status"] = "expired"
                self.save()
                continue
            row["status"] = "returned" if expired else "paid"
            self.save()

    def tick(self):
        with self.lock:
            self.advance_allocation()
            self.settle()
            return self.public()


def secrets_equal(left, right):
    import hmac
    return hmac.compare_digest((left or "").encode(), right.encode())


def relief_router(service):
    router = APIRouter(prefix="/api/relief")

    def guard(action, *args):
        try:
            return action(*args)
        except LedgerError as error:
            raise HTTPException(503, str(error)) from error
        except (httpx.HTTPError, OSError) as error:
            raise HTTPException(503, "The Testnet request can be retried") from error

    @router.get("")
    def dashboard():
        return service.public()

    @router.post("/allocate")
    def allocate(request: Request, expires_in: int = 150, plan_id: str | None = None):
        service.check_admin(request)
        if not 30 <= expires_in <= 3600:
            raise HTTPException(422, "Expiration must be 30–3600 seconds")
        return guard(lambda: service.allocate(expires_in, plan_id, require_preview=service.net is not None))

    @router.post("/ticket")
    def ticket(request: Request):
        service.check_admin(request)
        return guard(service.ticket)

    @router.post("/credential/{household}/renew")
    def renew(household: str, request: Request, min_valid_seconds: int = 43200):
        service.check_admin(request)
        if not 0 <= min_valid_seconds <= 86400:
            raise HTTPException(422, "Choose a minimum validity between 0 and 86400 seconds")
        return guard(service.renew_credential, household, min_valid_seconds)

    @router.post("/agent")
    def agent(request: Request):
        from .relief_agent import agent_plan

        service.check_admin(request)
        return agent_plan(service)

    @router.post("/claim")
    def claim(message: SignedClaim):
        return guard(service.claim, message)

    @router.post("/tick")
    def tick(request: Request):
        service.check_admin(request)
        return guard(service.tick)

    return router


@asynccontextmanager
async def relief_worker(service):
    import asyncio
    import logging

    async def loop():
        while True:
            try:
                await asyncio.to_thread(service.tick)
            except Exception as error:
                logging.getLogger(__name__).warning("Relief reconciliation will retry: %s", type(error).__name__)
            await asyncio.sleep(6)

    task = asyncio.create_task(loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
