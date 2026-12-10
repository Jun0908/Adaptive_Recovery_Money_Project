"""Build an optional real geography snapshot for the demonstration area."""
import argparse
import json
import logging
import math
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import httpx
import osmnx as ox
from pyproj import Transformer
from shapely.geometry import box, mapping, shape

from .data import Dataset, ROOT, load_dataset

JSHIS = "https://www.j-shis.bosai.go.jp/map/api/pshm/Y2020/AVR/TTL_MTTL/meshinfo.geojson"
GSI = "https://cyberjapandata.gsi.go.jp/xyz/dem"
OSM_MAP = "https://api.openstreetmap.org/api/0.6/map"
MOTOR_ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
               "residential", "living_street", "service", "motorway_link", "trunk_link",
               "primary_link", "secondary_link", "tertiary_link"}


def feature(properties, geometry_type, coordinates):
    return {"type": "Feature", "properties": properties,
            "geometry": {"type": geometry_type, "coordinates": coordinates}}


def source(layer, label, crs, url):
    return dict(layer=layer, source=label, source_crs=crs, url=url,
                retrieved_at=datetime.now(timezone.utc).isoformat(), kind="実データ")


def roads_from_osm(graph, flood_area, centers):
    roads = {}
    for start, end, _key, attrs in graph.edges(keys=True, data=True):
        geometry = attrs.get("geometry")
        coordinates = list(geometry.coords) if geometry is not None else [
            (graph.nodes[node]["x"], graph.nodes[node]["y"]) for node in (start, end)
        ]
        fingerprint = min(tuple(coordinates), tuple(reversed(coordinates)))
        ids = attrs["osmid"] if isinstance(attrs["osmid"], list) else [attrs["osmid"]]
        group = (tuple(sorted((start, end))), tuple(sorted(ids)), fingerprint)
        if group in roads:
            props = roads[group]["properties"]
            if start != end and str(start) == props["to"]:
                props["two_way"] = True
            continue
        ordinal = len(roads) + 1
        name = attrs.get("name") or attrs.get("ref") or "名称なし"
        if isinstance(name, list):
            name = " / ".join(map(str, name))
        closure = []
        props = dict(kind="road", id=f"osm-{ordinal}", name=f"{name} [{ordinal}]",
                     **{"from": str(start), "to": str(end)}, two_way=False,
                     minutes=max(attrs["length"] / 500, 0.0001), bridge=bool(attrs.get("bridge")),
                     closure=closure)
        props["osm_way_ids"] = sorted(ids)
        def tags(key):
            value = attrs.get(key, [])
            return [str(v).lower() for v in (value if isinstance(value, list) else [value])]
        props["grade_separated"] = any(v not in {"no", "0", "false"} for k in ("bridge", "tunnel") for v in tags(k)) or any(
            v not in {"0", "0.0"} for v in tags("layer"))
        name_en = attrs.get("name:en")
        if name_en:
            if isinstance(name_en, list):
                name_en = " / ".join(map(str, name_en))
            props["name_en"] = f"{name_en} [{ordinal}]"
        road = feature(props, "LineString", coordinates)
        if shape(road["geometry"]).intersects(flood_area):
            closure.append("tsunami")
        roads[group] = road
    # The shake scenario closes up to three bridges nearest the harbor demo center.
    bridges = [road for road in roads.values() if road["properties"]["bridge"]]
    for road in sorted(bridges, key=lambda r: shape(r["geometry"]).distance(centers["port"]))[:3]:
        road["properties"]["closure"].append("shake")
    return list(roads.values())


def download_osm(bounds, target):
    merged = ET.Element("osm", version="0.6", generator="Kesennuma logistics import")
    entries = {}

    def fetch(area, depth):
        query = ",".join(f"{bound:.6f}" for bound in area)
        response = client.get(OSM_MAP, params={"bbox": query})
        if response.status_code == 400 and "too many nodes" in response.text and depth < 3:
            west, south, east, north = area
            mid_x, mid_y = (east + west) / 2, (south + north) / 2
            for min_x, max_x in [(west, mid_x), (mid_x, east)]:
                for min_y, max_y in [(south, mid_y), (mid_y, north)]:
                    fetch((min_x, min_y, max_x, max_y), depth + 1)
            return
        response.raise_for_status()
        for entry in ET.fromstring(response.content):
            if entry.tag in {"node", "way", "relation"}:
                entries[entry.tag, entry.attrib["id"]] = entry

    with httpx.Client(timeout=30, headers={"User-Agent": "KesennumaLogisticsMVP/0.1"}) as client:
        fetch(bounds, 0)
    merged.extend(entries.values())
    ET.ElementTree(merged).write(target, encoding="utf-8", xml_declaration=True)


