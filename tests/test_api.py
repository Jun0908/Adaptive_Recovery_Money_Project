import json

import httpx
import pytest
from fastapi.testclient import TestClient

from logistics.data import load_dataset
from logistics.main import create_app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("LOGISTICS_AI_MODEL", raising=False)
    return TestClient(create_app(load_dataset("")))


def run(client, scenario="normal", closures=None, days=3):
    response = client.post("/api/prediction/simulate",
                           json={"scenario": scenario, "closed_road_ids": closures or [], "days": days})
    assert response.status_code == 200
    return response.json()


def recommendations(client, result):
    response = client.get("/api/prediction/recommendations",
                          params={"simulation_id": result["simulation_id"]})
    assert response.status_code == 200
    return response.json()


def test_baseline_detour_then_reopen(client):
    geo = client.get("/api/prediction/map-data").json()
    assert geo["mode"] == "sample"
    assert any(f["properties"].get("id") == "harbor-road" for f in geo["features"])
    assert client.get("/").status_code == 200
    baseline = run(client)
    detour = run(client, "manual", ["harbor-road"])
    port = next(d for d in detour["districts"] if d["id"] == "port")
    assert port["baseline"] == {"minutes": 10, "road_ids": ["harbor-road"]}
    assert port["scenario"] == {"minutes": 15, "road_ids": ["ridge-west", "ridge-east"]}
    assert port["delay_minutes"] == 5
    assert run(client)["districts"] == baseline["districts"]


@pytest.mark.parametrize(("scenario", "roads", "unreachable"), [
    ("normal", [], 0),
    ("shake", ["harbor-road"], 0),
    ("tsunami", ["bay-bridge"], 1),
    ("manual", [], 0),
    ("compound", ["bay-bridge", "harbor-road"], 1),
])
def test_scenarios(client, scenario, roads, unreachable):
    result = run(client, scenario)
    assert result["closed_road_ids"] == roads
    assert result["summary"]["newly_unreachable"] == unreachable


def test_isolation_and_placement_share_one_run(client):
    result = run(client, "compound", ["bay-bridge"])
    baseline = run(client)
    district = next(d for d in result["districts"] if d["id"] == "peninsula")
    water = next(i for i in district["inventory"] if i["item_id"] == "water")
    assert district["scenario"] is None and district["delay_minutes"] is None
    assert water["shortage"] == 50 and water["shortage_days"] == 1.67
    assert {f["type"] for f in result["isolated_facilities"]} == {"shelter", "store"}
    assert result["critical_roads"][0]["road_id"] == "bay-bridge"
    placed = recommendations(client, result)
    assert placed["simulation_id"] == result["simulation_id"]
    assert placed["requires_human_review"] is True
    assert placed["proposals"][0]["facility_id"] == "karakuwa-shelter"
    assert placed["proposals"][0]["quantity"] == 50
    assert "50 L" in placed["analysis"]["text"]
    assert recommendations(client, baseline)["proposals"] == []


def test_english_labels_use_same_results(client):
    geo = client.get("/api/prediction/map-data").json()
    assert geo["scenarios_en"]["compound"] == "Compound disaster"
    road = next(f["properties"] for f in geo["features"] if f["properties"].get("id") == "harbor-road")
    assert road["name_en"] == "Harbor access road"
    assert geo["sources"][0]["kind_en"] == "Simulated"
    result = run(client, "compound")
    assert "Harbor access road" in " ".join(result["assumptions_en"])
    placed = recommendations(client, result)
    water = placed["proposals"][0]
    assert (water["item_en"], water["facility_en"], water["quantity"]) == ("Water", "Karakuwa area shelter", 50)
    assert placed["analysis"]["text_en"].startswith("Compound disaster")
    assert "50 L" in placed["analysis"]["text_en"]


@pytest.mark.parametrize("payload", [{"days": 0}, {"days": 31}, {"days": 1.5},
                                    {"scenario": "other"}, {"closed_road_ids": ["unknown"]}])
def test_api_rejects_invalid_inputs(client, payload):
    assert client.post("/api/prediction/simulate", json=payload).status_code == 422


def test_missing_run(client):
    assert client.get("/api/prediction/recommendations", params={"simulation_id": "f" * 32}).status_code == 404


def test_broken_snapshot_uses_sample(tmp_path):
    path = tmp_path / "map.geojson"
    path.write_text("invalid JSON", encoding="utf-8")
    assert load_dataset(path).geo["mode"] == "sample"


def test_agent_modes(client, monkeypatch):
    result = run(client)
    monkeypatch.setenv("LOGISTICS_AI_MODEL", "fake-model")
    monkeypatch.setenv("OPENAI_API_KEY", "fake-key")

    def response(order):
        return httpx.Response(200, request=httpx.Request("POST", "https://api.openai.com"), json={
            "choices": [{"message": {"content": json.dumps({"order": order})}}],
        })

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: response([1, 0]))
    assert recommendations(client, result)["analysis"]["mode"] == "ai"
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: response([0, 0]))
    assert recommendations(client, result)["analysis"]["mode"] == "template"


def test_missing_stock_and_zero_demand(client):
    dataset = load_dataset("")
    del dataset.stock["peninsula", "fuel"]
    dataset.stock["peninsula", "food"]["daily_demand"] = "0"
    db = TestClient(create_app(dataset))
    result = run(db, "tsunami")
    region = next(d for d in result["districts"] if d["id"] == "peninsula")
    items = {i["item_id"]: i for i in region["inventory"]}
    assert items["fuel"]["shortage"] is None
    assert items["food"]["shortage_days"] == 0
