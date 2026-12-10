from hashlib import sha256

from logistics.data import PUBLIC_MAP, load_dataset
from logistics.relief import allocations, escrow_memos, historical_snapshot, tsunami_oracle
from logistics.relief_ledger import canonical


def test_public_depth_exclusions_feed_donor_rules_and_escrow_reference():
    dataset = load_dataset(PUBLIC_MAP)
    policy = dataset.geo["flood_policy"]
    assert policy["version"] == "A40-22_04"
    oracle = tsunami_oracle(dataset, historical_snapshot())
    route = oracle["observations"][-1]
    for road in dataset.roads.values():
        band = road["depth_band_m"]
        exclude = bool(band and band[0] >= policy["threshold_m"] and not road["grade_separated"])
        assert ("tsunami" in road["closure"]) == exclude
    assert len(route["closed_road_ids"]) == 1966
    assert route["baseline_route"] and route["scenario_route"] is None
    assert route["affected_route_segments"] and all(r["osm_way_ids"] for r in route["affected_route_segments"])
    assert sha256(canonical(oracle["observations"])).hexdigest() == oracle["evidence_sha256"]
    assert oracle["score"] == 100 and not oracle["road_reports"]
    rows = allocations(oracle)
    assert [r["amount"] for r in rows] == [2, 1, 2]
    for row in rows:
        reference = bytes.fromhex(escrow_memos(oracle, row)[0]["Memo"]["MemoData"]).decode()
        assert reference.split("/") == [oracle["id"], row["id"], oracle["evidence_sha256"]]
