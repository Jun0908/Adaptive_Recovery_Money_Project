from typing import Literal
from uuid import uuid4

import networkx as nx
from pydantic import BaseModel, Field

from .data import ITEMS, SCENARIOS
from .labels import ITEMS_EN, SCENARIOS_EN, SCENARIO_RULES_EN, english_name


class ScenarioInput(BaseModel):
    scenario: Literal["normal", "shake", "tsunami", "manual", "compound"] = "normal"
    closed_road_ids: list[str] = Field(default_factory=list, max_length=4096, examples=[["harbor-road"]])
    days: int = Field(default=3, strict=True, ge=1, le=30)


def find_routes(graph, warehouses):
    times, paths = nx.multi_source_dijkstra(graph, warehouses, weight="minutes")
    routes = {}
    for node, path in paths.items():
        road_ids = [
            min(graph[a][b], key=lambda key: (graph[a][b][key]["minutes"], key))
            for a, b in zip(path, path[1:])
        ]
        routes[node] = {"minutes": round(times[node], 2), "road_ids": road_ids}
    return routes


def number(row, key):
    value = row.get(key, "")
    return int(value) if value else None


def inventory(dataset, district_id, reachable, days):
    rows = []
    for item_id, (item, unit) in ITEMS.items():
        record = dataset.stock.get((district_id, item_id), {})
        stock = number(record, "stock")
        demand = number(record, "daily_demand")
        gap = None
        if demand == 0:
            gap = 0
        elif stock is not None and demand is not None:
            gap = 0 if reachable else max(0, demand * days - stock)
        missing_days = None if gap is None else (round(gap / demand, 2) if demand else 0)
        item_en, unit_en = ITEMS_EN[item_id]
        rows.append(dict(item_id=item_id, item=item, unit=unit, stock=stock,
                         item_en=item_en, unit_en=unit_en, daily_demand=demand,
                         shortage=gap, shortage_days=missing_days))
    return rows


def plan_placement(dataset, districts, baseline):
    proposals = []
    for district in districts:
        if not district["newly_unreachable"]:
            continue
        options = [
            f for f in dataset.facilities.values()
            if f["district_id"] == district["id"] and f.get("placement") and f["node"] in baseline
        ]
        site = min(options, key=lambda f: (baseline[f["node"]]["minutes"], f["id"]), default=None)
        for item in district["inventory"]:
            if item["shortage"]:
                proposals.append({
                    "district_id": district["id"], "district": district["name"],
                    "district_en": district["name_en"],
                    "facility_id": site["id"] if site else None,
                    "facility": site["name"] if site else None,
                    "facility_en": english_name(site) if site else None,
                    "item": item["item"], "quantity": item["shortage"], "unit": item["unit"],
                    "item_en": item["item_en"], "unit_en": item["unit_en"],
                    "reason": "孤立中の不足分を平常時の搬入時間が最短の地区内候補に配置" if site
                    else "平常時に搬入できる地区内候補がなく未割当",
                    "reason_en": "Cover the shortage at the district site with the shortest normal delivery time."
                    if site else "Unassigned because no district site is accessible under normal conditions.",
                })
    return proposals


def simulate(dataset, baseline, request):
    presets = {"shake", "tsunami"} if request.scenario == "compound" else {request.scenario}
    closed = set(request.closed_road_ids)
    closed.update(key for key, road in dataset.roads.items() if presets.intersection(road.get("closure", [])))
    graph = nx.subgraph_view(dataset.graph, filter_edge=lambda u, v, key: key not in closed)
    current = find_routes(graph, dataset.warehouses) if closed else baseline
    districts = []
    for district_id, district in dataset.districts.items():
        before = baseline.get(district["node"])
        after = current.get(district["node"])
        districts.append({
            "id": district_id, "name": district["name"], "name_en": english_name(district),
            "population": number(dataset.stock.get((district_id, "water"), {}), "population"),
            "baseline": before, "scenario": after,
            "delay_minutes": round(after["minutes"] - before["minutes"], 2) if before and after else None,
            "newly_unreachable": before is not None and after is None,
            "inventory": inventory(dataset, district_id, after is not None, request.days),
        })
    isolated = [
        {"id": f["id"], "name": f["name"], "name_en": english_name(f),
         "type": f["type"], "new": f["node"] in baseline}
        for f in dataset.facilities.values()
        if f["type"] in {"shelter", "store"} and f["node"] not in current
    ]
    # Count the districts that recover when just one closure is removed.
    critical = []
    if len(closed) <= 12:
        for road_id in sorted(closed):
            reopening = nx.subgraph_view(dataset.graph, filter_edge=lambda u, v, key: key not in closed or key == road_id)
            accessible = find_routes(reopening, dataset.warehouses)
            recovered = [d for d in dataset.districts.values()
                         if d["node"] in accessible and d["node"] not in current]
            if recovered:
                road = dataset.roads[road_id]
                critical.append({"road_id": road_id, "name": road["name"], "name_en": english_name(road),
                                 "bridge": road.get("bridge", False), "districts": [d["name"] for d in recovered],
                                 "districts_en": [english_name(d) for d in recovered]})
    affected_nodes = {dataset.roads[key][end] for key in closed for end in ("from", "to")}
    blocked_junctions = sorted(node for node in affected_nodes
                               if dataset.graph.out_degree(node) and graph.out_degree(node) == 0)
    assumptions = [
        "閉鎖条件はシナリオ上の仮定です。道路故障の確率は推定しません。",
        "需要は毎日一定。配送可能な地区は需要を満たす補給が可能、到達不能な地区は補給ゼロと仮定します。",
        "道路の移動時間には渋滞・荷役・車両容量を含めません。人口・在庫・日次需要は模擬値です。",
    ]
    assumptions_en = [
        "Road closures are scenario assumptions. Road failure probabilities are outside the model.",
        "Daily demand stays constant. Reachable districts can be fully resupplied, and isolated districts receive no resupply.",
        "Travel times exclude congestion, loading and vehicle capacity. Population, inventory and daily demand are simulated.",
    ]
    scenario_rules = dataset.geo["scenario_rules"]
    english_rules = dataset.geo.get("scenario_rules_en", SCENARIO_RULES_EN.get(dataset.geo["mode"], {}))
    for key in sorted(presets.intersection(scenario_rules)):
        assumptions.append(scenario_rules[key])
        assumptions_en.append(english_rules.get(key, scenario_rules[key]))
    if len(closed) > 12:
        assumptions.append("閉鎖が13区間以上のため、区間単独の復旧効果は省略しています。")
        assumptions_en.append("Reopening individual roads is only evaluated when 12 or fewer roads are closed.")
    result = {
        "simulation_id": uuid4().hex, "scenario": request.scenario, "scenario_name": SCENARIOS[request.scenario],
        "scenario_name_en": SCENARIOS_EN[request.scenario],
        "days": request.days, "dataset_mode": dataset.geo["mode"], "closed_road_ids": sorted(closed),
        "summary": {
            "baseline_reachable": sum(d["baseline"] is not None for d in districts),
            "reachable": sum(d["scenario"] is not None for d in districts),
            "unreachable": sum(d["scenario"] is None for d in districts),
            "newly_unreachable": sum(d["newly_unreachable"] for d in districts),
            "max_delay_minutes": max((d["delay_minutes"] or 0 for d in districts), default=0),
        },
        "districts": districts, "isolated_facilities": isolated, "critical_roads": critical,
        "blocked_junctions": blocked_junctions,
        "assumptions": assumptions, "assumptions_en": assumptions_en,
    }
    return result, plan_placement(dataset, districts, baseline)
