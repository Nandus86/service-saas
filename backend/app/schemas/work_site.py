"""WorkSite (Obra) Schemas."""
from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class WorkSiteCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    address: str = Field(min_length=3, max_length=500)
    neighborhood: Optional[str] = None
    city: str = Field(min_length=2, max_length=120)
    reference_point: Optional[str] = None
    latitude: float
    longitude: float
    geofence_radius_meters: int = Field(default=150, ge=20, le=5000)
    require_selfie: Optional[bool] = None
    supervisor_user_id: Optional[UUID] = None


class WorkSiteUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    neighborhood: Optional[str] = None
    city: Optional[str] = None
    reference_point: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    geofence_radius_meters: Optional[int] = None
    require_selfie: Optional[bool] = None
    supervisor_user_id: Optional[UUID] = None
    is_active: Optional[bool] = None


class WorkSiteResponse(BaseModel):
    id: UUID
    tenant_id: UUID
    supervisor_user_id: Optional[UUID] = None
    name: str
    address: str
    neighborhood: Optional[str] = None
    city: str
    reference_point: Optional[str] = None
    latitude: float
    longitude: float
    geofence_radius_meters: int
    require_selfie: Optional[bool] = None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}
