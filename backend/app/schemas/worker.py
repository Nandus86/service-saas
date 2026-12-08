"""Worker & Privacy Schemas."""
from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class WorkerCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    nickname: Optional[str] = None
    phone: str = Field(min_length=8, max_length=32)
    cpf: Optional[str] = None
    specialties: list[str] = Field(default_factory=lambda: ["SERVENTE"])
    experience_years: int = 1
    has_own_tools: bool = False
    city: Optional[str] = None
    neighborhood: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    max_distance_km: float = 25.0
    expected_daily_rate: float = 150.0
    pix_key: Optional[str] = None
    is_marketplace_visible: bool = True
    is_exclusive_private: bool = False
    custom_daily_rate: Optional[float] = None
    internal_notes: Optional[str] = None


class WorkerUpdate(BaseModel):
    full_name: Optional[str] = None
    nickname: Optional[str] = None
    specialties: Optional[list[str]] = None
    experience_years: Optional[int] = None
    has_own_tools: Optional[bool] = None
    city: Optional[str] = None
    neighborhood: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    max_distance_km: Optional[float] = None
    expected_daily_rate: Optional[float] = None
    pix_key: Optional[str] = None
    availability_days: Optional[list[str]] = None
    is_available: Optional[bool] = None
    is_marketplace_visible: Optional[bool] = None


class WorkerResponse(BaseModel):
    id: UUID
    full_name: str
    nickname: Optional[str] = None
    phone: str
    specialties: list[str]
    experience_years: int
    has_own_tools: bool
    city: Optional[str] = None
    neighborhood: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    max_distance_km: float
    expected_daily_rate: float
    pix_key: Optional[str] = None
    photo_url: Optional[str] = None
    availability_days: list[str]
    is_active: bool
    is_available: bool
    is_marketplace_visible: bool
    origin_tenant_id: Optional[UUID] = None
    rating_avg: float
    rating_count: int
    punctuality_score: float
    tenant_status: Optional[str] = None
    is_exclusive_private: Optional[bool] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TenantWorkerStatusUpdate(BaseModel):
    status: str  # APPROVED | BLOCKED | PENDING
    custom_daily_rate: Optional[float] = None
    is_exclusive_private: Optional[bool] = None
    internal_notes: Optional[str] = None
