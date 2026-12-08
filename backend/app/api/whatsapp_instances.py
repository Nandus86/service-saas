"""WhatsApp Instances CRUD & Message History / Simulator API."""
from typing import Optional
from uuid import UUID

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
from app.schemas.job_order import MessageResponse
from app.schemas.tenant import (
    SimulateInboundRequest,
    WhatsAppInstanceCreate,
    WhatsAppInstanceResponse,
)
from app.whatsapp.base import IncomingWhatsAppMessage
from app.whatsapp.state_machine import handle_incoming_message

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


@router.get("/messages", response_model=list[MessageResponse])
async def list_whatsapp_messages(
    phone: Optional[str] = Query(default=None),
    limit: int = Query(default=60, le=200),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    tenant_id: Optional[UUID] = Depends(get_current_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Message).order_by(Message.created_at.desc()).limit(limit)
    if tenant_id is not None:
        stmt = stmt.where((Message.tenant_id == tenant_id) | (Message.tenant_id.is_(None)))
    if phone:
        norm = normalize_phone(phone)
        w_res = await db.execute(select(Worker.id).where(Worker.phone == norm))
        wid = w_res.scalar_one_or_none()
        if wid:
            stmt = stmt.where(Message.worker_id == wid)
    res = await db.execute(stmt)
    items = list(res.scalars().all())
    items.reverse()
    return items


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
