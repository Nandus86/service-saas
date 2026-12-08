"""Message model for mediated employer-worker chat & WhatsApp audit log."""
import uuid

from sqlalchemy import Column, DateTime, ForeignKey, JSON, String, Text, Uuid

from app.database import Base, utcnow


class Message(Base):
    __tablename__ = "messages"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True)
    assignment_id = Column(Uuid(as_uuid=True), ForeignKey("job_assignments.id", ondelete="SET NULL"), nullable=True, index=True)
    worker_id = Column(Uuid(as_uuid=True), ForeignKey("workers.id", ondelete="SET NULL"), nullable=True, index=True)
    sender_role = Column(String(32), nullable=False)  # SYSTEM | EMPLOYER | WORKER
    sender_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    channel = Column(String(32), default="WHATSAPP", nullable=False)  # WHATSAPP | APP
    direction = Column(String(16), default="OUTBOUND", nullable=False)  # INBOUND | OUTBOUND
    message_type = Column(String(32), default="text", nullable=False)  # text | location | image | menu
    content = Column(Text, nullable=False)
    media_url = Column(String(500), nullable=True)
    external_id = Column(String(255), nullable=True)
    metadata_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)
