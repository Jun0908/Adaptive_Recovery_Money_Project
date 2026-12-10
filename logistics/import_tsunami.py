"""Build the distributable Kesennuma snapshot from MLIT A40-22_04_GML.zip and OSM XML."""
import argparse
import gzip
import hashlib
import json
import re
import tempfile
from pathlib import Path

import geopandas as gpd
from shapely import STRtree, make_valid, union_all
from shapely.geometry import box, mapping, shape

from .data import ROOT, load_dataset
from .import_geo import build_snapshot
from .labels import SCENARIO_RULES_EN

SOURCE = "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A40-2022.html"
VERSION = "A40-22_04"
THRESHOLD = 0.5  # Demo fleet operating policy, in metres (inclusive lower bound).


def build(archive, osm):
    with tempfile.TemporaryDirectory() as tmp:
        geo = build_snapshot(load_dataset("sample"), False, osm, Path(tmp) / "roads.osm")
    frame = gpd.read_file(f"zip://{archive.resolve().as_posix()}!A40-22_04_GML/A40-22_04.shp",
                          bbox=tuple(geo["bbox"]), encoding="cp932").to_crs(4326)
    if frame.empty:
        raise ValueError("No A40 polygons for the delivery area")
    geoms = [make_valid(g) for g in frame.geometry]
    tree = STRtree(geoms)
    bands = []
    for label in frame.A40_003:
        values = [float(n) for n in re.findall(r"[\d.]+", label)]
        low = values[0] if "以上" in label else 0
        bands.append((low, values[-1] if "未満" in label else None))
    geo["features"] = [f for f in geo["features"] if f["properties"]["kind"] != "inundation"]
    for f in geo["features"]:
        p = f["properties"]
        if p["kind"] != "road":
            continue
        line = shape(f["geometry"])
        hits = [bands[i] for i in tree.query(line, predicate="intersects")
                if line.intersection(geoms[i]).length > 0]
        p["depth_band_m"] = max(hits, key=lambda b: b[0]) if hits else None
        p["closure"] = [k for k in p["closure"] if k != "tsunami"]
        if hits and p["depth_band_m"][0] >= THRESHOLD and not p["grade_separated"]:
            p["closure"].append("tsunami")
    # Only display geometry is simplified. Tests above use the original polygons.
    footprint = union_all(geoms).intersection(box(*geo["bbox"])).simplify(.00003)
    geo["features"].append({"type": "Feature", "properties": {"kind": "inundation"},
                            "geometry": mapping(footprint)})
    geo["sources"][0].update(layer="地区・配送拠点・人口・在庫・需要", layer_en="Districts, sites, population, stock and demand")
    geo["sources"].append(dict(layer="津波の想定最大浸水深区分", layer_en="Modelled maximum tsunami depth bands",
                               source="宮城県・国土交通省 国土数値情報 A40-22_04", source_en="Miyagi / MLIT A40-22_04",
                               kind="実データ", source_crs="EPSG:6668", url=SOURCE))
    geo["flood_policy"] = dict(version=VERSION, source_url=SOURCE, threshold_m=THRESHOLD,
                               archive_sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),
                               osm_sha256=hashlib.sha256(osm.read_bytes()).hexdigest(), policy="ground-road-v1")
    geo["scenario_rules"]["tsunami"] = "宮城県2022年想定の浸水深区分の下限が0.5 m以上と重なる地上道路を配送対象から除外。橋・高架等は要確認。"
    geo["scenario_rules_en"] = {**SCENARIO_RULES_EN["mixed"], "tsunami":
        "Exclude ground roads overlapping a Miyagi 2022 depth band starting at 0.5 m or deeper. Grade-separated roads require review."}
    return geo


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("osm", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "data/oracle/kesennuma-a40.geojson.gz")
    args = parser.parse_args()
    snapshot = build(args.archive, args.osm)
    args.output.write_bytes(gzip.compress(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"),
                                                      allow_nan=False).encode(), mtime=0))
