"""Finance & Review Schemas."""
from datetime import date, datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class WorkdaySummaryResponse(BaseModel):
    id: UUID
    tenant_id: UUID
    assignment_id: UUID
    worker_id: UUID
    worker_name: Optional[str] = None
    worker_pix: Optional[str] = None
    work_site_id: UUID
    work_site_name: Optional[str] = None
    work_date: date
    check_in_at: Optional[datetime] = None
    break_start_at: Optional[datetime] = None
    break_end_at: Optional[datetime] = None
    check_out_at: Optional[datetime] = None
    worked_minutes: int
    break_minutes: int
    late_minutes: int
    overtime_minutes: int
    base_amount: float
    overtime_amount: float
    bonus_amount: float
    deduction_amount: float
    total_amount: float
    payment_status: str
    paid_at: Optional[datetime] = None
    notes: Optional[str] = None

    model_config = {"from_attributes": True}


class WorkdayAdjustmentRequest(BaseModel):
    bonus_amount: Optional[float] = None
    deduction_amount: Optional[float] = None
    overtime_minutes: Optional[int] = Field(default=None, ge=0, le=720)
    overtime_multiplier: Optional[float] = Field(default=None, ge=1.0, le=3.0)
    notes: Optional[str] = None


class OvertimeRecordRequest(BaseModel):
    assignment_id: UUID
    work_date: Optional[date] = None
    overtime_minutes: int = Field(gt=0, le=720)
    overtime_multiplier: Optional[float] = Field(default=None, ge=1.0, le=3.0)
    notes: Optional[str] = None


class MarkPaidRequest(BaseModel):
    summary_ids: list[UUID]
    receipt_url: Optional[str] = None
    notify_whatsapp: bool = True


class ReviewCreateRequest(BaseModel):
    assignment_id: UUID
    rating: int = Field(ge=1, le=5)
    behavior_rating: int = Field(default=5, ge=1, le=5)
    punctuality_rating: int = Field(default=5, ge=1, le=5)
    tags: list[str] = Field(default_factory=list)
    comment: Optional[str] = None


class ReviewResponse(BaseModel):
    id: UUID
    assignment_id: UUID
    worker_id: UUID
    worker_name: Optional[str] = None
    job_title: Optional[str] = None
    work_site_name: Optional[str] = None
    reviewer_role: str
    reviewer_name: Optional[str] = None
    rating: int
    behavior_rating: int = 5
    punctuality_rating: int
    tags: list[str] = Field(default_factory=list)
    comment: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}
