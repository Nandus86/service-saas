"""WhatsApp Instance Model (whatsmeow-basileia, Meta Cloud API, or Mock)."""
import enum
import uuid

from sqlalchemy import Boolean, Column, DateTime, Enum, ForeignKey, String, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class WhatsAppProviderType(str, enum.Enum):
    WHATSMEOW = "WHATSMEOW"
    META_CLOUD = "META_CLOUD"
    MOCK = "MOCK"


class WhatsAppInstance(Base):
    __tablename__ = "whatsapp_instances"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(120), nullable=False)
    provider = Column(Enum(WhatsAppProviderType), default=WhatsAppProviderType.WHATSMEOW, nullable=False)
    base_url = Column(String(500), nullable=True)
    instance_key = Column(String(120), unique=True, nullable=False, index=True)
    api_token = Column(String(500), nullable=True)
    webhook_secret = Column(String(255), nullable=True)
    phone_number = Column(String(32), nullable=True)
    status = Column(String(40), default="DISCONNECTED", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    tenant = relationship("Tenant", back_populates="whatsapp_instances")
