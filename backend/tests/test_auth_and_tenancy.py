"""Tests for authentication, multi-tenant signup/isolation, and WhatsApp OTP."""
import pytest


@pytest.mark.asyncio
async def test_tenant_signup_login_and_isolation(client):
    # Tenant A signup
    r1 = await client.post(
        "/api/auth/signup-tenant",
        json={
            "company_name": "Construtora Alfa",
            "admin_name": "Gestor Alfa",
            "email": "alfa@example.com",
            "password": "password123",
        },
    )
    assert r1.status_code == 201, r1.text
    token_a = r1.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Tenant B signup
    r2 = await client.post(
        "/api/auth/signup-tenant",
        json={
            "company_name": "Construtora Beta",
            "admin_name": "Gestor Beta",
            "email": "beta@example.com",
            "password": "password123",
        },
    )
    assert r2.status_code == 201
    headers_b = {"Authorization": f"Bearer {r2.json()['access_token']}"}

    # Tenant A creates a WorkSite
    site_res = await client.post(
        "/api/work-sites",
        headers=headers_a,
        json={
            "name": "Obra Privada Alfa",
            "address": "Rua das Flores, 100",
            "city": "São Paulo",
            "latitude": -23.55,
            "longitude": -46.63,
            "geofence_radius_meters": 150,
        },
    )
    assert site_res.status_code == 201

    # Tenant B cannot see Tenant A's worksite
    sites_b = await client.get("/api/work-sites", headers=headers_b)
    assert sites_b.status_code == 200
    assert sites_b.json() == []

    # Login endpoint works
    login_res = await client.post(
        "/api/auth/login",
        json={"email": "alfa@example.com", "password": "password123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["role"] == "TENANT_ADMIN"


@pytest.mark.asyncio
async def test_worker_whatsapp_otp_login(client):
    otp_req = await client.post("/api/auth/otp/request", json={"phone": "11988887777"})
    assert otp_req.status_code == 200
    data = otp_req.json()
    assert data["phone"] == "5511988887777"
    dev_code = data["dev_code"]

    # Wrong code fails
    bad = await client.post("/api/auth/otp/verify", json={"phone": "11988887777", "code": "000000"})
    assert bad.status_code == 401

    # Correct code logs in as WORKER
    ok = await client.post("/api/auth/otp/verify", json={"phone": "11988887777", "code": dev_code})
    assert ok.status_code == 200
    body = ok.json()
    assert body["user"]["role"] == "WORKER"
    assert body["user"]["worker_id"] is not None

    # Worker cannot create a tenant worksite (RBAC)
    worker_headers = {"Authorization": f"Bearer {body['access_token']}"}
    forbidden = await client.post(
        "/api/work-sites",
        headers=worker_headers,
        json={
            "name": "Tentativa",
            "address": "Rua X",
            "city": "SP",
            "latitude": -23.5,
            "longitude": -46.6,
        },
    )
    assert forbidden.status_code == 403
