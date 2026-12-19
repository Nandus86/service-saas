"""Tests for worker marketplace privacy isolation, matching waves, atomic locks, and waitlist."""
from datetime import date, timedelta
import pytest


@pytest.mark.asyncio
async def test_worker_privacy_and_atomic_vacancy_lock(client):
    # Create Tenant A and Tenant B
    t_a = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Empresa A",
                "admin_name": "Admin A",
                "email": "a@emp.com",
                "password": "password123",
            },
        )
    ).json()
    t_b = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Empresa B",
                "admin_name": "Admin B",
                "email": "b@emp.com",
                "password": "password123",
            },
        )
    ).json()
    h_a = {"Authorization": f"Bearer {t_a['access_token']}"}
    h_b = {"Authorization": f"Bearer {t_b['access_token']}"}

    # Tenant A registers a PRIVATE worker (is_marketplace_visible=False)
    priv = await client.post(
        "/api/workers",
        headers=h_a,
        json={
            "full_name": "Pedreiro Exclusivo A",
            "phone": "11911110001",
            "specialties": ["PEDREIRO"],
            "latitude": -23.55,
            "longitude": -46.63,
            "expected_daily_rate": 200,
            "is_marketplace_visible": False,
            "is_exclusive_private": True,
        },
    )
    assert priv.status_code == 201
    assert priv.json()["is_marketplace_visible"] is False

    # Tenant A registers two PUBLIC marketplace workers
    pub1 = await client.post(
        "/api/workers",
        headers=h_a,
        json={
            "full_name": "Pedreiro Publico 1",
            "phone": "11911110002",
            "specialties": ["PEDREIRO"],
            "latitude": -23.551,
            "longitude": -46.631,
            "expected_daily_rate": 190,
            "is_marketplace_visible": True,
        },
    )
    pub2 = await client.post(
        "/api/workers",
        headers=h_a,
        json={
            "full_name": "Pedreiro Publico 2",
            "phone": "11911110003",
            "specialties": ["PEDREIRO"],
            "latitude": -23.552,
            "longitude": -46.632,
            "expected_daily_rate": 195,
            "is_marketplace_visible": True,
        },
    )
    assert pub1.status_code == 201 and pub2.status_code == 201

    # Tenant B lists workers -> must NOT see private worker, MUST see the 2 public workers
    list_b = await client.get("/api/workers?scope=all", headers=h_b)
    assert list_b.status_code == 200
    names_b = [w["full_name"] for w in list_b.json()]
    assert "Pedreiro Exclusivo A" not in names_b
    assert "Pedreiro Publico 1" in names_b
    assert "Pedreiro Publico 2" in names_b

    # Tenant B creates a WorkSite and a 1-vacancy JobOrder
    site_b = (
        await client.post(
            "/api/work-sites",
            headers=h_b,
            json={
                "name": "Obra B",
                "address": "Av Paulista, 100",
                "city": "São Paulo",
                "latitude": -23.555,
                "longitude": -46.635,
            },
        )
    ).json()

    today = date.today()
    job_b = (
        await client.post(
            "/api/job-orders",
            headers=h_b,
            json={
                "work_site_id": site_b["id"],
                "title": "Reboco Parede",
                "description": "Rebocar 30m2",
                "specialty": "PEDREIRO",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today + timedelta(days=2)),
                "pay_model": "DAILY",
                "pay_rate": 210,
                "include_marketplace": True,
            },
        )
    ).json()

    # Matching candidates for Tenant B must exclude private worker!
    cands = (await client.get(f"/api/job-orders/{job_b['id']}/candidates", headers=h_b)).json()
    cand_names = [c["full_name"] for c in cands]
    assert "Pedreiro Exclusivo A" not in cand_names
    assert len(cand_names) == 2

    # Dispatch wave -> sends offers to both public workers
    offers = (await client.post(f"/api/job-orders/{job_b['id']}/dispatch", headers=h_b)).json()
    assert len(offers) == 2

    # Worker 1 logs in via OTP and accepts
    otp1 = (await client.post("/api/auth/otp/request", json={"phone": "5511911110002"})).json()["dev_code"]
    tok1 = (await client.post("/api/auth/otp/verify", json={"phone": "5511911110002", "code": otp1})).json()["access_token"]
    w1_headers = {"Authorization": f"Bearer {tok1}"}

    w1_offers = (await client.get("/api/job-orders/worker/offers", headers=w1_headers)).json()
    acc1 = await client.post(f"/api/job-orders/worker/offers/{w1_offers[0]['id']}/accept", headers=w1_headers)
    assert acc1.status_code == 200
    assert acc1.json()["status"] == "ACCEPTED"
    assign1_id = acc1.json()["assignment_id"]

    # Worker 2 logs in via OTP and tries to accept the 1-vacancy job -> goes to WAITLIST
    otp2 = (await client.post("/api/auth/otp/request", json={"phone": "5511911110003"})).json()["dev_code"]
    tok2 = (await client.post("/api/auth/otp/verify", json={"phone": "5511911110003", "code": otp2})).json()["access_token"]
    w2_headers = {"Authorization": f"Bearer {tok2}"}

    w2_offers = (await client.get("/api/job-orders/worker/offers", headers=w2_headers)).json()
    acc2 = await client.post(f"/api/job-orders/worker/offers/{w2_offers[0]['id']}/accept", headers=w2_headers)
    assert acc2.status_code == 200
    assert acc2.json()["status"] == "WAITLIST"

    # Worker 1 cancels assignment -> Worker 2 is automatically promoted from WAITLIST!
    cancel_res = await client.post(f"/api/assignments/{assign1_id}/cancel?reason=Imprevisto", headers=w1_headers)
    assert cancel_res.status_code == 200
    assert cancel_res.json()["promoted_assignment_id"] is not None


