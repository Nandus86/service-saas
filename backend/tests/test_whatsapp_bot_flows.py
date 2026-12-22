"""Tests for WhatsApp webhook signature (whatsmeow-basileia), onboarding, offer accept, and location punch."""
from datetime import date
import hashlib
import hmac
import json
import time
import pytest


def _sign(secret: str, ts: str, body: bytes) -> str:
    digest = hmac.new(secret.encode("utf-8"), ts.encode("utf-8") + b"." + body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


@pytest.mark.asyncio
async def test_whatsmeow_webhook_signature_and_bot_flows(client):
    signup = (
        await client.post(
            "/api/auth/signup-tenant",
            json={
                "company_name": "Construtora Zap",
                "admin_name": "Gestor Zap",
                "email": "zap@obra.com",
                "password": "password123",
            },
        )
    ).json()
    h_admin = {"Authorization": f"Bearer {signup['access_token']}"}

    # Register WhatsMeow instance with webhook_secret
    secret = "segredo_whatsmeow_123"
    inst = await client.post(
        "/api/whatsapp/instances",
        headers=h_admin,
        json={
            "name": "Instância Obra Zap",
            "provider": "WHATSMEOW",
            "base_url": "http://localhost:8080",
            "instance_key": "zap-obra-1",
            "api_token": "tok123",
            "webhook_secret": secret,
        },
    )
    assert inst.status_code == 201

    # Invalid signature must return 401
    bad_body = json.dumps({"phone": "5511977776666", "text": "Oi"}).encode("utf-8")
    bad_res = await client.post(
        "/api/webhooks/whatsapp/whatsmeow/zap-obra-1",
        content=bad_body,
        headers={
            "Content-Type": "application/json",
            "X-Webhook-Timestamp": str(int(time.time())),
            "X-Webhook-Signature": "sha256=invalido",
        },
    )
    assert bad_res.status_code == 401

    async def send_signed(payload: dict):
        raw = json.dumps(payload).encode("utf-8")
        ts = str(int(time.time()))
        sig = _sign(secret, ts, raw)
        return await client.post(
            "/api/webhooks/whatsapp/whatsmeow/zap-obra-1",
            content=raw,
            headers={
                "Content-Type": "application/json",
                "X-Webhook-Timestamp": ts,
                "X-Webhook-Signature": sig,
            },
        )

    # Full WhatsApp Onboarding flow for a new Pedreiro choosing PRIVATE visibility ("2")
    phone = "5511977776666"
    r = await send_signed({"phone": phone, "text": "Oi"})
    assert r.status_code == 200
    assert "nome completo" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "Pedro Pedreiro"})
    assert "função principal" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "1"})  # PEDREIRO
    assert "cidade e bairro" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "São Paulo - Tatuapé"})
    assert "diária" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "220"})
    assert "visibilidade" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "2"})  # Private!
    assert "pix" in r.json()["replies"][0].lower()

    r = await send_signed({"phone": phone, "text": "11977776666"})
    assert "cadastro concluído" in r.json()["replies"][0].lower()

    # Verify worker created with is_marketplace_visible=False
    workers = (await client.get("/api/workers?scope=team", headers=h_admin)).json()
    assert len(workers) == 1
    assert workers[0]["full_name"] == "Pedro Pedreiro"
    assert workers[0]["is_marketplace_visible"] is False

    # Employer creates site + job and dispatches to Pedro
    site = (
        await client.post(
            "/api/work-sites",
            headers=h_admin,
            json={
                "name": "Obra Tatuapé",
                "address": "Rua Tuiuti, 500",
                "city": "São Paulo",
                "latitude": -23.54,
                "longitude": -46.57,
                "geofence_radius_meters": 200,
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
                "title": "Assentamento Piso",
                "description": "Piso porcelanato",
                "specialty": "PEDREIRO",
                "vacancies_total": 1,
                "start_date": str(today),
                "end_date": str(today),
                "pay_model": "DAILY",
                "pay_rate": 220,
                "auto_dispatch": True,
            },
        )
    ).json()
    assert job["current_wave"] == 1

    # Worker accepts via WhatsApp ("1")
    acc = await send_signed({"phone": phone, "text": "1"})
    assert acc.status_code == 200

    # Worker triggers punch clock via WhatsApp ("PONTO") then sends location
    p1 = await send_signed({"phone": phone, "text": "PONTO"})
    assert "localização atual" in p1.json()["replies"][0].lower()

    p2 = await send_signed(
        {
            "phone": phone,
            "location": {"latitude": -23.5401, "longitude": -46.5701, "name": "Na obra"},
        }
    )
    assert "ponto registrado" in p2.json()["replies"][0].lower()
    assert "validado" in p2.json()["replies"][0].lower()

    # Worker sends free-text message -> routed into assignment chat
    chat = await send_signed({"phone": phone, "text": "Cheguei no portão lateral"})
    assert "encaminhada" in chat.json()["replies"][0].lower()

    # BasileAPI v0.0.8 native webhook format: non-message event is ignored
    conn_evt = await send_signed(
        {
            "EventType": "connection.update",
            "instanceName": "inst-bot",
            "state": "connected",
        }
    )
    assert conn_evt.status_code == 200
    assert conn_evt.json()["status"] == "ignored"

    # BasileAPI v0.0.8 native webhook format: group message is ignored
    grp_evt = await send_signed(
        {
            "EventType": "messages",
            "chat": {"wa_chatid": "120363000000000@g.us", "wa_isGroup": True},
            "message": {
                "messageid": "grp-1",
                "chatid": "120363000000000@g.us",
                "sender_pn": f"{phone}@s.whatsapp.net",
                "isGroup": True,
                "fromMe": False,
                "type": "text",
                "text": "MENU",
            },
        }
    )
    assert grp_evt.status_code == 200
    assert grp_evt.json()["status"] == "ignored"

    # BasileAPI v0.0.8 native webhook format: direct message with @lid chatid resolves sender_pn
    bapi_msg = await send_signed(
        {
            "EventType": "messages",
            "chat": {"wa_chatid": "998877665544@lid", "wa_isGroup": False},
            "message": {
                "messageid": "msg-bapi-1",
                "chatid": "998877665544@lid",
                "sender_pn": f"{phone}@s.whatsapp.net",
                "isGroup": False,
                "fromMe": False,
                "type": "text",
                "text": "MENU",
            },
        }
    )
    assert bapi_msg.status_code == 200
    assert bapi_msg.json()["status"] == "processed"
    assert len(bapi_msg.json()["replies"]) >= 1
