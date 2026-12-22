"""Tenant Model - Multi-tenancy support."""
import uuid

from sqlalchemy import Boolean, Column, DateTime, JSON, String, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


DEFAULT_TENANT_SETTINGS = {
    "default_geofence_radius_meters": 150,
    "require_selfie_on_punch": False,
    "late_tolerance_minutes": 15,
    "allow_overtime": True,
    "overtime_multiplier": 1.5,
    "allow_direct_contact_after_accept": False,
    "use_shared_marketplace": True,
    "wave_size": 5,
    "offer_ttl_minutes": 60,
}


class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    document = Column(String(32), nullable=True)  # CNPJ / CPF
    plan = Column(String(50), default="STARTER", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    settings = Column(JSON, default=lambda: dict(DEFAULT_TENANT_SETTINGS), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    users = relationship("User", back_populates="tenant", lazy="selectin")
    work_sites = relationship("WorkSite", back_populates="tenant", lazy="selectin")
    whatsapp_instances = relationship("WhatsAppInstance", back_populates="tenant", lazy="selectin")

    def get_setting(self, key: str, default=None):
        cfg = self.settings or {}
        if key in cfg:
            return cfg[key]
        return DEFAULT_TENANT_SETTINGS.get(key, default)
