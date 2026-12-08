"""JobAssignment (Alocação Confirmada) model."""
import enum
import uuid

from sqlalchemy import Column, DateTime, Enum, Float, ForeignKey, Text, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow
from app.models.job_order import PayModel


class AssignmentStatus(str, enum.Enum):
    CONFIRMED = "CONFIRMED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    NO_SHOW = "NO_SHOW"
    CANCELLED = "CANCELLED"


class JobAssignment(Base):
    __tablename__ = "job_assignments"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    job_order_id = Column(Uuid(as_uuid=True), ForeignKey("job_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    work_site_id = Column(Uuid(as_uuid=True), ForeignKey("work_sites.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    offer_id = Column(Uuid(as_uuid=True), ForeignKey("job_offers.id", ondelete="SET NULL"), nullable=True)

    agreed_rate = Column(Float, nullable=False)
    pay_model = Column(Enum(PayModel), default=PayModel.DAILY, nullable=False)
    status = Column(Enum(AssignmentStatus), default=AssignmentStatus.CONFIRMED, nullable=False, index=True)

    day_before_confirmed_at = Column(DateTime, nullable=True)
    reminder_d1_sent_at = Column(DateTime, nullable=True)
    reminder_h1_sent_at = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    job_order = relationship("JobOrder", back_populates="assignments", lazy="selectin")
    work_site = relationship("WorkSite", lazy="selectin")
    worker = relationship("Worker", lazy="selectin")
