from copy import deepcopy
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from xrpl.wallet import Wallet

from logistics import data
from logistics.data import load_dataset
from logistics.main import create_app
from logistics.relief import Relief, allocations, damage_snapshot, historical_snapshot, score_road_reports
from logistics.relief import CREDENTIAL, DONOR_BUDGETS, donor_totals
from logistics.relief_ledger import RIPPLE_EPOCH, LedgerError


def test_expired_credential_renewal_survives_a_validated_delete(tmp_path, monkeypatch):
    monkeypatch.setenv("RELIEF_STATE", str(tmp_path / "renew.json"))
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    service = Relief(load_dataset(""))
    wallets = {role: Wallet.create() for role in ("household-a", "household-b", "authority")}
    service.net = SimpleNamespace(wallets=wallets, account=lambda role: wallets[role].classic_address)
    current = 1_800_000_000
    monkeypatch.setattr(service, "now", lambda: current)
    node = {"Subject": service.net.account("household-a"), "Issuer": service.net.account("authority"),
            "CredentialType": CREDENTIAL, "Expiration": current - RIPPLE_EPOCH - 1,
            "Flags": 0x00010000, "index": "credential", "PreviousTxnID": "old", "PreviousTxnLgrSeq": 1}
    rows = dict(node)
    transactions = []

    def transact(name, role, fields):
        kind = fields["TransactionType"]
        transactions.append((name, kind))
        if kind == "CredentialDelete":
            rows.clear()
        elif kind == "CredentialCreate":
            rows.update(node, Flags=0, Expiration=fields["Expiration"])
        else:
            rows.update(Flags=0x00010000, PreviousTxnID="new", PreviousTxnLgrSeq=4)
        return {"result": "tesSUCCESS"}

    monkeypatch.setattr(service, "transact", transact)
    monkeypatch.setattr(service, "credential", lambda _: rows or None)
    assert not service.id_check("household-a")
    assert service.renew_credential("household-a", 0)["status"] == "pending"
    assert service.renew_credential("household-a", 0)["status"] == "pending"
    result = service.renew_credential("household-a", 0)
    assert result["credential_hash"] == "new"
    assert result["credential_expires_at"] == current + 7 * 86400
    assert service.renew_credential("household-a", 0) == result
    assert [kind for _, kind in transactions] == ["CredentialDelete", "CredentialCreate", "CredentialAccept"]
    assert all(name.count("-") >= 3 for name, _ in transactions)


def test_signed_claim_and_expiry_survive_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("RELIEF_STATE", str(tmp_path / "relief.json"))
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    now = [1_800_000_000]
    monkeypatch.setattr(Relief, "now", lambda self: now[0])
    data = load_dataset("")
    client = TestClient(create_app(data))
    assert client.post("/api/relief/allocate?expires_in=30").json()["summary"]["allocated"] == 250
    evidence = client.get("/api/relief").json()
    assert evidence["oracle"]["profile"] == "historical_replay"
    assert evidence["historical_oracle"]["score"] == 70
    assert next(row for row in evidence["oracle"]["observations"] if row["id"] == "R-01")["points"] == 0
    signed = client.post("/api/relief/ticket").json()
    changed = {**signed, "grants": ["city-a"]}
    assert client.post("/api/relief/claim", json=changed).status_code == 422
    assert client.post("/api/relief/claim", json=signed).json()["status"] == "paid"
    client = TestClient(create_app(data))
    assert client.post("/api/relief/claim", json=signed).json()["status"] == "paid"
    assert client.post("/api/relief/allocate").json()["summary"]["allocated"] == 250
    now[0] += 31
    assert client.post("/api/relief/tick").json()["summary"]["expired"] == 100
    report = client.post("/api/relief/tick").json()
    assert report["summary"] == {"allocated": 250, "paid": 150, "expired": 0, "returned": 100, "locked": 0}
    assert all("fulfillment" not in row and "condition" not in row for row in report["rows"])


def test_oracle_holds_ambiguous_observations():
    result = damage_snapshot(load_dataset(""))
    assert result["score"] == 100
    assert len(allocations({**result, "score": 69})) == 2
    assert allocations({**result, "review_required": True}) == []
    report = result["observations"][1]
    assert score_road_reports([report], "2026-12-10T10:20:00+09:00") == 30
    assert score_road_reports([report], "2026-12-10T12:00:00+09:00") is None
    contradictory = {**report, "id": "R-02", "closed": False}
    assert score_road_reports([report, contradictory], "2026-12-10T10:20:00+09:00") is None


def test_numbered_drill_policy_has_stable_evidence_and_separate_donor_caps():
    sample = load_dataset("")
    oracle = damage_snapshot(sample)
    assert oracle == damage_snapshot(sample)
    assert [r["points"] for r in oracle["observations"]] == [40, 30, 30]
    report = oracle["road_reports"][0]
    assert report["road_id"] in oracle["observations"][-1]["closed_road_ids"]
    assert report["coordinates"] and report["kind"] == "simulated"
    rows = allocations(oracle)
    assert donor_totals(rows) == DONOR_BUDGETS
    assert sum(row["amount"] for row in rows if row["household"] == "household-a") == 150
    assert len({row["funding_key"] for row in rows}) == 3
    assert allocations({**oracle, "zone": "outside"}) == []
    assert donor_totals(allocations({**oracle, "score": 69})) == {"city": 200}
    assert donor_totals(allocations({**oracle, "isolated": False})) == {"city": 200}


