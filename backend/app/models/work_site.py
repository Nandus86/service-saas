"""WorkSite (Obra) model with GPS coordinates and geofence radius."""
import uuid

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import relationship

from app.database import Base, utcnow


class WorkSite(Base):
    __tablename__ = "work_sites"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tenant_id = Column(Uuid(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    supervisor_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(255), nullable=False)
    address = Column(String(500), nullable=False)
    neighborhood = Column(String(120), nullable=True)
    city = Column(String(120), nullable=False)
    reference_point = Column(String(255), nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    geofence_radius_meters = Column(Integer, default=150, nullable=False)
    require_selfie = Column(Boolean, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    tenant = relationship("Tenant", back_populates="work_sites")
    job_orders = relationship("JobOrder", back_populates="work_site", lazy="selectin")
