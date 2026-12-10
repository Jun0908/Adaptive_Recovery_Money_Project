"""Verify a completed A40 grant run using public Testnet transactions."""
import argparse
import json
from hashlib import sha256
from pathlib import Path

import httpx

from .relief import escrow_memos
from .relief_ledger import Testnet, canonical


def verified_receipts(view, ledger):
    oracle = view["oracle"]
    digest = sha256(canonical(oracle["observations"])).hexdigest()
    if view["mode"] != "testnet" or view["asset"] != "RLUSD" or digest != oracle["evidence_sha256"]:
        raise ValueError("Expected a Testnet RLUSD run with matching oracle evidence")
    grants = []
    actual = {r["id"]: r for r in view["rows"]}
    if not actual or set(actual) != {r["id"] for r in view["policy"]}:
        raise ValueError("Incomplete grant set")
    for policy in view["policy"]:
        row = actual[policy["id"]]
        if row["status"] not in {"paid", "returned"}:
            raise ValueError(f"Settlement pending for {row['id']}")
        create, end = [ledger.lookup(row[k]) for k in ("create_hash", "settlement_hash")]
        for receipt, change in ((create, "CreatedNode"), (end, "DeletedNode")):
            if not receipt or not receipt.get("validated") or receipt["meta"]["TransactionResult"] != "tesSUCCESS":
                raise ValueError("Missing validated success")
            if not any(n.get(change, {}).get("LedgerIndex") == row["escrow_id"] and
                       n[change]["LedgerEntryType"] == "Escrow" for n in receipt["meta"]["AffectedNodes"]):
                raise ValueError("Escrow object mismatch")
        tx, settle = create["tx_json"], end["tx_json"]
        expected = "EscrowFinish" if row["status"] == "paid" else "EscrowCancel"
        if (tx["TransactionType"] != "EscrowCreate" or tx["Amount"] != ledger.amount(policy["amount"]) or
                tx["Account"] != view["wallets"][policy["donor"]] or tx["Destination"] != view["wallets"][policy["household"]] or
                tx.get("Memos") != escrow_memos(oracle, policy) or settle["TransactionType"] != expected or
                settle["Owner"] != tx["Account"] or settle["OfferSequence"] != tx["Sequence"]):
            raise ValueError("Transaction does not match donor policy and evidence")
        grants.append({**policy, "status": row["status"], "escrow_id": row["escrow_id"],
                       "create_hash": row["create_hash"], "create_ledger": create["ledger_index"],
                       "settlement_type": expected, "settlement_hash": row["settlement_hash"],
                       "settlement_ledger": end["ledger_index"]})
    return {"network": "XRPL Testnet", "asset": "RLUSD", "issuer": ledger.issuer, "event_id": oracle["id"],
            "evidence_sha256": digest, "score": oracle["score"], "grants": grants}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default="http://127.0.0.1:8787/api/relief")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    response = httpx.get(args.api, timeout=60)
    response.raise_for_status()
    result = verified_receipts(response.json(), Testnet({"seeds": {}}))
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
