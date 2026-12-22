"""WhatsApp Instances CRUD, WhatsMeow Pairing/QR, Webhook Sync & Simulator API."""
from typing import Optional
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_tenant_id, get_required_tenant_id, require_role
from app.auth.security import normalize_phone
from app.config import settings
from app.database import get_db
from app.models.message import Message
from app.models.user import User, UserRole
from app.models.whatsapp_instance import WhatsAppInstance, WhatsAppProviderType
from app.models.worker import Worker
from app.redis_client import redis_client
from app.schemas.job_order import MessageResponse
from app.schemas.tenant import (
    SimulateInboundRequest,
    SimulatorResetRequest,
    WhatsAppConnectRequest,
    WhatsAppInstanceCreate,
    WhatsAppInstanceResponse,
)
from app.whatsapp.base import IncomingWhatsAppMessage
from app.whatsapp.state_machine import _session_key, handle_incoming_message
from app.whatsapp.whatsmeow_adapter import WhatsMeowAdapter

router = APIRouter()


def _map_whatsmeow_status(data: dict) -> tuple[str, str]:
    status_obj = data.get("status") if isinstance(data.get("status"), dict) else {}
    state = str(data.get("state") or "").lower()
    connected = bool(status_obj.get("connected"))
    logged_in = bool(status_obj.get("loggedIn"))
    if state == "connected" or (connected and logged_in):
        jid = status_obj.get("jid") or ""
        return "CONNECTED", f"Conectado e autenticado ({jid})" if jid else "Conectado e autenticado"
    if state == "connecting" or (connected and not logged_in):
        return "CONNECTING", "Aguardando leitura do QR Code / código de pareamento"
    return "DISCONNECTED", "Desconectado — clique em Conectar / QR Code para parear o WhatsApp"


async def _get_instance_or_404(
    db: AsyncSession,
    instance_id: UUID,
    tenant_id: Optional[UUID],
) -> WhatsAppInstance:
    stmt = select(WhatsAppInstance).where(WhatsAppInstance.id == instance_id)
    if tenant_id is not None:
        stmt = stmt.where(WhatsAppInstance.tenant_id == tenant_id)
    res = await db.execute(stmt)
    inst = res.scalar_one_or_none()
    if inst is None:
        raise HTTPException(status_code=404, detail="Instância não encontrada")
    return inst


def _build_webhook_url(request: Request, instance_key: str) -> str:
    # Prefer forwarded proto/host behind Traefik/Easypanel proxy so webhook URL is always HTTPS
    fwd_proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip()
    fwd_host = request.headers.get("x-forwarded-host", "").split(",")[0].strip()
    if fwd_host:
        proto = fwd_proto or ("https" if "easypanel.host" in fwd_host else "http")
        if "easypanel.host" in fwd_host:
            proto = "https"
        return f"{proto}://{fwd_host}/api/webhooks/whatsapp/whatsmeow/{instance_key}"
    base = str(request.base_url).rstrip("/")
    if "easypanel.host" in base and base.startswith("http://"):
        base = "https://" + base[len("http://"):]
    if "easypanel.host" in base or base.startswith("https://"):
        return f"{base}/api/webhooks/whatsapp/whatsmeow/{instance_key}"
    return f"{settings.PUBLIC_APP_URL.rstrip('/')}/api/webhooks/whatsapp/whatsmeow/{instance_key}"


@router.get("/instances", response_model=list[WhatsAppInstanceResponse])
async def list_instances(
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WhatsAppInstance).order_by(WhatsAppInstance.is_default.desc(), WhatsAppInstance.created_at.desc())
    if tenant_id is not None:
        stmt = stmt.where(WhatsAppInstance.tenant_id == tenant_id)
    res = await db.execute(stmt)
    return res.scalars().all()


