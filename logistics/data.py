import csv
import gzip
import json
import logging
import os
from pathlib import Path

import networkx as nx

from .labels import SOURCE_LABELS_EN, add_feature_label

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "data" / "sample"
LOCAL_MAP = ROOT / "data" / "local" / "kesennuma.geojson"
PUBLIC_MAP = ROOT / "data" / "oracle" / "kesennuma-a40.geojson.gz"
ITEMS = {
    "water": ("水", "L"),
    "food": ("食料", "食"),
    "medicine": ("医薬品", "セット"),
    "fuel": ("燃料", "L"),
}
SCENARIOS = {
    "normal": "平常時",
    "shake": "強い揺れ",
    "tsunami": "津波浸水",
    "manual": "手動の道路寸断",
    "compound": "複合災害",
}
SAMPLE_SOURCES = [
    {"layer": "道路・地区・施設・浸水域", "source": "同梱デモGeoJSON", "kind": "模擬",
     "source_crs": "EPSG:4326", "retrieved_at": None},
    {"layer": "人口・在庫・需要", "source": "同梱デモCSV", "kind": "模擬",
     "source_crs": None, "retrieved_at": None},
]


class Dataset:
    def __init__(self, geo, stock):
        self.geo = geo
        self.roads = {}
        self.districts = {}
        self.facilities = {}
        self.graph = nx.MultiDiGraph()
        self.stock = stock
        for source in geo.get("sources", []):
            for key in ("layer", "source", "kind", "source_crs"):
                if source.get(key) in SOURCE_LABELS_EN:
                    source.setdefault(f"{key}_en", SOURCE_LABELS_EN[source[key]])
        for feature in geo["features"]:
            props = feature["properties"]
            add_feature_label(props)
            match props["kind"]:
                case "road":
                    road_id = props["id"]
                    self.roads[road_id] = props
                    self.graph.add_edge(props["from"], props["to"], key=road_id, minutes=props["minutes"])
                    if props.get("two_way"):
                        self.graph.add_edge(props["to"], props["from"], key=road_id, minutes=props["minutes"])
                case "district":
                    self.districts[props["id"]] = props
                case "facility":
                    self.facilities[props["id"]] = props
        self.warehouses = [f["node"] for f in self.facilities.values() if f["type"] == "warehouse"]
        referenced = {f["node"] for f in (*self.districts.values(), *self.facilities.values())}
        if not self.districts or not self.warehouses or referenced.difference(self.graph):
            raise ValueError("地区・施設を結ぶ配送グラフがありません")


def load_dataset(path=None):
    with (SAMPLE / "stock.csv").open(encoding="utf-8", newline="") as handle:
        stock = {(row["district_id"], row["item"]): row for row in csv.DictReader(handle)}
    selected = path
    if selected is None:
        selected = os.getenv("LOGISTICS_MAP")
        if selected is None:
            selected = PUBLIC_MAP if PUBLIC_MAP.is_file() else LOCAL_MAP
    if selected and selected != "sample":
        try:
            opener = gzip.open if Path(selected).suffix == ".gz" else open
            with opener(selected, "rt", encoding="utf-8") as source:
                geo = json.load(source)
            return Dataset(geo, stock)
        except (OSError, ValueError, KeyError, TypeError, nx.NetworkXException) as error:
            logging.getLogger(__name__).warning("地理スナップショットを読めません。模擬データに切り替えます: %s", error)
    geo = json.loads((SAMPLE / "map.geojson").read_text(encoding="utf-8"))
    geo.update(mode="sample", crs_name="EPSG:4326", sources=SAMPLE_SOURCES, scenario_rules={
        "shake": "強い揺れで港湾連絡道路を閉鎖する仮定",
        "tsunami": "模擬浸水域を横切る湾岸橋を閉鎖する仮定",
    })
    return Dataset(geo, stock)
