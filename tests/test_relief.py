from fastapi.testclient import TestClient

from logistics import data
from logistics.data import load_dataset
from logistics.main import create_app
from logistics.relief import Relief, allocations, damage_snapshot, historical_snapshot, score_road_reports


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
