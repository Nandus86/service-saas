"""Review model for post-service ratings (Uber-style feedback)."""
import uuid

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, Text, Uuid

from app.database import Base, utcnow


class Review(Base):
    __tablename__ = "reviews"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    assignment_id = Column(Uuid(as_uuid=True), ForeignKey("job_assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_role = Column(String(32), nullable=False)  # EMPLOYER | SUPERVISOR | TENANT_ADMIN | WORKER
    reviewer_name = Column(String(255), nullable=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="CASCADE"), nullable=False, index=True)
    rating = Column(Integer, nullable=False)  # 1..5 (qualidade)
    behavior_rating = Column(Integer, default=5, nullable=False)  # 1..5 (comportamento/postura)
    punctuality_rating = Column(Integer, default=5, nullable=False)  # 1..5 (pontualidade)
    tags = Column(JSON, default=list, nullable=True)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
