from collections import OrderedDict
from threading import Lock

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from .bluetruth import bluetruth_router
from .agent import explain
from .data import ROOT, SCENARIOS, load_dataset
from .delivery_agent import delivery_router
from .labels import SCENARIOS_EN
from .relief import Relief, relief_router, relief_worker
from .road_purchase import road_purchase_router
from .simulation import ScenarioInput, find_routes, simulate


def response_example(example):
    return {200: {"content": {"application/json": {"example": example}}}}


def create_app(dataset=None):
    dataset = dataset or load_dataset()
    baseline = find_routes(dataset.graph, dataset.warehouses)
    runs = OrderedDict()
    runs_lock = Lock()
    relief = Relief(dataset)
    app = FastAPI(title="気仙沼 災害物流シミュレーション", version="0.1.0",
                  lifespan=lambda _: relief_worker(relief))
    app.include_router(relief_router(relief))
    app.include_router(road_purchase_router(relief, dataset))
    app.include_router(bluetruth_router(relief))
    app.include_router(delivery_router())

    @app.get("/api/prediction/map-data", summary="地図とシナリオの一覧", responses=response_example({
        "type": "FeatureCollection", "bbox": [141.540, 38.875, 141.617, 38.932],
        "mode": "sample", "crs_name": "EPSG:4326", "scenarios": SCENARIOS,
        "features": [], "sources": [], "scenario_rules": {},
    }))
    def map_data():
        return {**dataset.geo, "scenarios": SCENARIOS, "scenarios_en": SCENARIOS_EN}

    @app.post("/api/prediction/simulate", summary="平常時と閉鎖適用後の配送を比較", responses=response_example({
        "simulation_id": "0123456789abcdef0123456789abcdef",
        "scenario": "compound", "scenario_name": "複合災害", "days": 3,
        "dataset_mode": "sample", "closed_road_ids": ["bay-bridge", "harbor-road"],
        "summary": {"baseline_reachable": 3, "reachable": 2, "unreachable": 1,
                    "newly_unreachable": 1, "max_delay_minutes": 5},
        "districts": [], "isolated_facilities": [], "critical_roads": [], "blocked_junctions": [],
        "assumptions": ["閉鎖条件はシナリオ上の仮定です。"],
    }))
    def run_simulation(request: ScenarioInput):
        unknown = sorted(set(request.closed_road_ids).difference(dataset.roads))
        if unknown:
            raise HTTPException(422, detail={"unknown_road_ids": unknown})
        result, proposals = simulate(dataset, baseline, request)
        simulation_id = result["simulation_id"]
        with runs_lock:
            runs[simulation_id] = result, proposals
            if len(runs) > 128:
                runs.popitem(last=False)
        return result

    @app.get("/api/prediction/recommendations", summary="実行ID単位で配置案と説明を取得",
             responses=response_example({
                 "simulation_id": "0123456789abcdef0123456789abcdef",
                 "proposals": [{"district_id": "peninsula", "district": "唐桑方面",
                                "facility_id": "karakuwa-shelter", "facility": "唐桑方面避難所",
                                "item": "水", "quantity": 50, "unit": "L",
                                "reason": "孤立中の不足分を地区内候補に配置"}],
                 "analysis": {"mode": "template", "text": "唐桑方面の水は50 L不足します。"},
                 "requires_human_review": True,
             }))
    def recommendations(simulation_id: str = Query(pattern=r"^[a-f0-9]{32}$")):
        with runs_lock:
            run = runs.get(simulation_id)
        if run is None:
            raise HTTPException(404, detail="実行結果がありません。再シミュレーションしてください。")
        result, proposals = run
        return {"simulation_id": simulation_id, "proposals": proposals, "analysis": explain(result, proposals),
                "requires_human_review": True}

    app.mount("/", StaticFiles(directory=ROOT / "logistics" / "static", html=True), name="dashboard")
    return app


app = create_app()
