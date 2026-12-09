"""Each job carries a heading and scope so one vessel's different visits can be told apart."""


def test_job_requires_heading_and_keeps_scope(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/jobs", json={"vessel_name": "MV Heading", "po_number": "PO-H"}, headers=h)
    assert r.status_code == 422 and "heading" in r.json()["detail"].lower()

    r = client.post(
        "/api/jobs",
        json={"vessel_name": "MV Heading", "po_number": "PO-H", "title": "Annual lifeboat survey", "scope": "Davits, falls, release gear"},
        headers=h,
    )
    assert r.status_code == 200, r.text
    job = r.json()
    assert job["title"] == "Annual lifeboat survey" and job["scope"] == "Davits, falls, release gear"
    listed = [j for j in client.get("/api/jobs", params={"vessel_name": "MV Heading"}, headers=h).json()]
    assert listed[0]["title"] == "Annual lifeboat survey"


def test_heading_can_be_added_to_an_existing_job(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    job = client.post("/api/jobs", json={"vessel_name": "MV Old Job", "po_number": "PO-O", "title": "First"}, headers=h).json()
    r = client.post(f"/api/jobs/{job['job_no']}/details", json={"title": "  Crane load test ", "scope": "SWL 10t"}, headers=h)
    assert r.status_code == 200 and r.json()["title"] == "Crane load test" and r.json()["scope"] == "SWL 10t"
    assert client.post(f"/api/jobs/{job['job_no']}/details", json={"title": "  "}, headers=h).status_code == 422
