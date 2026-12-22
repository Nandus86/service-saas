"""Public Webhook Endpoints for WhatsMeow Basileia & Meta Cloud API."""
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.whatsapp_instance import WhatsAppInstance
from app.whatsapp.meta_adapter import parse_meta_webhook
from app.whatsapp.state_machine import handle_incoming_message
from app.whatsapp.whatsmeow_adapter import parse_whatsmeow_webhook, verify_whatsmeow_signature

router = APIRouter()


@router.post("/whatsapp/whatsmeow/{instance_key}")
async def receive_whatsmeow_webhook(
    instance_key: str,
    request: Request,
    x_webhook_signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
    x_webhook_timestamp: str | None = Header(default=None, alias="X-Webhook-Timestamp"),
    x_webhook_event: str | None = Header(default=None, alias="X-Webhook-Event"),
    db: AsyncSession = Depends(get_db),
):
    raw_body = await request.body()
    res = await db.execute(
        select(WhatsAppInstance).where(WhatsAppInstance.instance_key == instance_key, WhatsAppInstance.is_active == True)
    )
    instance = res.scalar_one_or_none()
    if instance is None:
        raise HTTPException(status_code=404, detail="Instância WhatsApp não encontrada")

    if instance.webhook_secret:
        ok = verify_whatsmeow_signature(
            secret=instance.webhook_secret,
            timestamp_header=x_webhook_timestamp,
            signature_header=x_webhook_signature,
            raw_body=raw_body,
        )
        if not ok:
            raise HTTPException(status_code=401, detail="Assinatura HMAC do webhook inválida")

    if x_webhook_event and x_webhook_event.strip().lower() not in ("messages", "message"):
        return {"status": "ignored", "event": x_webhook_event}

    payload = await request.json()
    incoming = parse_whatsmeow_webhook(payload)
    if incoming is None:
        return {"status": "ignored"}

    replies = await handle_incoming_message(db, incoming, tenant_id=instance.tenant_id)
    return {"status": "processed", "replies_count": len(replies), "replies": replies}


@router.get("/whatsapp/meta")
async def verify_meta_webhook(
    hub_mode: str = Query(default="", alias="hub.mode"),
    hub_verify_token: str = Query(default="", alias="hub.verify_token"),
    hub_challenge: str = Query(default="", alias="hub.challenge"),
    db: AsyncSession = Depends(get_db),
):
    if hub_mode == "subscribe":
        res = await db.execute(
            select(WhatsAppInstance).where(
                WhatsAppInstance.webhook_secret == hub_verify_token,
                WhatsAppInstance.is_active == True,
            )
        )
        if res.scalar_one_or_none() is not None:
            return PlainTextResponse(content=hub_challenge)
    raise HTTPException(status_code=403, detail="Verify token inválido")


@router.post("/whatsapp/meta")
async def receive_meta_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    payload = await request.json()
    incoming = parse_meta_webhook(payload)
    if incoming is None:
        return {"status": "ignored"}

    phone_number_id = None
    try:
        phone_number_id = payload["entry"][0]["changes"][0]["value"]["metadata"]["phone_number_id"]
    except Exception:
        pass

    tenant_id = None
    if phone_number_id:
        res = await db.execute(select(WhatsAppInstance).where(WhatsAppInstance.instance_key == phone_number_id))
        inst = res.scalar_one_or_none()
        tenant_id = inst.tenant_id if inst else None

    replies = await handle_incoming_message(db, incoming, tenant_id=tenant_id)
    return {"status": "processed", "replies_count": len(replies)}
