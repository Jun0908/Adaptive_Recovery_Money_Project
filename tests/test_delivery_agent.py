import json
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient
from xrpl.wallet import Wallet

from logistics import delivery_agent as delivery


def test_road_desk_checks_time_signature_and_registration():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    desk = delivery.DrillRoadDesk(now)
    key = desk.wallet.public_key
    report = desk.lookup()
    assert delivery.verify_report(desk.previous(), key, now) == "stale_report"
    assert delivery.verify_report(report, key, now) == "verified_open"
    assert delivery.verify_report(desk.report("PENDING", now, "unconfirmed"), key, now) == "access_unconfirmed"
    assert delivery.verify_report({**report, "route": "some-other-road"}, key, now) == "invalid_report"
    assert delivery.verify_report(report, Wallet.create().public_key, now) == "invalid_report"


def test_only_confirmed_route_triggers_funding_and_preserves_blocked_budget(monkeypatch):
    context = {name: f"Official {name} instructions" for name in delivery.SKILLS}
    monkeypatch.setattr(delivery, "load_skill_context", lambda: (context, [{"name": name} for name in context]))

    def choose(instruction, inputs, actions):
        if "lookup_road_report" in actions:
            assert inputs["verification"] == "stale_report"
            return "lookup_road_report"
        if inputs["verification"] == "verified_open":
            assert inputs["skills"] == context
            return "check_testnet_funding"
        return "hold"

    count = []

    def funding():
        count.append(True)
        return {"rows": [
            {"role": role, "donor": donor, "recipient": recipient, "amount": amount,
             "status": "awaiting_approval" if role == "A" else "insufficient_balance"}
            for role, donor, recipient, amount in delivery.DEMO_BUDGETS
        ]}

    monkeypatch.setattr(delivery, "select_action", choose)
    monkeypatch.setattr(delivery, "read_funding", funding)
    result = delivery.run_delivery()
    confirmed, = result["runs"]
    assert confirmed["scenario"] == "clear"
    assert confirmed["decision"] == "propose" and confirmed["plan"]["litres"] == 50
    assert count == [True] and result["submission"] == "disabled"
    for draft, expected in zip(confirmed["drafts"], ("awaiting_approval", "insufficient_balance"), strict=True):
        assert draft["status"] == expected
        transaction = draft["transaction"]
        assert transaction["TransactionType"] == "EscrowCreate"
        assert transaction["Amount"]["issuer"] == delivery.ISSUER
        assert "TxnSignature" not in transaction and "Condition" not in transaction

    now = datetime(2026, 12, 10, tzinfo=UTC)
    desk = delivery.DrillRoadDesk(now)
    monkeypatch.setattr(desk, "lookup", lambda: desk.report("PENDING", now, "unconfirmed"))
    held = delivery.assessment(desk, desk.previous())
    assert held["decision"] == "hold" and held["drafts"] == []
    assert count == [True]


def test_delivery_is_opt_in_and_retains_only_current_case(monkeypatch, tmp_path):
    log = tmp_path / "delivery.json"
    monkeypatch.setenv("DELIVERY_LOG", str(log))
    app = FastAPI()
    app.include_router(delivery.delivery_router())
    client = TestClient(app)
    monkeypatch.delenv("DELIVERY_AI", raising=False)
    assert client.post("/api/delivery/compare", json={}).status_code == 503
    monkeypatch.setenv("DELIVERY_AI", "claude")
    current = {"scenario": "clear", "run_id": "new"}
    execution = {"runs": [current]}
    monkeypatch.setattr(delivery, "run_delivery", lambda: execution)
    assert client.get("/api/delivery/latest").json() == {"enabled": True, "comparison": None}
    past = {"scenario": "clear", "run_id": "past"}
    old_comparison = {"runs": [past, {"scenario": "unconfirmed", "run_id": "held"}]}
    log.write_text(json.dumps(old_comparison), encoding="utf-8")
    assert client.get("/api/delivery/latest").json()["comparison"] == {"runs": [past]}
    assert json.loads(log.read_text(encoding="utf-8")) == old_comparison
    assert client.post("/api/delivery/compare").status_code == 422
    assert client.post("/api/delivery/compare", json={}).json() == execution
    restarted = FastAPI()
    restarted.include_router(delivery.delivery_router())
    assert TestClient(restarted).get("/api/delivery/latest").json()["comparison"] == execution
