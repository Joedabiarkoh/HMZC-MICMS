"""A quotation marked sent/accepted becomes a draft invoice, and both documents can be emailed."""
from urllib.parse import quote

from tests.test_finance import _invoice_payload


def _quote(no, status="draft", **kw):
    p = _invoice_payload(no, status=status, **kw)
    p.pop("invoice_no")
    p["quotation_no"] = no
    p["conditions"] = []
    return p


def _invoices(client, headers):
    return client.get("/api/finance/invoices", headers=headers).json()


def test_draft_quotation_makes_no_invoice(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-001"), headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["invoice_no"] is None
    assert not [i for i in _invoices(client, h) if i["customer"] == "Test Customer"]


def test_marking_sent_creates_one_linked_draft_invoice(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-002"), headers=h)
    saved = r.json()
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-002", status="sent", version=saved["version"]), headers=h)
    assert r.status_code == 200, r.text
    inv_no = r.json()["invoice_no"]
    assert inv_no and inv_no.startswith("INV/HMZC/")
    inv = next(i for i in _invoices(client, h) if i["invoice_no"] == inv_no)
    assert inv["status"] == "draft" and inv["quotation_id"] == saved["id"]
    assert inv["total"] == 180.0 and inv["vessel_name"] == "MV Test Vessel"

    # Accepting afterwards must not create a second invoice.
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-002", status="accepted", version=r.json()["version"]), headers=h)
    assert r.json()["invoice_no"] == inv_no
    assert len([i for i in _invoices(client, h) if i["quotation_id"] == saved["id"]]) == 1


def test_new_quotation_saved_as_accepted_makes_invoice(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-003", status="accepted"), headers=h)
    assert r.json()["invoice_no"]


def test_deleting_quotation_keeps_its_invoice(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-004", status="sent"), headers=h)
    inv_no = r.json()["invoice_no"]
    assert client.delete("/api/finance/quotations/" + quote("QUO/HMZC/C2I-004", safe="/"), headers=h).status_code == 204
    assert any(i["invoice_no"] == inv_no for i in _invoices(client, h))


def test_email_rejects_bad_address_and_reports_unconfigured_smtp(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    client.post("/api/finance/quotations", json=_quote("QUO/HMZC/C2I-005"), headers=h)
    url = "/api/finance/quotations/QUO/HMZC/C2I-005/email"
    assert client.post(url, json={"to_email": "not-an-email"}, headers=h).status_code == 422
    r = client.post(url, json={"to_email": "buyer@example.com"}, headers=h)
    assert r.status_code == 503  # SMTP isn't configured in tests


def test_email_sends_pdf_attachment(client, admin_token, monkeypatch):
    h = {"Authorization": f"Bearer {admin_token}"}
    sent = {}
    monkeypatch.setattr("app.api.routes.finance.is_email_configured", lambda: True)

    def fake_send(to, subject, text, html="", attachments=None, sender_name="", sender_email=""):
        sent.update(to=to, subject=subject, attachments=attachments, sender_email=sender_email)
        return True

    monkeypatch.setattr("app.api.routes.finance.send_email", fake_send)
    client.post("/api/finance/invoices", json=_invoice_payload("INV/HMZC/C2I-001"), headers=h)
    r = client.post("/api/finance/invoices/INV/HMZC/C2I-001/email", json={"to_email": "buyer@example.com", "message": "Thanks"}, headers=h)
    assert r.status_code == 200, r.text
    assert sent["to"] == "buyer@example.com"
    assert sent["sender_email"]  # the signed-in user's own account email
    name, data, mime = sent["attachments"][0]
    assert name == "INV_HMZC_C2I-001.pdf" and mime == "application/pdf" and data.startswith(b"%PDF")