@router.post("/instances", response_model=WhatsAppInstanceResponse, status_code=201)
async def create_instance(
    payload: WhatsAppInstanceCreate,
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    exists = await db.execute(select(WhatsAppInstance.id).where(WhatsAppInstance.instance_key == payload.instance_key))
    if exists.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="instance_key já cadastrada")

    # If setting as default, unset other defaults for this tenant
    if payload.is_default:
        others_res = await db.execute(
            select(WhatsAppInstance).where(WhatsAppInstance.tenant_id == tenant_id, WhatsAppInstance.is_default == True)
        )
        for other in others_res.scalars().all():
            other.is_default = False

    instance = WhatsAppInstance(
        tenant_id=tenant_id,
        name=payload.name,
        provider=WhatsAppProviderType(payload.provider),
        base_url=payload.base_url or (settings.DEFAULT_WHATSMEOW_BASE_URL if payload.provider == "WHATSMEOW" else None),
        instance_key=payload.instance_key,
        api_token=payload.api_token,
        webhook_secret=payload.webhook_secret,
        phone_number=normalize_phone(payload.phone_number or "") or None,
        status="CONNECTED" if payload.provider == "MOCK" else "DISCONNECTED",
        is_default=payload.is_default,
    )
    db.add(instance)
    await db.commit()
    await db.refresh(instance)
    return instance


