"""JobOffer (Convite de Serviço) model."""
import enum
import uuid

from sqlalchemy import Column, DateTime, Enum, Float, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class OfferStatus(str, enum.Enum):
    SENT = "SENT"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"
    EXPIRED = "EXPIRED"
    WAITLIST = "WAITLIST"


class JobOffer(Base):
    __tablename__ = "job_offers"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    job_order_id = Column(Uuid(as_uuid=True), ForeignKey("job_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    wave_number = Column(Integer, default=1, nullable=False)
    match_score = Column(Float, default=0.0, nullable=False)
    status = Column(Enum(OfferStatus), default=OfferStatus.SENT, nullable=False, index=True)
    sent_at = Column(DateTime, default=utcnow, nullable=False)
    responded_at = Column(DateTime, nullable=True)
    expires_at = Column(DateTime, nullable=True)
    decline_reason = Column(String(255), nullable=True)

    job_order = relationship("JobOrder", back_populates="offers")
    worker = relationship("Worker", lazy="selectin")