def test_identity_bridge_rejects_duplicate_wallet_and_invalid_credential(tmp_path, monkeypatch):
    monkeypatch.setenv("RELIEF_STATE", str(tmp_path / "id.json"))
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    service = Relief(load_dataset(""))
    wallets = {role: Wallet.create() for role in ("household-a", "household-b", "authority")}
    service.net = SimpleNamespace(wallets=wallets, account=lambda role: wallets[role].classic_address)
    now = 1_800_000_000
    monkeypatch.setattr(service, "now", lambda: now)
    node = {"Subject": wallets["household-a"].classic_address, "Issuer": wallets["authority"].classic_address,
            "CredentialType": CREDENTIAL, "Expiration": now - RIPPLE_EPOCH + 60,
            "Flags": 0x00010000, "index": "credential-id", "PreviousTxnID": "tx-id", "PreviousTxnLgrSeq": 25}
    actual = deepcopy(node)
    monkeypatch.setattr(service, "credential", lambda _: actual)
    assert not service.id_check("household-a")
    assert service.id_check("household-a", issue=True)
    assert len(service.state["id_check"]["household-a"]["wallet_proof_sha256"]) == 64
    for changes in ({"Flags": 0}, {"Expiration": now - RIPPLE_EPOCH},
                    {"Subject": wallets["household-b"].classic_address},
                    {"Issuer": wallets["household-b"].classic_address}, {"CredentialType": "00"}):
        actual = {**node, **changes}
        assert not service.id_check("household-a")
    actual = node
    wallets["household-b"] = wallets["household-a"]
    assert not service.id_check("household-a")


def test_live_allocation_revalidates_approval_snapshot_and_current_funding(tmp_path, monkeypatch):
    monkeypatch.setenv("RELIEF_STATE", str(tmp_path / "preflight.json"))
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    service = Relief(load_dataset(""))
    now = 1_800_000_000
    monkeypatch.setattr(service, "now", lambda: now)
    balances = {"city": 200, "foundation": 49}
    service.net = SimpleNamespace(
        rpc=lambda *_args, **_kwargs: {"account_flags": {"allowTrustLineLocking": True}},
        issuer="demo-issuer", balance=lambda role: balances[role], asset="RLUSD",
        line=lambda _: {"balance": "0"},
    )
    service.draft = {"id": "current", "rows": service.preview(allocations(service.oracle))}
    with pytest.raises(HTTPException, match="Review a current"):
        service.allocate(150, "different", require_preview=True)
    with pytest.raises(LedgerError, match="foundation needs 50"):
        service.allocate(150, "current", require_preview=True)
    assert service.state["grants"] == {}

    balances["foundation"] = 50
    monkeypatch.setattr(service, "advance_allocation", lambda: None)
    monkeypatch.setattr(service, "public", lambda: service.state)
    first = service.allocate(150, "current", require_preview=True)["grants"]
    approval = deepcopy(first)
    assert set(first) == {"city-a", "city-b", "foundation-a"}
    assert len({grant["condition"] for grant in first.values()}) == 3
    assert {row["id"]: row["expires_at"] for row in service.draft["rows"]} == {
        row["id"]: row["expires_at"] for row in first.values()
    }
    assert service.allocate(150, "current", require_preview=True)["grants"] == approval


def test_historical_evidence_is_distinct_from_completed_drill(tmp_path, monkeypatch):
    import json

    path = tmp_path / "existing.json"
    path.write_text(json.dumps({"binding": [], "grants": {"city-a": {"status": "paid", "amount": 100}},
                                "tickets": {}, "journal": {}, "id_check": {}}), encoding="utf-8")
    monkeypatch.setenv("RELIEF_STATE", str(path))
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    service = Relief(load_dataset(""))
    snapshot = service.public()
    assert snapshot["historical_oracle"]["event_date"] == "2011-03-11"
    assert snapshot["oracle"]["rule"] == "2026-demo-1"
    assert snapshot["summary"]["paid"] == 100
    entries = {row["id"]: row for row in historical_snapshot()["observations"]}
    assert (entries["JMA-2011"]["measurement"], entries["JMA-2011"]["points"]) == (5.5, 40)
    assert (entries["GPS-2011"]["measurement"], entries["GPS-2011"]["points"]) == (5.63, 30)
    assert entries["GSI-2011"]["points"] is None


def test_default_map_uses_local_snapshot_when_present(tmp_path, monkeypatch):
    import json

    path = tmp_path / "kesennuma.geojson"
    path.write_text(json.dumps({**load_dataset("").geo, "mode": "mixed"}), encoding="utf-8")
    monkeypatch.setattr(data, "LOCAL_MAP", path)
    monkeypatch.delenv("LOGISTICS_MAP", raising=False)
    assert load_dataset().geo["mode"] == "mixed"
    assert load_dataset("").geo["mode"] == "sample"
