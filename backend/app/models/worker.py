"""Worker and TenantWorker models with marketplace privacy control."""
import enum
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class TenantWorkerStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    BLOCKED = "BLOCKED"


class Worker(Base):
    __tablename__ = "workers"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    full_name = Column(String(255), nullable=False)
    nickname = Column(String(120), nullable=True)
    phone = Column(String(32), unique=True, nullable=False, index=True)
    cpf = Column(String(20), nullable=True)
    specialties = Column(JSON, default=list, nullable=False)  # e.g. ["PEDREIRO", "SERVENTE"]
    experience_years = Column(Integer, default=1, nullable=False)
    has_own_tools = Column(Boolean, default=False, nullable=False)
    city = Column(String(120), nullable=True, index=True)
    neighborhood = Column(String(120), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    max_distance_km = Column(Float, default=25.0, nullable=False)
    expected_daily_rate = Column(Float, default=150.0, nullable=False)
    pix_key = Column(String(255), nullable=True)
    photo_url = Column(String(500), nullable=True)
    availability_days = Column(JSON, default=lambda: ["MON", "TUE", "WED", "THU", "FRI", "SAT"], nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_available = Column(Boolean, default=True, nullable=False)

    # Privacy flag requested by user: when False, worker is NEVER shown to other companies
    is_marketplace_visible = Column(Boolean, default=True, nullable=False, index=True)
    origin_tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True)

    rating_avg = Column(Float, default=5.0, nullable=False)
    rating_count = Column(Integer, default=0, nullable=False)
    punctuality_score = Column(Float, default=100.0, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    tenant_links = relationship("TenantWorker", back_populates="worker", cascade="all, delete-orphan")
    user_account = relationship("User", back_populates="worker", uselist=False, foreign_keys="User.worker_id")


class TenantWorker(Base):
    __tablename__ = "tenant_workers"
    __table_args__ = (UniqueConstraint("tenant_id", "worker_id", name="uq_tenant_worker"),)

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(Enum(TenantWorkerStatus), default=TenantWorkerStatus.APPROVED, nullable=False)
    is_exclusive_private = Column(Boolean, default=False, nullable=False)
    custom_daily_rate = Column(Float, nullable=True)
    internal_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    worker = relationship("Worker", back_populates="tenant_links")
