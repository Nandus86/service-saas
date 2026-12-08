"""WhatsApp Dispatcher: resolves tenant provider, sends message, and logs in messages table."""
import logging
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.message import Message
from app.models.whatsapp_instance import WhatsAppInstance, WhatsAppProviderType
from app.whatsapp.base import WhatsAppProvider
from app.whatsapp.meta_adapter import MetaCloudAdapter
from app.whatsapp.mock_adapter import MockWhatsAppAdapter
from app.whatsapp.whatsmeow_adapter import WhatsMeowAdapter

logger = logging.getLogger(__name__)


async def resolve_provider(
    db: AsyncSession,
    tenant_id: Optional[UUID] = None,
) -> tuple[WhatsAppProvider, Optional[WhatsAppInstance]]:
    instance: Optional[WhatsAppInstance] = None
    if tenant_id is not None:
        res = await db.execute(
            select(WhatsAppInstance)
            .where(WhatsAppInstance.tenant_id == tenant_id, WhatsAppInstance.is_active == True)
            .order_by(WhatsAppInstance.is_default.desc(), WhatsAppInstance.created_at.desc())
            .limit(1)
        )
        instance = res.scalar_one_or_none()

    if instance is None:
        res = await db.execute(
            select(WhatsAppInstance)
            .where(WhatsAppInstance.tenant_id.is_(None), WhatsAppInstance.is_active == True)
            .order_by(WhatsAppInstance.is_default.desc(), WhatsAppInstance.created_at.desc())
            .limit(1)
        )
        instance = res.scalar_one_or_none()

    if settings.WHATSAPP_MOCK_MODE or instance is None or instance.provider == WhatsAppProviderType.MOCK:
        return MockWhatsAppAdapter(), instance

    if instance.provider == WhatsAppProviderType.META_CLOUD:
        return (
            MetaCloudAdapter(
                phone_number_id=instance.instance_key,
                access_token=instance.api_token or "",
            ),
            instance,
        )

    return (
        WhatsMeowAdapter(
            base_url=instance.base_url or settings.DEFAULT_WHATSMEOW_BASE_URL,
            api_token=instance.api_token or settings.DEFAULT_WHATSMEOW_TOKEN,
        ),
        instance,
    )


async def send_whatsapp_text(
    db: AsyncSession,
    phone: str,
    text: str,
    tenant_id: Optional[UUID] = None,
    worker_id: Optional[UUID] = None,
    assignment_id: Optional[UUID] = None,
    sender_role: str = "SYSTEM",
    sender_user_id: Optional[UUID] = None,
    metadata_json: Optional[dict[str, Any]] = None,
) -> Message:
    provider, instance = await resolve_provider(db, tenant_id)
    ext_id = None
    send_error = None
    try:
        res = await provider.send_text(phone, text)
        ext_id = res.get("external_id") or res.get("job_id")
    except Exception as exc:
        logger.warning("WhatsApp send failed (%s), logging anyway: %s", phone, exc)
        send_error = str(exc)

    msg = Message(
        tenant_id=tenant_id,
        assignment_id=assignment_id,
        worker_id=worker_id,
        sender_role=sender_role,
        sender_user_id=sender_user_id,
        channel="WHATSAPP",
        direction="OUTBOUND",
        message_type="text",
        content=text,
        external_id=ext_id,
        metadata_json={
            **(metadata_json or {}),
            "phone": phone,
            "instance_key": instance.instance_key if instance else "mock",
            **({"send_error": send_error} if send_error else {}),
        },
    )
    db.add(msg)
    await db.flush()
    return msg


async def send_whatsapp_location(
    db: AsyncSession,
    phone: str,
    latitude: float,
    longitude: float,
    name: str,
    address: str,
    tenant_id: Optional[UUID] = None,
    worker_id: Optional[UUID] = None,
    assignment_id: Optional[UUID] = None,
) -> Message:
    provider, _ = await resolve_provider(db, tenant_id)
    try:
        await provider.send_location(phone, latitude, longitude, name=name, address=address)
    except Exception as exc:
        logger.warning("WhatsApp location send failed (%s): %s", phone, exc)

    msg = Message(
        tenant_id=tenant_id,
        assignment_id=assignment_id,
        worker_id=worker_id,
        sender_role="SYSTEM",
        channel="WHATSAPP",
        direction="OUTBOUND",
        message_type="location",
        content=f"Local da obra: {name} - {address}",
        metadata_json={"phone": phone, "latitude": latitude, "longitude": longitude},
    )
    db.add(msg)
    await db.flush()
    return msg
