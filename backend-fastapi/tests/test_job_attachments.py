"""Job documents: the check sheet used on board and the service report are
kept with the job, viewable alongside it, and can be added before or after
the job is closed."""
import io


def _admin(token):
    return {"Authorization": f"Bearer {token}"}


def _job(client, h, vessel="MV Docs Test"):
    r = client.post("/api/jobs", json={"vessel_name": vessel, "title": "Test job", "po_number": "PO-DOCS-1"}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _upload(client, h, job_no, label, name="sheet.pdf", body=b"%PDF-1.4 fake"):
    return client.post(
        f"/api/jobs/{job_no}/attachments",
        data={"label": label},
        files={"file": (name, io.BytesIO(body), "application/pdf")},
        headers=h,
    )


def test_job_starts_with_no_documents(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    assert job["attachment_count"] == 0
    assert job["has_check_sheet"] is False and job["has_service_report"] is False
    assert client.get(f"/api/jobs/{job['job_no']}/attachments", headers=h).json() == []


def test_upload_flags_check_sheet_and_service_report(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    assert _upload(client, h, job["job_no"], "Check sheet", "checksheet.pdf").status_code == 201

    one = client.get(f"/api/jobs/{job['job_no']}", headers=h).json()
    assert one["attachment_count"] == 1
    assert one["has_check_sheet"] is True and one["has_service_report"] is False

    assert _upload(client, h, job["job_no"], "Service report", "report.pdf").status_code == 201
    listed = client.get("/api/jobs", headers=h).json()[0]
    assert listed["attachment_count"] == 2
    assert listed["has_check_sheet"] is True and listed["has_service_report"] is True


def test_download_returns_the_same_bytes_and_delete_removes_it(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    att = _upload(client, h, job["job_no"], "Service report", body=b"%PDF-1.4 service report").json()
    assert att["label"] == "Service report" and att["original_filename"] == "sheet.pdf"

    down = client.get(f"/api/jobs/{job['job_no']}/attachments/{att['id']}/download", headers=h)
    assert down.status_code == 200 and down.content == b"%PDF-1.4 service report"

    assert client.delete(f"/api/jobs/{job['job_no']}/attachments/{att['id']}", headers=h).status_code == 204
    assert client.get(f"/api/jobs/{job['job_no']}/attachments", headers=h).json() == []
    assert client.get(f"/api/jobs/{job['job_no']}", headers=h).json()["has_service_report"] is False


def test_documents_can_be_added_after_the_job_is_closed(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    assert client.post(f"/api/jobs/{job['job_no']}/close", headers=h).json()["status"] == "closed"
    assert _upload(client, h, job["job_no"], "Check sheet").status_code == 201
    closed = client.get(f"/api/jobs/{job['job_no']}", headers=h).json()
    assert closed["status"] == "closed" and closed["has_check_sheet"] is True


def test_unknown_document_type_is_rejected(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    r = _upload(client, h, job["job_no"], "Holiday photos")
    assert r.status_code == 422
    assert "check sheet" in r.json()["detail"].lower()


def test_documents_belong_to_their_own_job(client, admin_token):
    h = _admin(admin_token)
    a = _job(client, h, "MV Alpha")
    b = _job(client, h, "MV Bravo")
    att = _upload(client, h, a["job_no"], "Check sheet").json()
    assert client.get(f"/api/jobs/{b['job_no']}/attachments", headers=h).json() == []
    assert client.get(f"/api/jobs/{b['job_no']}/attachments/{att['id']}/download", headers=h).status_code == 404
    assert client.get("/api/jobs/NO-SUCH-JOB/attachments", headers=h).status_code == 404


def test_client_role_cannot_view_or_upload_job_documents(client, admin_token):
    h = _admin(admin_token)
    job = _job(client, h)
    create = client.post(
        "/api/auth/users",
        json={"email": "docsclient@hmzc-test.com", "full_name": "docsclient", "role": "client"},
        headers=h,
    )
    login = client.post("/api/auth/login", data={"username": "docsclient@hmzc-test.com", "password": create.json()["temporary_password"]})
    ch = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert client.get(f"/api/jobs/{job['job_no']}/attachments", headers=ch).status_code == 403
    assert _upload(client, ch, job["job_no"], "Check sheet").status_code == 403
