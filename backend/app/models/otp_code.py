"""OTP Code model for passwordless Worker login via WhatsApp."""
import uuid

from sqlalchemy import Column, DateTime, Integer, String, Uuid

from app.database import Base, utcnow


class OtpCode(Base):
    __tablename__ = "otp_codes"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    phone = Column(String(32), nullable=False, index=True)
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    consumed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
