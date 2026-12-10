SCENARIOS_EN = {
    "normal": "Normal conditions",
    "shake": "Strong shaking",
    "tsunami": "Tsunami inundation",
    "manual": "Manual road closures",
    "compound": "Compound disaster",
}

ITEMS_EN = {
    "water": ("Water", "L"),
    "food": ("Food", "meals"),
    "medicine": ("Medical supplies", "kits"),
    "fuel": ("Fuel", "L"),
}

FEATURES_EN = {
    "west": "Inland district",
    "port": "Harbor district",
    "peninsula": "Karakuwa area",
    "west-link": "Inland connector",
    "harbor-road": "Harbor access road",
    "ridge-west": "Northern detour (west)",
    "ridge-east": "Northern detour (east)",
    "bay-bridge": "Bay bridge",
    "depot": "Inland logistics depot",
    "west-shelter": "Inland shelter",
    "port-shelter": "Harbor shelter",
    "karakuwa-shelter": "Karakuwa area shelter",
    "karakuwa-store": "Karakuwa area store",
}

SOURCE_LABELS_EN = {
    "道路・地区・施設・浸水域": "Roads, districts, facilities and inundation zone",
    "人口・在庫・需要": "Population, inventory and demand",
    "地区・配送拠点・人口・在庫・需要・浸水域": "Districts, logistics sites, population, inventory, demand and inundation zone",
    "道路": "Roads",
    "参考の店舗・建物・施設": "Reference shops, buildings and facilities",
    "250mメッシュ地震ハザード（地区代表点）": "250 m earthquake hazard grid (district reference points)",
    "標高（地区代表点）": "Elevation (district reference points)",
    "同梱デモ": "Bundled demo",
    "同梱デモGeoJSON": "Bundled demo GeoJSON",
    "同梱デモCSV": "Bundled demo CSV",
    "防災科研 J-SHIS (Y2020)": "NIED J-SHIS (Y2020)",
    "国土地理院 DEM10B": "Geospatial Information Authority of Japan DEM10B",
    "模擬": "Simulated",
    "実データ": "Real data",
    "EPSG:3857（タイル）": "EPSG:3857 (tiles)",
}

SCENARIO_RULES_EN = {
    "sample": {
        "shake": "Assumes strong shaking closes the Harbor access road.",
        "tsunami": "Assumes the Bay bridge is closed where it crosses the simulated inundation zone.",
    },
    "mixed": {
        "shake": "Assumes up to three bridges near the Harbor district reference point close. J-SHIS shows long-term hazard for reference.",
        "tsunami": "Assumes roads touching the simulated Kesennuma inundation zone close. Elevation is shown for reference.",
    },
}


def add_feature_label(props):
    feature_id = props.get("id")
    if feature_id in FEATURES_EN:
        props.setdefault("name_en", FEATURES_EN[feature_id])
    elif props.get("name", "").startswith("名称なし ["):
        props.setdefault("name_en", props["name"].replace("名称なし", "Unnamed road", 1))


def english_name(props):
    return props.get("name_en") or props["name"]