@router.delete("/instances/{instance_id}", status_code=204)
async def delete_instance(
    instance_id: UUID,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    inst = await _get_instance_or_404(db, instance_id, tenant_id)
    await db.delete(inst)
    await db.commit()


@router.post("/instances/{instance_id}/test")
async def test_instance_connection(
    instance_id: UUID,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    inst = await _get_instance_or_404(db, instance_id, tenant_id)
    detail = "Conectado com sucesso"
    extra: dict = {}

    if inst.provider == WhatsAppProviderType.MOCK:
        inst.status = "CONNECTED"
        detail = "Modo Simulador (MOCK) pronto para uso"
    elif inst.provider == WhatsAppProviderType.WHATSMEOW:
        base_url = inst.base_url or settings.DEFAULT_WHATSMEOW_BASE_URL
        token = inst.api_token or settings.DEFAULT_WHATSMEOW_TOKEN
        if not base_url or not token:
            inst.status = "ERROR"
            detail = "Base URL ou API Token não configurados"
        else:
            try:
                adapter = WhatsMeowAdapter(base_url=base_url, api_token=token)
                data = await adapter.get_status()
                new_status, detail = _map_whatsmeow_status(data)
                inst.status = new_status
                extra = {
                    "state": data.get("state"),
                    "qrcode": data.get("qrcode"),
                    "paircode": data.get("paircode"),
                    "jid": (data.get("status") or {}).get("jid") if isinstance(data.get("status"), dict) else None,
                }
            except Exception as exc:
                inst.status = "DISCONNECTED"
                detail = f"Falha ao conectar no gateway: {exc}"
    else:  # META_CLOUD
        if not inst.api_token or not inst.instance_key:
            inst.status = "ERROR"
            detail = "Phone Number ID ou Access Token ausentes"
        else:
            try:
                url = f"https://graph.facebook.com/v21.0/{inst.instance_key}"
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(url, headers={"Authorization": f"Bearer {inst.api_token}"})
                inst.status = "CONNECTED" if resp.status_code < 400 else "DISCONNECTED"
                detail = f"Meta Graph API HTTP {resp.status_code}"
            except Exception as exc:
                inst.status = "DISCONNECTED"
                detail = f"Falha ao consultar Meta API: {exc}"

    await db.commit()
    await db.refresh(inst)
    return {"id": str(inst.id), "status": inst.status, "detail": detail, **extra}


@router.post("/instances/{instance_id}/connect")
async def connect_instance(
    instance_id: UUID,
    payload: WhatsAppConnectRequest = WhatsAppConnectRequest(),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    inst = await _get_instance_or_404(db, instance_id, tenant_id)
    if inst.provider != WhatsAppProviderType.WHATSMEOW:
        raise HTTPException(status_code=400, detail="Pareamento QR/Código disponível apenas para WHATSMEOW")

    base_url = inst.base_url or settings.DEFAULT_WHATSMEOW_BASE_URL
    token = inst.api_token or settings.DEFAULT_WHATSMEOW_TOKEN
    if not base_url or not token:
        raise HTTPException(status_code=400, detail="Base URL ou API Token não configurados nesta instância")

    adapter = WhatsMeowAdapter(base_url=base_url, api_token=token)
    try:
        data = await adapter.connect(phone=payload.phone)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"Gateway WhatsMeow retornou HTTP {exc.response.status_code}: {exc.response.text[:200]}")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Falha ao solicitar pareamento: {exc}")

    new_status, detail = _map_whatsmeow_status(data)
    inst.status = new_status
    if payload.phone:
        inst.phone_number = normalize_phone(payload.phone)
    await db.commit()
    await db.refresh(inst)

    return {
        "id": str(inst.id),
        "status": inst.status,
        "detail": detail,
        "state": data.get("state"),
        "qrcode": data.get("qrcode"),
        "paircode": data.get("paircode"),
        "pairing_expires_at": data.get("pairing_expires_at"),
    }


@router.post("/instances/{instance_id}/disconnect")
async def disconnect_instance(
    instance_id: UUID,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    inst = await _get_instance_or_404(db, instance_id, tenant_id)
    if inst.provider != WhatsAppProviderType.WHATSMEOW:
        inst.status = "DISCONNECTED"
        await db.commit()
        return {"id": str(inst.id), "status": inst.status, "detail": "Desconectado"}

    base_url = inst.base_url or settings.DEFAULT_WHATSMEOW_BASE_URL
    token = inst.api_token or settings.DEFAULT_WHATSMEOW_TOKEN
    adapter = WhatsMeowAdapter(base_url=base_url, api_token=token)
    try:
        await adapter.disconnect()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Falha ao desconectar no gateway: {exc}")

    inst.status = "DISCONNECTED"
    await db.commit()
    return {"id": str(inst.id), "status": inst.status, "detail": "WhatsApp desvinculado com sucesso"}


@router.post("/instances/{instance_id}/sync-webhook")
async def sync_instance_webhook(
    instance_id: UUID,
    request: Request,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    inst = await _get_instance_or_404(db, instance_id, tenant_id)
    if inst.provider != WhatsAppProviderType.WHATSMEOW:
        raise HTTPException(status_code=400, detail="Sincronização automática disponível apenas para WHATSMEOW")

    base_url = inst.base_url or settings.DEFAULT_WHATSMEOW_BASE_URL
    token = inst.api_token or settings.DEFAULT_WHATSMEOW_TOKEN
    webhook_url = _build_webhook_url(request, inst.instance_key)

    adapter = WhatsMeowAdapter(base_url=base_url, api_token=token)
    try:
        res = await adapter.sync_webhook(webhook_url, secret=inst.webhook_secret)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"Gateway recusou webhook (HTTP {exc.response.status_code}): {exc.response.text[:200]}")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Falha ao registrar webhook: {exc}")

    return {"status": "synced", "webhook_url": webhook_url, "gateway_response": res}


@router.get("/messages", response_model=list[MessageResponse])
async def list_whatsapp_messages(
    phone: Optional[str] = Query(default=None),
    limit: int = Query(default=60, le=200),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Message).order_by(Message.created_at.desc()).limit(limit * 3 if phone else limit)
    if tenant_id is not None:
        stmt = stmt.where((Message.tenant_id == tenant_id) | (Message.tenant_id.is_(None)))

    wid = None
    norm = normalize_phone(phone) if phone else None
    if norm:
        w_res = await db.execute(select(Worker.id).where(Worker.phone == norm))
        wid = w_res.scalar_one_or_none()

    res = await db.execute(stmt)
    raw_items = list(res.scalars().all())
    if norm:
        items = [
            m
            for m in raw_items
            if (wid is not None and m.worker_id == wid)
            or normalize_phone(str((m.metadata_json or {}).get("phone", ""))) == norm
        ][:limit]
    else:
        items = raw_items[:limit]

    items.reverse()
    return items


@router.post("/simulator/reset")
async def reset_simulator_session(
    payload: SimulatorResetRequest,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
):
    norm = normalize_phone(payload.phone)
    await redis_client.delete(_session_key(norm))
    return {"status": "reset", "phone": norm}


@router.post("/simulate-inbound")
async def simulate_inbound_message(
    payload: SimulateInboundRequest,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    incoming = IncomingWhatsAppMessage(
        phone=normalize_phone(payload.phone),
        message_type=payload.message_type,
        text=payload.text,
        latitude=payload.latitude,
        longitude=payload.longitude,
        media_url=payload.media_url,
    )
    replies = await handle_incoming_message(db, incoming, tenant_id=tenant_id)
    return {"status": "processed", "phone": incoming.phone, "replies": replies}
