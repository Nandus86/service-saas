"""Tests for newly added CRUD, staff users, WhatsApp simulator/test, presence confirm, and reviews."""
from datetime import date
import pytest


@pytest.mark.asyncio
async def test_full_interactive_endpoints(client):
    # 1. Signup tenant
    s = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Construtora Completa",
                "admin_name": "Admin Completo",
                "email": "admin@completa.com",
                "password": "password123",
            },
        )
    ).json()
    h_admin = {"Authorization": f"Bearer {s['access_token']}"}

    # 2. Tenant staff management (create Mestre de Obras / SUPERVISOR)
    staff_create = await client.post(
        "/api/tenants/current/users",
        headers=h_admin,
        json={
            "full_name": "Mestre José",
            "email": "mestre@completa.com",
            "phone": "11988881111",
            "password": "password123",
            "role": "SUPERVISOR",
        },
    )
    assert staff_create.status_code == 201, staff_create.text
    staff_id = staff_create.json()["id"]

    staff_list = await client.get("/api/tenants/current/users", headers=h_admin)
    assert staff_list.status_code == 200
    assert len(staff_list.json()) == 2

    # Deactivate and reactivate staff
    deact = await client.patch(
        f"/api/tenants/current/users/{staff_id}",
        headers=h_admin,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    react = await client.patch(
        f"/api/tenants/current/users/{staff_id}",
        headers=h_admin,
        json={"is_active": True},
    )
    assert react.status_code == 200

    # Mestre can log in
    mestre_login = await client.post(
        "/api/auth/login",
        json={"email": "mestre@completa.com", "password": "password123"},
    )
    assert mestre_login.status_code == 200
    h_mestre = {"Authorization": f"Bearer {mestre_login.json()['access_token']}"}

    # 3. Worker edit, search, block & unblock
    w = (
        await client.post(
            "/api/workers",
            headers=h_admin,
            json={
                "full_name": "Carlos Azulejista",
                "phone": "11966665555",
                "specialties": ["AZULEJISTA"],
                "expected_daily_rate": 210,
                "is_marketplace_visible": True,
            },
        )
    ).json()
    wid = w["id"]

    edited = await client.patch(
        f"/api/workers/{wid}",
        headers=h_admin,
        json={
            "full_name": "Carlos Silva Azulejista",
            "specialties": ["PEDREIRO", "AZULEJISTA"],
            "expected_daily_rate": 230,
            "is_marketplace_visible": False,
        },
    )
    assert edited.status_code == 200
    assert edited.json()["full_name"] == "Carlos Silva Azulejista"
    assert edited.json()["is_marketplace_visible"] is False

    searched = await client.get("/api/workers?scope=all&search=Carlos%20Silva", headers=h_admin)
    assert searched.status_code == 200
    assert len(searched.json()) == 1

    # Block & list blocked
    blk = await client.patch(
        f"/api/workers/{wid}/tenant-status",
        headers=h_admin,
        json={"status": "BLOCKED"},
    )
    assert blk.status_code == 200

    blocked_list = await client.get("/api/workers?scope=blocked", headers=h_admin)
    assert blocked_list.status_code == 200
    assert len(blocked_list.json()) == 1
    assert blocked_list.json()[0]["id"] == wid

    # Unblock back to APPROVED
    await client.patch(f"/api/workers/{wid}/tenant-status", headers=h_admin, json={"status": "APPROVED"})

    # 4. Site, job, candidates access for SUPERVISOR, assignment confirm-presence, reviews GET/POST
    site = (
        await client.post(
            "/api/work-sites",
            headers=h_admin,
            json={
                "name": "Obra Sul",
                "address": "Rua Sul, 10",
                "city": "SP",
                "latitude": -23.5,
                "longitude": -46.6,
            },
        )
    ).json()

    today = date.today()
    job = (
        await client.post(
            "/api/job-orders",
            headers=h_admin,
            json={
                "work_site_id": site["id"],
                "title": "Revestimento Banheiro",
                "description": "Colocar porcelanato",
                "specialty": "AZULEJISTA",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today),
                "pay_model": "DAILY",
                "pay_rate": 230,
            },
        )
    ).json()

    # SUPERVISOR can inspect candidates
    cands_mestre = await client.get(f"/api/job-orders/{job['id']}/candidates", headers=h_mestre)
    assert cands_mestre.status_code == 200
    assert len(cands_mestre.json()) == 1

    # Dispatch and accept
    await client.post(f"/api/job-orders/{job['id']}/dispatch", headers=h_admin)
    otp = (await client.post("/api/auth/otp/request", json={"phone": "5511966665555"})).json()["dev_code"]
    tok_w = (await client.post("/api/auth/otp/verify", json={"phone": "5511966665555", "code": otp})).json()["access_token"]
    h_w = {"Authorization": f"Bearer {tok_w}"}

    offers = (await client.get("/api/job-orders/worker/offers", headers=h_w)).json()
    acc = (await client.post(f"/api/job-orders/worker/offers/{offers[0]['id']}/accept", headers=h_w)).json()
    assign_id = acc["assignment_id"]

    # Confirm presence
    conf = await client.post(f"/api/assignments/{assign_id}/confirm-presence", headers=h_w)
    assert conf.status_code == 200
    assert conf.json()["day_before_confirmed_at"] is not None

    # Reviews POST + GET
    rev = await client.post(
        "/api/reviews",
        headers=h_mestre,
        json={"assignment_id": assign_id, "rating": 5, "punctuality_rating": 5, "comment": "Excelente serviço"},
    )
    assert rev.status_code == 201
    revs = await client.get(f"/api/reviews?assignment_id={assign_id}", headers=h_admin)
    assert revs.status_code == 200
    assert len(revs.json()) == 1

    # 5. WhatsApp simulator unregistered phone history filtering + reset + instance test
    new_phone = "5511955554444"
    sim = await client.post(
        "/api/whatsapp/simulate-inbound",
        headers=h_admin,
        json={"phone": new_phone, "message_type": "text", "text": "Oi"},
    )
    assert sim.status_code == 200
    msgs = (await client.get(f"/api/whatsapp/messages?phone={new_phone}", headers=h_admin)).json()
    assert len(msgs) >= 2
    assert all(m["worker_id"] is None for m in msgs)

    reset_res = await client.post("/api/whatsapp/simulator/reset", headers=h_admin, json={"phone": new_phone})
    assert reset_res.status_code == 200

    inst = (
        await client.post(
            "/api/whatsapp/instances",
            headers=h_admin,
            json={
                "name": "Mock Teste",
                "provider": "MOCK",
                "instance_key": "mock-teste-1",
            },
        )
    ).json()
    test_conn = await client.post(f"/api/whatsapp/instances/{inst['id']}/test", headers=h_admin)
    assert test_conn.status_code == 200
    assert test_conn.json()["status"] == "CONNECTED"
