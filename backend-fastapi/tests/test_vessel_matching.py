from app.core.vessels import VesselRecord, cluster_vessels, clusters_matching, norm_name


def test_name_normalisation_ignores_case_spacing_prefix():
    assert norm_name("MV  Ocean-Star") == norm_name("ocean star") == norm_name("M/V OCEAN STAR")
    assert norm_name("My Star") == "mystar"  # not a prefix


def test_records_chain_through_a_record_with_both():
    clusters = cluster_vessels([
        VesselRecord("Ocean Star", None),
        VesselRecord(None, "9811000"),
        VesselRecord("OCEAN STAR", "9811000"),
        VesselRecord("Other Ship", "1234567"),
    ])
    assert len(clusters) == 2
    ocean = clusters_matching(clusters, "ocean star", None)[0]
    assert ocean.imo_no == "9811000" and len(ocean.records) == 3


def _cert(no, name, imo):
    return {
        "cert_no": no, "equipment_type": "firefighting", "status": "draft",
        "vessel_name": name, "imo_no": imo, "payload": {},
    }


def test_vessel_list_merges_duplicates_and_match_endpoint(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    for no, name, imo in [("V-1", "Ocean Star", None), ("V-2", "OCEAN STAR", "9811000"), ("V-3", None, "9811000")]:
        r = client.post("/api/certificates", json=_cert(no, name, imo), headers=h)
        assert r.status_code == 200, r.text
    vessels = client.get("/api/certificates/vessels", headers=h).json()
    ocean = [v for v in vessels if v["imo_no"] == "9811000"]
    assert len(ocean) == 1 and ocean[0]["certificate_count"] == 3

    m = client.get("/api/certificates/vessels/match", params={"name": "mv ocean star"}, headers=h).json()
    assert m and m[0]["imo_no"] == "9811000"
    m = client.get("/api/certificates/vessels/match", params={"imo": "9811000"}, headers=h).json()
    assert m and m[0]["vessel_name"] == "OCEAN STAR"
    assert client.get("/api/certificates/vessels/match", params={"name": "Nobody"}, headers=h).json() == []
