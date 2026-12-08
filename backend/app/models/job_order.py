"""JobOrder (Demanda de Serviço) model."""
import enum
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    Uuid,
)
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class JobOrderStatus(str, enum.Enum):
    OPEN = "OPEN"
    DISPATCHING = "DISPATCHING"
    FILLED = "FILLED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class PayModel(str, enum.Enum):
    DAILY = "DAILY"
    HOURLY = "HOURLY"
    FIXED = "FIXED"


class JobOrder(Base):
    __tablename__ = "job_orders"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    work_site_id = Column(Uuid(as_uuid=True), ForeignKey("work_sites.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    specialty = Column(String(80), nullable=False, index=True)  # PEDREIRO, SERVENTE, etc.
    vacancies_total = Column(Integer, default=1, nullable=False)
    vacancies_filled = Column(Integer, default=0, nullable=False)

    start_date = Column(Date, nullable=False, index=True)
    end_date = Column(Date, nullable=False, index=True)
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    break_minutes = Column(Integer, default=60, nullable=False)

    pay_model = Column(Enum(PayModel), default=PayModel.DAILY, nullable=False)
    pay_rate = Column(Float, nullable=False)
    provides_lunch = Column(Boolean, default=False, nullable=False)
    provides_transport = Column(Boolean, default=False, nullable=False)

    include_marketplace = Column(Boolean, default=True, nullable=False)
    max_distance_km = Column(Float, default=30.0, nullable=False)
    status = Column(Enum(JobOrderStatus), default=JobOrderStatus.OPEN, nullable=False, index=True)
    current_wave = Column(Integer, default=0, nullable=False)

    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    work_site = relationship("WorkSite", back_populates="job_orders", lazy="selectin")
    offers = relationship("JobOffer", back_populates="job_order", cascade="all, delete-orphan")
    assignments = relationship("JobAssignment", back_populates="job_order", cascade="all, delete-orphan")
