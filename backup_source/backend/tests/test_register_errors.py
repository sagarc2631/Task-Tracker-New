"""Test POST /api/auth/register for happy path, duplicate email (400), and invalid email (422)."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://task-workflow-hub-4.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "sagar.developer2631@gmail.com"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def auth_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}


def test_register_happy_path(auth_headers):
    email = f"TEST_reg_{uuid.uuid4().hex[:8]}@example.com"
    payload = {"email": email, "password": "Passw0rd!", "name": "TEST Reg User", "role": "user"}
    r = requests.post(f"{BASE_URL}/api/auth/register", json=payload, headers=auth_headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["email"].lower() == email.lower()
    assert data["name"] == "TEST Reg User"
    assert "id" in data


def test_register_duplicate_returns_400_string_detail(auth_headers):
    email = f"TEST_dup_{uuid.uuid4().hex[:8]}@example.com"
    payload = {"email": email, "password": "Passw0rd!", "name": "TEST Dup", "role": "user"}
    r1 = requests.post(f"{BASE_URL}/api/auth/register", json=payload, headers=auth_headers)
    assert r1.status_code == 200, r1.text
    r2 = requests.post(f"{BASE_URL}/api/auth/register", json=payload, headers=auth_headers)
    assert r2.status_code == 400, r2.text
    body = r2.json()
    assert isinstance(body.get("detail"), str)
    assert "already registered" in body["detail"].lower() or "already" in body["detail"].lower()


def test_register_invalid_email_returns_422_array_detail(auth_headers):
    payload = {"email": "notanemail", "password": "Passw0rd!", "name": "Bad Email", "role": "user"}
    r = requests.post(f"{BASE_URL}/api/auth/register", json=payload, headers=auth_headers)
    assert r.status_code == 422, r.text
    body = r.json()
    detail = body.get("detail")
    assert isinstance(detail, list), f"expected list, got {type(detail)}: {detail}"
    assert len(detail) >= 1
    entry = detail[0]
    assert "msg" in entry
    assert "loc" in entry
    # ensure email field mentioned
    joined = " ".join(str(e.get("msg", "")) + " " + str(e.get("loc", "")) for e in detail).lower()
    assert "email" in joined