def load_road_graph(xml_path, filtered_path, search_area):
    root = ET.parse(xml_path).getroot()
    filtered = ET.Element("osm", version="0.6", generator="Kesennuma logistics import")
    ways = []
    used_nodes = set()
    for way in root.findall("way"):
        tags = {tag.attrib["k"]: tag.attrib["v"] for tag in way.findall("tag")}
        access = tags.get("motorcar", tags.get("motor_vehicle", tags.get("vehicle", tags.get("access"))))
        if tags.get("highway") not in MOTOR_ROADS or access in {"no", "private"} or tags.get("area") == "yes":
            continue
        ways.append(way)
        used_nodes.update(ref.attrib["ref"] for ref in way.findall("nd"))
    filtered.extend(node for node in root.findall("node") if node.attrib["id"] in used_nodes)
    filtered.extend(ways)
    ET.ElementTree(filtered).write(filtered_path, encoding="utf-8", xml_declaration=True)
    for tag in ("name:en", "layer", "bridge", "tunnel"):
        if tag not in ox.settings.useful_tags_way:
            ox.settings.useful_tags_way.append(tag)
    graph = ox.graph.graph_from_xml(filtered_path, retain_all=True)
    return ox.truncate.truncate_graph_polygon(graph, search_area, truncate_by_edge=True)


def context_features(search_area, xml_path):
    tags = {"shop": True, "building": True, "amenity": ["clinic", "hospital", "school", "community_centre"]}
    frame = ox.features.features_from_xml(xml_path, polygon=search_area, tags=tags)
    results = []
    for _, row in frame.iterrows():
        name = row.get("name")
        props = {"kind": "reference_facility", "name": name if isinstance(name, str) else ""}
        geometry = row.geometry
        if isinstance(row.get("shop"), str):
            props["kind"] = "osm_store"
            geometry = geometry.representative_point()
        elif isinstance(row.get("building"), str) and geometry.geom_type in {"Polygon", "MultiPolygon"}:
            props["kind"] = "building"
        else:
            geometry = geometry.representative_point()
        if not geometry.is_empty:
            results.append({"type": "Feature", "properties": props, "geometry": mapping(geometry)})
    return results


def sample_hazard(client, centers):
    matches = {}
    for district_id, point in centers.items():
        response = client.get(JSHIS, params={"position": f"{point.x:.6f},{point.y:.6f}",
                                            "epsg": 4326, "attr": "T30_I55_PS"})
        response.raise_for_status()
        body = response.json()
        if body.get("status") != "Success":
            raise ValueError("J-SHISの応答に地震ハザード情報がありません")
        crs = body["crs"]["properties"]["name"].split(":")[-1]
        convert = Transformer.from_crs(f"EPSG:{crs}", "EPSG:4326", always_xy=True).transform
        for item in body["features"]:
            code = item["properties"]["meshcode"]
            districts = matches[code]["properties"]["district_ids"] if code in matches else []
            coordinates = [[convert(x, y) for x, y in ring] for ring in item["geometry"]["coordinates"]]
            matches[code] = feature({"kind": "hazard", "meshcode": code,
                                     "district_ids": [*districts, district_id],
                                     "probability_30yr_jma6_lower": float(item["properties"]["T30_I55_PS"])},
                                    "Polygon", coordinates)
    return list(matches.values()), source("250mメッシュ地震ハザード（地区代表点）", "防災科研 J-SHIS (Y2020)",
                                          f"EPSG:{crs}", "https://www.j-shis.bosai.go.jp/api-pshm-meshinfo")


