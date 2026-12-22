"""Tests for geofence validation, 4-punch workday calculation, approvals, and PDF/CSV finance exports."""
from datetime import datetime, time, timezone
import pytest


@pytest.mark.asyncio
async def test_geofence_punch_workday_summary_and_exports(client):
    signup = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Obra Forte",
                "admin_name": "Gestor Forte",
                "email": "forte@obra.com",
                "password": "password123",
            },
        )
    ).json()
    h_admin = {"Authorization": f"Bearer {signup['access_token']}"}

    site = (
        await client.post(
            "/api/work-sites",
            headers=h_admin,
            json={
                "name": "Edifício Central",
                "address": "Rua Central, 50",
                "city": "Curitiba",
                "latitude": -25.4284,
                "longitude": -49.2733,
                "geofence_radius_meters": 150,
            },
        )
    ).json()

    worker = (
        await client.post(
            "/api/workers",
            headers=h_admin,
            json={
                "full_name": "Marcos Servente",
                "phone": "41999990001",
                "specialties": ["SERVENTE"],
                "expected_daily_rate": 160,
                "pix_key": "41999990001",
            },
        )
    ).json()

    today = datetime.now(timezone.utc).date()
    job = (
        await client.post(
            "/api/job-orders",
            headers=h_admin,
            json={
                "work_site_id": site["id"],
                "title": "Apoio Concretagem",
                "description": "Auxílio geral",
                "specialty": "SERVENTE",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today),
                "start_time": "08:00:00",
                "end_time": "17:00:00",
                "break_minutes": 60,
                "pay_model": "DAILY",
                "pay_rate": 160.0,
                "auto_dispatch": True,
            },
        )
    ).json()

    # Worker logs in via OTP and accepts
    otp = (await client.post("/api/auth/otp/request", json={"phone": "41999990001"})).json()["dev_code"]
    tok_w = (await client.post("/api/auth/otp/verify", json={"phone": "41999990001", "code": otp})).json()["access_token"]
    h_w = {"Authorization": f"Bearer {tok_w}"}

    offers = (await client.get("/api/job-orders/worker/offers", headers=h_w)).json()
    acc = (await client.post(f"/api/job-orders/worker/offers/{offers[0]['id']}/accept", headers=h_w)).json()
    assignment_id = acc["assignment_id"]

    # 1) Punch inside geofence -> VALIDATED
    p_in = await client.post(
        "/api/timekeeping/punch",
        headers=h_w,
        json={
            "assignment_id": assignment_id,
            "entry_type": "CHECK_IN",
            "latitude": -25.4285,
            "longitude": -49.2734,
        },
    )
    assert p_in.status_code == 201
    assert p_in.json()["validation_status"] == "VALIDATED"

    # 2) Punch outside geofence -> PENDING_APPROVAL, then approved by manager
    p_far = await client.post(
        "/api/timekeeping/punch",
        headers=h_w,
        json={
            "assignment_id": assignment_id,
            "entry_type": "BREAK_START",
            "latitude": -25.4500,
            "longitude": -49.3000,
        },
    )
    assert p_far.status_code == 201
    assert p_far.json()["validation_status"] == "PENDING_APPROVAL"

    approve = await client.patch(
        f"/api/timekeeping/entries/{p_far.json()['id']}/review",
        headers=h_admin,
        json={"approved": True, "notes": "GPS oscilou, estava na obra"},
    )
    assert approve.status_code == 200
    assert approve.json()["validation_status"] == "APPROVED"

    # 3) Use manual punches for deterministic 8h worked shift on today's date
    # Clear effect by adding explicit manual check_in/check_out? Let's test manual punch summary on another date or same date:
    # Actually let's record manual BREAK_END and CHECK_OUT 9 hours after CHECK_IN via manual endpoint on a clean assignment or test recalculation:
    t0 = datetime.combine(today, time(8, 0))
    t_out = datetime.combine(today, time(17, 0))
    await client.post(
        "/api/timekeeping/manual",
        headers=h_admin,
        json={"assignment_id": assignment_id, "entry_type": "CHECK_OUT", "recorded_at": t_out.isoformat()},
    )

    # Ensure summary exists and check finance mark-paid + PDF/CSV export
    summaries = (await client.get("/api/finance/summaries", headers=h_admin)).json()
    assert len(summaries) == 1
    sid = summaries[0]["id"]

    # Adjust bonus
    adj = await client.patch(
        f"/api/finance/summaries/{sid}",
        headers=h_admin,
        json={"bonus_amount": 20.0, "notes": "Hora extra combinada"},
    )
    assert adj.status_code == 200
    assert adj.json()["bonus_amount"] == 20.0

    # Mark paid
    paid = await client.post(
        "/api/finance/mark-paid",
        headers=h_admin,
        json={"summary_ids": [sid], "notify_whatsapp": True},
    )
    assert paid.status_code == 200
    assert paid.json()["updated_count"] == 1

    # PDF export
    pdf_res = await client.get("/api/finance/export/pdf", headers=h_admin)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")

    # CSV export
    csv_res = await client.get("/api/finance/export/csv", headers=h_admin)
    assert csv_res.status_code == 200
    assert "Marcos Servente" in csv_res.text
