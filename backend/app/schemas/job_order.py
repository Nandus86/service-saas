"""JobOrder, JobOffer, JobAssignment & Chat Message Schemas."""
from datetime import date, datetime, time
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class JobOrderCreate(BaseModel):
    work_site_id: UUID
    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=3)
    specialty: str = Field(min_length=2, max_length=80)
    vacancies_total: int = Field(default=1, ge=1, le=200)
    start_date: date
    end_date: date
    start_time: time = time(7, 0)
    end_time: time = time(17, 0)
    break_minutes: int = Field(default=60, ge=0, le=240)
    pay_model: str = "DAILY"  # DAILY | HOURLY | FIXED
    pay_rate: float = Field(gt=0)
    provides_lunch: bool = False
    provides_transport: bool = False
    include_marketplace: bool = True
    max_distance_km: float = Field(default=30.0, ge=0, le=5000)
    auto_dispatch: bool = False


class JobOrderResponse(BaseModel):
    id: UUID
    tenant_id: UUID
    work_site_id: UUID
    work_site_name: Optional[str] = None
    title: str
    description: str
    specialty: str
    vacancies_total: int
    vacancies_filled: int
    start_date: date
    end_date: date
    start_time: time
    end_time: time
    break_minutes: int
    pay_model: str
    pay_rate: float
    provides_lunch: bool
    provides_transport: bool
    include_marketplace: bool
    max_distance_km: float
    status: str
    current_wave: int
    created_at: datetime

    model_config = {"from_attributes": True}


class JobOfferResponse(BaseModel):
    id: UUID
    job_order_id: UUID
    worker_id: UUID
    worker_name: Optional[str] = None
    worker_phone: Optional[str] = None
    job_title: Optional[str] = None
    work_site_name: Optional[str] = None
    pay_rate: Optional[float] = None
    start_date: Optional[date] = None
    wave_number: int
    match_score: float
    status: str
    sent_at: datetime
    responded_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class JobAssignmentResponse(BaseModel):
    id: UUID
    tenant_id: UUID
    job_order_id: UUID
    work_site_id: UUID
    worker_id: UUID
    worker_name: Optional[str] = None
    worker_phone: Optional[str] = None
    work_site_name: Optional[str] = None
    work_site_address: Optional[str] = None
    work_site_latitude: Optional[float] = None
    work_site_longitude: Optional[float] = None
    geofence_radius_meters: Optional[int] = None
    job_title: Optional[str] = None
    specialty: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    agreed_rate: float
    pay_model: str
    status: str
    day_before_confirmed_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class SendChatMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class MessageResponse(BaseModel):
    id: UUID
    tenant_id: Optional[UUID] = None
    assignment_id: Optional[UUID] = None
    worker_id: Optional[UUID] = None
    sender_role: str
    channel: str
    direction: str
    message_type: str
    content: str
    media_url: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}