def elevation_points(client, centers):
    tiles = {}
    results = []
    for key, point in centers.items():
        size = 2**14 * 256
        px = int((point.x + 180) / 360 * size)
        py = int((1 - math.asinh(math.tan(math.radians(point.y))) / math.pi) / 2 * size)
        x, col = divmod(px, 256)
        y, row = divmod(py, 256)
        if (x, y) not in tiles:
            response = client.get(f"{GSI}/14/{x}/{y}.txt")
            response.raise_for_status()
            tiles[x, y] = response.text.splitlines()
        value = tiles[x, y][row].split(",")[col]
        results.append(feature({"kind": "elevation", "district_id": key,
                                "meters": None if value == "e" else float(value)},
                               "Point", [point.x, point.y]))
    return results


def build_snapshot(sample, skip_context, xml_path, filtered_path):
    geo = sample.geo
    search_area = box(*geo["bbox"])
    graph = load_road_graph(xml_path, filtered_path, search_area)
    flood = next(shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"] == "inundation")
    models = [f for f in geo["features"] if f["properties"]["kind"] in {"district", "facility", "inundation"}]
    centers = {}
    for model in models:
        props = model["properties"]
        point = shape(model["geometry"]).representative_point()
        if props["kind"] == "district":
            centers[props["id"]] = point
        if props["kind"] in {"district", "facility"}:
            x_scale = math.cos(math.radians(point.y))
            props["node"] = str(min(graph.nodes, key=lambda node: (
                ((graph.nodes[node]["x"] - point.x) * x_scale) ** 2 +
                (graph.nodes[node]["y"] - point.y) ** 2
            )))
    sources = [
        {"layer": "地区・配送拠点・人口・在庫・需要・浸水域", "source": "同梱デモ", "kind": "模擬",
         "source_crs": "EPSG:4326", "retrieved_at": None},
        source("道路", "© OpenStreetMap contributors", "EPSG:4326", "https://www.openstreetmap.org/copyright"),
    ]
    features = roads_from_osm(graph, flood, centers) + models
    if not skip_context:
        try:
            features.extend(context_features(search_area, xml_path))
            sources.append(source("参考の店舗・建物・施設", "© OpenStreetMap contributors",
                                  "EPSG:4326", "https://www.openstreetmap.org/copyright"))
        except Exception as error:
            logging.warning("OSM参考地物を取得できません: %s", error)

    with httpx.Client(timeout=15, follow_redirects=True) as client:
        try:
            hazards, provenance = sample_hazard(client, centers)
            features.extend(hazards)
            sources.append(provenance)
        except (httpx.HTTPError, ValueError, KeyError) as error:
            logging.warning("J-SHISの取得を省略しました: %s", error)
        try:
            features.extend(elevation_points(client, centers))
            sources.append(source("標高（地区代表点）", "国土地理院 DEM10B",
                                  "EPSG:3857（タイル）", "https://maps.gsi.go.jp/development/ichiran.html"))
        except (httpx.HTTPError, ValueError, IndexError) as error:
            logging.warning("標高の取得を省略しました: %s", error)

    return {**geo, "features": features, "sources": sources, "mode": "mixed", "scenario_rules": {
        "shake": "港湾地区の代表点に近い橋を最大3区間閉鎖する仮定。J-SHISは長期ハザードの参考表示です。",
        "tsunami": "気仙沼に置いた模擬浸水域に接する道路を閉鎖する仮定。標高は参考表示です。",
    }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "local" / "kesennuma.geojson")
    parser.add_argument("--skip-context", action="store_true")
    parser.add_argument("--osm-file", type=Path, help="取得済みの対象範囲のOSM XMLを使う")
    args = parser.parse_args()
    try:
        sample = load_dataset("")
        with tempfile.TemporaryDirectory() as work:
            xml = args.osm_file or Path(work) / "map.osm"
            if not args.osm_file:
                download_osm(sample.geo["bbox"], xml)
            snapshot = build_snapshot(sample, args.skip_context, xml, Path(work) / "roads.osm")
        Dataset(snapshot, sample.stock)
    except Exception as error:
        parser.exit(1, f"地理スナップショットを作成できません。アプリは同梱サンプルで利用できます。\n{error}\n")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    partial = args.output.with_suffix(".tmp")
    partial.write_text(json.dumps(snapshot, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    partial.replace(args.output)
    print(args.output)


if __name__ == "__main__":
    main()
