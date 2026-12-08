"""Findings from the security review: real client IP behind a proxy, no staff
email on the public verify page, and a per-account limit on 2FA codes."""
import pyotp
from starlette.requests import Request

from app.core.rate_limit import client_ip
from app.models.user import User


def _request(forwarded=None, host="10.0.0.1"):
    headers = []
    if forwarded is not None:
        headers.append((b"x-forwarded-for", forwarded.encode()))
    return Request({"type": "http", "headers": headers, "client": (host, 1234), "method": "GET", "path": "/"})


def test_client_ip_ignores_forwarded_header_when_not_behind_a_proxy(monkeypatch):
    monkeypatch.delenv("RAILWAY_ENVIRONMENT", raising=False)
    monkeypatch.delenv("TRUST_FORWARDED_FOR", raising=False)
    assert client_ip(_request(forwarded="1.2.3.4")) == "10.0.0.1"


def test_client_ip_uses_the_entry_our_own_proxy_appended(monkeypatch):
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    # The client faked "9.9.9.9"; the proxy appended the real address last.
    assert client_ip(_request(forwarded="9.9.9.9, 203.0.113.7")) == "203.0.113.7"


def test_client_ip_falls_back_to_socket_address_without_the_header(monkeypatch):
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    assert client_ip(_request()) == "10.0.0.1"


def test_different_clients_behind_the_proxy_have_separate_rate_limits(client, monkeypatch):
    monkeypatch.setenv("RAILWAY_ENVIRONMENT", "production")
    for _ in range(10):
        client.post("/api/auth/login", data={"username": "x@y.com", "password": "nope"}, headers={"X-Forwarded-For": "198.51.100.1"})
    blocked = client.post("/api/auth/login", data={"username": "x@y.com", "password": "nope"}, headers={"X-Forwarded-For": "198.51.100.1"})
    other = client.post("/api/auth/login", data={"username": "x@y.com", "password": "nope"}, headers={"X-Forwarded-For": "198.51.100.2"})
    assert blocked.status_code == 429
    assert other.status_code == 401  # a different visitor is not locked out


def test_public_verify_never_shows_the_issuer_email(client, admin_token, db_session):
    cert_no = "CERT/HMZCS/LB/SEC-001"
    payload = {
        "cert_no": cert_no, "equipment_type": "lifeboat", "vessel_name": "MV Sec", "imo_no": "1234567",
        "status": "final", "date_of_servicing": "2026-07-21", "payload": {"certNo": cert_no},
    }
    assert client.post("/api/certificates", json=payload, headers={"Authorization": f"Bearer {admin_token}"}).status_code == 200

    named = client.get(f"/api/certificates/verify/{cert_no}").json()
    assert named["issued_by_name"] == "Test Admin"

    user = db_session.query(User).filter(User.email == "admin@hmzc-test.com").first()
    user.full_name = None
    db_session.commit()
    unnamed = client.get(f"/api/certificates/verify/{cert_no}")
    assert unnamed.json()["issued_by_name"] is None
    assert "admin@hmzc-test.com" not in unnamed.text


def test_repeated_wrong_2fa_codes_lock_the_account(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    setup = client.post("/api/auth/2fa/setup", headers=h).json()
    secret = setup["secret"]
    assert client.post("/api/auth/2fa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h).status_code == 200

    login = client.post("/api/auth/login", data={"username": "admin@hmzc-test.com", "password": "adminpassword123"}).json()
    challenge = login["challenge_token"]
    for _ in range(5):
        wrong = client.post("/api/auth/login/2fa", json={"challenge_token": challenge, "code": "000000"})
        assert wrong.status_code == 401
    # Even the right code is refused while the account is locked.
    locked = client.post("/api/auth/login/2fa", json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()})
    assert locked.status_code == 423


def test_a_correct_2fa_code_clears_earlier_wrong_attempts(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    secret = client.post("/api/auth/2fa/setup", headers=h).json()["secret"]
    client.post("/api/auth/2fa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h)

    challenge = client.post("/api/auth/login", data={"username": "admin@hmzc-test.com", "password": "adminpassword123"}).json()["challenge_token"]
    for _ in range(3):
        client.post("/api/auth/login/2fa", json={"challenge_token": challenge, "code": "000000"})
    ok = client.post("/api/auth/login/2fa", json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()})
    assert ok.status_code == 200
    # Counter was reset: four more wrong codes don't lock it.
    challenge2 = client.post("/api/auth/login", data={"username": "admin@hmzc-test.com", "password": "adminpassword123"}).json()["challenge_token"]
    for _ in range(4):
        assert client.post("/api/auth/login/2fa", json={"challenge_token": challenge2, "code": "000000"}).status_code == 401
