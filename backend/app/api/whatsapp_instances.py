"""WhatsApp Instances CRUD & Message History / Simulator API."""
from typing import Optional
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_tenant_id, get_required_tenant_id, require_role
from app.auth.security import normalize_phone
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
    WhatsAppInstanceCreate,
    WhatsAppInstanceResponse,
)
from app.whatsapp.base import IncomingWhatsAppMessage
from app.whatsapp.state_machine import _session_key, handle_incoming_message

router = APIRouter()


@router.get("/instances", response_model=list[WhatsAppInstanceResponse])
async def list_instances(
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WhatsAppInstance).order_by(WhatsAppInstance.created_at.desc())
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

    instance = WhatsAppInstance(
        tenant_id=tenant_id,
        name=payload.name,
        provider=WhatsAppProviderType(payload.provider),
        base_url=payload.base_url,
        instance_key=payload.instance_key,
        api_token=payload.api_token,
        webhook_secret=payload.webhook_secret,
        phone_number=normalize_phone(payload.phone_number or "") or None,
        status="CONNECTED" if payload.provider == "MOCK" else "CONFIGURED",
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
    stmt = select(WhatsAppInstance).where(WhatsAppInstance.id == instance_id)
    if tenant_id is not None:
        stmt = stmt.where(WhatsAppInstance.tenant_id == tenant_id)
    res = await db.execute(stmt)
    inst = res.scalar_one_or_none()
    if inst is None:
        raise HTTPException(status_code=404, detail="Instância não encontrada")
    await db.delete(inst)
    await db.commit()


@router.post("/instances/{instance_id}/test")
async def test_instance_connection(
    instance_id: UUID,
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WhatsAppInstance).where(WhatsAppInstance.id == instance_id)
    if tenant_id is not None:
        stmt = stmt.where(WhatsAppInstance.tenant_id == tenant_id)
    res = await db.execute(stmt)
    inst = res.scalar_one_or_none()
    if inst is None:
        raise HTTPException(status_code=404, detail="Instância não encontrada")

    detail = "Conectado com sucesso"
    if inst.provider == WhatsAppProviderType.MOCK:
        inst.status = "CONNECTED"
        detail = "Modo Simulador (MOCK) pronto para uso"
    elif inst.provider == WhatsAppProviderType.WHATSMEOW:
        if not inst.base_url:
            inst.status = "ERROR"
            detail = "Base URL não configurada"
        else:
            try:
                url = f"{inst.base_url.rstrip('/')}/api/instance/status"
                headers = {"token": inst.api_token or "", "X-API-Key": inst.api_token or ""}
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(url, headers=headers)
                if resp.status_code < 400:
                    inst.status = "CONNECTED"
                    detail = f"Gateway respondeu HTTP {resp.status_code}"
                else:
                    inst.status = "DISCONNECTED"
                    detail = f"Gateway retornou HTTP {resp.status_code}"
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
    return {"id": str(inst.id), "status": inst.status, "detail": detail}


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
