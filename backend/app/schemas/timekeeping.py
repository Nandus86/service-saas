"""Timekeeping (Ponto) Schemas."""
from datetime import date, datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel


class PunchRequest(BaseModel):
    assignment_id: UUID
    entry_type: str  # CHECK_IN | BREAK_START | BREAK_END | CHECK_OUT
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    photo_base64: Optional[str] = None


class ManualPunchRequest(BaseModel):
    assignment_id: UUID
    entry_type: str
    recorded_at: datetime
    notes: Optional[str] = None


class PunchReviewRequest(BaseModel):
    approved: bool
    notes: Optional[str] = None


class TimeEntryResponse(BaseModel):
    id: UUID
    tenant_id: UUID
    assignment_id: UUID
    worker_id: UUID
    worker_name: Optional[str] = None
    work_site_id: UUID
    work_site_name: Optional[str] = None
    work_date: date
    entry_type: str
    recorded_at: datetime
    source: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    distance_meters: Optional[float] = None
    photo_url: Optional[str] = None
    validation_status: str
    validation_reason: Optional[str] = None
    review_notes: Optional[str] = None

    model_config = {"from_attributes": True}
