"""TimeEntry (Batida de Ponto) model."""
import enum
import uuid

from sqlalchemy import Column, Date, DateTime, Enum, Float, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class TimeEntryType(str, enum.Enum):
    CHECK_IN = "CHECK_IN"
    BREAK_START = "BREAK_START"
    BREAK_END = "BREAK_END"
    CHECK_OUT = "CHECK_OUT"


class TimeEntrySource(str, enum.Enum):
    WHATSAPP = "WHATSAPP"
    APP = "APP"
    MANUAL = "MANUAL"


class ValidationStatus(str, enum.Enum):
    VALIDATED = "VALIDATED"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class TimeEntry(Base):
    __tablename__ = "time_entries"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    assignment_id = Column(Uuid(as_uuid=True), ForeignKey("job_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    work_site_id = Column(Uuid(as_uuid=True), ForeignKey("work_sites.id", ondelete="CASCADE"), nullable=False, index=True)

    work_date = Column(Date, nullable=False, index=True)
    entry_type = Column(Enum(TimeEntryType), nullable=False)
    recorded_at = Column(DateTime, default=utcnow, nullable=False, index=True)
    source = Column(Enum(TimeEntrySource), default=TimeEntrySource.APP, nullable=False)

    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    distance_meters = Column(Float, nullable=True)
    photo_url = Column(String(500), nullable=True)

    validation_status = Column(Enum(ValidationStatus), default=ValidationStatus.VALIDATED, nullable=False, index=True)
    validation_reason = Column(String(255), nullable=True)
    reviewed_by_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    review_notes = Column(Text, nullable=True)

    worker = relationship("Worker", lazy="selectin")
    work_site = relationship("WorkSite", lazy="selectin")
