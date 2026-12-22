"""Tests for Supervisor WhatsApp proxy punch, Uber-style reviews & ranking, auto-dispatch, and overtime."""
from datetime import date, datetime, timezone
import pytest


@pytest.mark.asyncio
async def test_supervisor_proxy_punch_uber_reviews_ranking_and_overtime(client):
    # 1. Tenant signup
    signup = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Construtora V3",
                "admin_name": "Gestor V3",
                "email": "gestor@v3.com.br",
                "phone": "5511977770001",
                "password": "password123",
            },
        )
    ).json()
    h_admin = {"Authorization": f"Bearer {signup['access_token']}"}

    # 2. Create Supervisor (Encarregado) with WhatsApp phone
    sup_res = await client.post(
        "/api/tenants/current/users",
        headers=h_admin,
        json={
            "full_name": "Encarregado Roberto",
            "email": "roberto@v3.com.br",
            "phone": "5511977770002",
            "password": "password123",
            "role": "SUPERVISOR",
        },
    )
    assert sup_res.status_code == 201
    sup_id = sup_res.json()["id"]

    # 3. Create WorkSite & 2 sporadic workers (same city/GPS)
    site = (
        await client.post(
            "/api/work-sites",
            headers=h_admin,
            json={
                "name": "Obra Alpha",
                "address": "Av Central, 100",
                "city": "São Paulo",
                "latitude": -23.55,
                "longitude": -46.63,
                "geofence_radius_meters": 150,
            },
        )
    ).json()

    w_good = (
        await client.post(
            "/api/workers",
            headers=h_admin,
            json={
                "full_name": "Pedro Excelente",
                "phone": "11955550001",
                "specialties": ["PEDREIRO"],
                "latitude": -23.551,
                "longitude": -46.631,
                "expected_daily_rate": 200,
                "is_marketplace_visible": False,
                "is_exclusive_private": True,
            },
        )
    ).json()

    w_bad = (
        await client.post(
            "/api/workers",
            headers=h_admin,
            json={
                "full_name": "Marcos BaixaNota",
                "phone": "11955550002",
                "specialties": ["PEDREIRO"],
                "latitude": -23.551,
                "longitude": -46.631,
                "expected_daily_rate": 200,
                "is_marketplace_visible": False,
                "is_exclusive_private": True,
            },
        )
    ).json()

    # 4. Create JobOrder with auto_dispatch=True (vacancies=2 -> both invited automatically)
    today = datetime.now(timezone.utc).date()
    job1 = (
        await client.post(
            "/api/job-orders",
            headers=h_admin,
            json={
                "work_site_id": site["id"],
                "title": "Reboco Geral",
                "description": "Reboco interno",
                "specialty": "PEDREIRO",
                "vacancies_total": 2,
                "start_date": str(today),
                "end_date": str(today),
                "pay_model": "DAILY",
                "pay_rate": 180,
                "auto_dispatch": True,
            },
        )
    ).json()
    assert job1["current_wave"] == 1
    offers1 = (await client.get(f"/api/job-orders/{job1['id']}/offers", headers=h_admin)).json()
    assert len(offers1) == 2

    # Both workers accept via OTP
    async def accept_worker(phone: str) -> str:
        otp = (await client.post("/api/auth/otp/request", json={"phone": phone})).json()["dev_code"]
        tok = (await client.post("/api/auth/otp/verify", json={"phone": phone, "code": otp})).json()["access_token"]
        wh = {"Authorization": f"Bearer {tok}"}
        w_offers = (await client.get("/api/job-orders/worker/offers", headers=wh)).json()
        acc = await client.post(f"/api/job-orders/worker/offers/{w_offers[0]['id']}/accept", headers=wh)
        assert acc.status_code == 200
        return acc.json()["assignment_id"]

    assign_good = await accept_worker("5511955550001")
    assign_bad = await accept_worker("5511955550002")

    # 5. Supervisor WhatsApp proxy punch for worker without phone
    async def sup_wa(text: str):
        r = await client.post(
            "/api/whatsapp/simulate-inbound",
            headers=h_admin,
            json={"phone": "5511977770002", "message_type": "text", "text": text},
        )
        assert r.status_code == 200
        return r.json()["replies"]

    menu = await sup_wa("MENU")
    assert "encarregado" in menu[0].lower()

    sel = await sup_wa("PONTO")
    assert "sem celular" in sel[0].lower()

    pick_worker = await sup_wa("1")
    assert "entrada" in pick_worker[0].lower()

    done_punch = await sup_wa("1")  # CHECK_IN
    assert "ponto registrado pelo encarregado" in done_punch[0].lower()

    entries = (await client.get("/api/timekeeping/entries", headers=h_admin)).json()
    assert len(entries) == 1
    assert entries[0]["source"] == "WHATSAPP"
    assert entries[0]["validation_status"] == "APPROVED"
    assert "Encarregado Roberto" in (entries[0]["validation_reason"] or "")

    # 6. Uber-style review validation via API: low rating WITHOUT explanation -> 422
    bad_rev_fail = await client.post(
        "/api/reviews",
        headers=h_admin,
        json={
            "assignment_id": assign_bad,
            "rating": 2,
            "behavior_rating": 2,
            "punctuality_rating": 2,
            "comment": "",
        },
    )
    assert bad_rev_fail.status_code == 422

    # Low rating WITH explanation & tags -> 201
    bad_rev_ok = await client.post(
        "/api/reviews",
        headers=h_admin,
        json={
            "assignment_id": assign_bad,
            "rating": 2,
            "behavior_rating": 2,
            "punctuality_rating": 2,
            "tags": ["Atraso", "Baixa qualidade"],
            "comment": "Chegou atrasado e deixou parede torta.",
        },
    )
    assert bad_rev_ok.status_code == 201
    assert bad_rev_ok.json()["behavior_rating"] == 2
    assert "Atraso" in bad_rev_ok.json()["tags"]

    # High rating for Pedro via Supervisor WhatsApp flow (and confirm PULAR is rejected for low note!)
    rev_menu = await sup_wa("AVALIAR")
    assert "avaliar trabalhador" in rev_menu[0].lower()
    await sup_wa("1")
    await sup_wa("2")
    reject_skip = await sup_wa("PULAR")
    assert "obrigatória" in reject_skip[0].lower()
    confirm_low = await sup_wa("Saiu mais cedo sem avisar")
    assert "avaliação registrada" in confirm_low[0].lower()

    # Give Pedro a 5-star review via API
    good_rev = await client.post(
        "/api/reviews",
        headers=h_admin,
        json={
            "assignment_id": assign_good,
            "rating": 5,
            "behavior_rating": 5,
            "punctuality_rating": 5,
            "tags": ["Caprichoso", "Pontual"],
            "comment": "Excelente acabamento!",
        },
    )
    assert good_rev.status_code == 201

    # Verify matching ranks Pedro Excelente strictly above Marcos BaixaNota on a new job
    job2 = (
        await client.post(
            "/api/job-orders",
            headers=h_admin,
            json={
                "work_site_id": site["id"],
                "title": "Nova Parede",
                "description": "Levantar parede",
                "specialty": "PEDREIRO",
                "vacancies_total": 1,
                "start_date": str(date(2027, 1, 10)),
                "end_date": str(date(2027, 1, 10)),
                "pay_model": "DAILY",
                "pay_rate": 200,
                "auto_dispatch": False,
            },
        )
    ).json()
    cands = (await client.get(f"/api/job-orders/{job2['id']}/candidates", headers=h_admin)).json()
    assert len(cands) == 2
    assert cands[0]["full_name"] == "Pedro Excelente"
    assert cands[0]["match_score"] > cands[1]["match_score"]

    # 7. Overtime via API (POST /api/timekeeping/overtime)
    ot_res = await client.post(
        "/api/timekeeping/overtime",
        headers=h_admin,
        json={
            "assignment_id": assign_good,
            "work_date": str(today),
            "overtime_minutes": 120,
            "overtime_multiplier": 1.5,
            "notes": "Concretagem extra",
        },
    )
    assert ot_res.status_code == 201
    ot_data = ot_res.json()
    assert ot_data["overtime_minutes"] == 120
    # 180 daily / 9h shift (07:00-17:00 minus 1h break) = R$20/h * 2h * 1.5 = R$60.00
    assert ot_data["overtime_amount"] == 60.0
    assert ot_data["total_amount"] >= 60.0

    # Overtime via Supervisor WhatsApp (EXTRA -> worker 2 -> 1h30)
    await sup_wa("EXTRA")
    await sup_wa("1")
    ot_wa = await sup_wa("1h30")
    assert "hora extra contabilizada" in ot_wa[0].lower()

    # Adjust overtime via finance PATCH endpoint
    adj = await client.patch(
        f"/api/finance/summaries/{ot_data['id']}",
        headers=h_admin,
        json={"overtime_minutes": 60, "overtime_multiplier": 2.0, "bonus_amount": 10.0},
    )
    assert adj.status_code == 200
    assert adj.json()["overtime_minutes"] == 60
    assert adj.json()["overtime_amount"] == 40.0  # 20/h * 1h * 2.0

    # PDF & CSV exports include overtime cleanly
    pdf_res = await client.get("/api/finance/export/pdf", headers=h_admin)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")
    csv_res = await client.get("/api/finance/export/csv", headers=h_admin)
    assert csv_res.status_code == 200
    assert "Extras" in csv_res.text

    # Sanity check unused variable
    assert sup_id