@pytest.mark.asyncio
async def test_internal_team_not_blocked_by_distance_and_marketplace_distance_filter(client):
    # Create Tenant A and Tenant B
    t_a = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Construtora SC",
                "admin_name": "Admin SC",
                "email": "sc@emp.com",
                "password": "password123",
            },
        )
    ).json()
    t_b = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Parceira SP",
                "admin_name": "Admin SP",
                "email": "sp@emp.com",
                "password": "password123",
            },
        )
    ).json()
    h_a = {"Authorization": f"Bearer {t_a['access_token']}"}
    h_b = {"Authorization": f"Bearer {t_b['access_token']}"}

    # Tenant A internal APPROVED worker in São Paulo
    w_internal = await client.post(
        "/api/workers",
        headers=h_a,
        json={
            "full_name": "Pedreiro Interno SP",
            "phone": "11922220001",
            "specialties": ["PEDREIRO"],
            "latitude": -23.56,
            "longitude": -46.68,
            "max_distance_km": 25,
            "expected_daily_rate": 220,
            "is_marketplace_visible": False,
            "is_exclusive_private": True,
        },
    )
    assert w_internal.status_code == 201

    # Tenant B public marketplace worker in São Paulo
    w_market = await client.post(
        "/api/workers",
        headers=h_b,
        json={
            "full_name": "Pedreiro Marketplace SP",
            "phone": "11922220002",
            "specialties": ["PEDREIRO"],
            "latitude": -23.56,
            "longitude": -46.68,
            "max_distance_km": 30,
            "expected_daily_rate": 200,
            "is_marketplace_visible": True,
        },
    )
    assert w_market.status_code == 201

    # Tenant A creates a WorkSite in Camboriú (~435 km from São Paulo)
    site_sc = (
        await client.post(
            "/api/work-sites",
            headers=h_a,
            json={
                "name": "Obra Camboriu",
                "address": "Rua Central, 50",
                "city": "Camboriú",
                "latitude": -27.0369,
                "longitude": -48.6533,
            },
        )
    ).json()

    today = date.today()
    job_limited = (
        await client.post(
            "/api/job-orders",
            headers=h_a,
            json={
                "work_site_id": site_sc["id"],
                "title": "Muro Camboriu",
                "description": "Levantar muro 20m",
                "specialty": "PEDREIRO",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today),
                "pay_model": "DAILY",
                "pay_rate": 240,
                "include_marketplace": True,
                "max_distance_km": 30,
            },
        )
    ).json()

    # Default matching: internal team worker IS included despite >400 km; distant marketplace worker is excluded
    cands = (await client.get(f"/api/job-orders/{job_limited['id']}/candidates", headers=h_a)).json()
    assert len(cands) == 1
    assert cands[0]["full_name"] == "Pedreiro Interno SP"
    assert cands[0]["is_internal_team"] is True
    assert cands[0]["distance_km"] > 400

    # Diagnostics explain the 1 excluded marketplace worker
    diag = (await client.get(f"/api/job-orders/{job_limited['id']}/diagnostics", headers=h_a)).json()
    assert diag["eligible"] == 1
    assert diag["too_far"] == 1
    assert diag["site_city"] == "Camboriú"

    # ignore_distance=true includes BOTH workers
    cands_all = (
        await client.get(f"/api/job-orders/{job_limited['id']}/candidates?ignore_distance=true", headers=h_a)
    ).json()
    names_all = {c["full_name"] for c in cands_all}
    assert names_all == {"Pedreiro Interno SP", "Pedreiro Marketplace SP"}

    # JobOrder with max_distance_km=0 ("sem limite") includes BOTH workers automatically
    job_unlimited = (
        await client.post(
            "/api/job-orders",
            headers=h_a,
            json={
                "work_site_id": site_sc["id"],
                "title": "Muro Sem Limite Km",
                "description": "Levantar muro 20m",
                "specialty": "PEDREIRO",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today),
                "pay_model": "DAILY",
                "pay_rate": 240,
                "include_marketplace": True,
                "max_distance_km": 0,
            },
        )
    ).json()
    assert job_unlimited["max_distance_km"] == 0
    cands_unlimited = (await client.get(f"/api/job-orders/{job_unlimited['id']}/candidates", headers=h_a)).json()
    assert {c["full_name"] for c in cands_unlimited} == {"Pedreiro Interno SP", "Pedreiro Marketplace SP"}
