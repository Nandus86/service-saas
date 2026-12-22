"""WorkdaySummary (Consolidado Diário de Horas e Pagamento) model."""
import enum
import uuid

from sqlalchemy import (
    Column,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class PaymentStatus(str, enum.Enum):
    OPEN = "OPEN"
    APPROVED = "APPROVED"
    PAID = "PAID"


class WorkdaySummary(Base):
    __tablename__ = "workday_summaries"
    __table_args__ = (UniqueConstraint("assignment_id", "work_date", name="uq_assignment_work_date"),)

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    assignment_id = Column(Uuid(as_uuid=True), ForeignKey("job_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    work_site_id = Column(Uuid(as_uuid=True), ForeignKey("work_sites.id", ondelete="CASCADE"), nullable=False, index=True)
    work_date = Column(Date, nullable=False, index=True)

    check_in_at = Column(DateTime, nullable=True)
    break_start_at = Column(DateTime, nullable=True)
    break_end_at = Column(DateTime, nullable=True)
    check_out_at = Column(DateTime, nullable=True)

    worked_minutes = Column(Integer, default=0, nullable=False)
    break_minutes = Column(Integer, default=0, nullable=False)
    late_minutes = Column(Integer, default=0, nullable=False)
    overtime_minutes = Column(Integer, default=0, nullable=False)
    manual_overtime_minutes = Column(Integer, default=0, nullable=False)

    base_amount = Column(Float, default=0.0, nullable=False)
    overtime_amount = Column(Float, default=0.0, nullable=False)
    bonus_amount = Column(Float, default=0.0, nullable=False)
    deduction_amount = Column(Float, default=0.0, nullable=False)
    total_amount = Column(Float, default=0.0, nullable=False)

    payment_status = Column(Enum(PaymentStatus), default=PaymentStatus.OPEN, nullable=False, index=True)
    paid_at = Column(DateTime, nullable=True)
    payment_receipt_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    worker = relationship("Worker", lazy="selectin")
    work_site = relationship("WorkSite", lazy="selectin")
