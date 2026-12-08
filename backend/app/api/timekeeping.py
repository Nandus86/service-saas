"""Timekeeping (Ponto Eletrônico por GPS/Selfie/WhatsApp) Endpoints."""
from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, get_current_worker, get_required_tenant_id, require_role
from app.database import get_db, utcnow
from app.models.job_assignment import JobAssignment
from app.models.time_entry import TimeEntry, TimeEntrySource, TimeEntryType, ValidationStatus
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.worker import Worker
from app.schemas.timekeeping import (
    ManualPunchRequest,
    PunchRequest,
    PunchReviewRequest,
    TimeEntryResponse,
)
from app.services.geofence_service import recalculate_workday_summary, record_time_entry
from app.services.storage_service import save_base64_image

router = APIRouter()


def _serialize_entry(e: TimeEntry, worker_name: Optional[str], site_name: Optional[str]) -> TimeEntryResponse:
    return TimeEntryResponse(
        id=e.id,
        tenant_id=e.tenant_id,
        assignment_id=e.assignment_id,
        worker_id=e.worker_id,
        worker_name=worker_name,
        work_site_id=e.work_site_id,
        work_site_name=site_name,
        work_date=e.work_date,
        entry_type=e.entry_type.value,
        recorded_at=e.recorded_at,
        source=e.source.value,
        latitude=e.latitude,
        longitude=e.longitude,
        distance_meters=e.distance_meters,
        photo_url=e.photo_url,
        validation_status=e.validation_status.value,
        validation_reason=e.validation_reason,
        review_notes=e.review_notes,
    )


@router.post("/punch", response_model=TimeEntryResponse, status_code=201)
async def worker_punch(
    payload: PunchRequest,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JobAssignment).where(
            JobAssignment.id == payload.assignment_id,
            JobAssignment.worker_id == worker.id,
        )
    )
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    photo_url = await save_base64_image(payload.photo_base64) if payload.photo_base64 else None
    entry = await record_time_entry(
        db,
        assignment=assignment,
        entry_type=TimeEntryType(payload.entry_type),
        source=TimeEntrySource.APP,
        lat=payload.latitude,
        lon=payload.longitude,
        photo_url=photo_url,
    )
    site_res = await db.execute(select(WorkSite.name).where(WorkSite.id == entry.work_site_id))
    return _serialize_entry(entry, worker.full_name, site_res.scalar_one_or_none())


@router.post("/manual", response_model=TimeEntryResponse, status_code=201)
async def manual_punch(
    payload: ManualPunchRequest,
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JobAssignment).where(
            JobAssignment.id == payload.assignment_id,
            JobAssignment.tenant_id == tenant_id,
        )
    )
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    entry = await record_time_entry(
        db,
        assignment=assignment,
        entry_type=TimeEntryType(payload.entry_type),
        source=TimeEntrySource.MANUAL,
        recorded_at=payload.recorded_at.replace(tzinfo=None) if payload.recorded_at.tzinfo else payload.recorded_at,
        manual_by_user_id=current_user.id,
        review_notes=payload.notes,
    )
    w_res = await db.execute(select(Worker.full_name).where(Worker.id == entry.worker_id))
    s_res = await db.execute(select(WorkSite.name).where(WorkSite.id == entry.work_site_id))
    return _serialize_entry(entry, w_res.scalar_one_or_none(), s_res.scalar_one_or_none())


@router.get("/entries", response_model=list[TimeEntryResponse])
async def list_time_entries(
    work_date: Optional[date] = Query(default=None),
    validation_status: Optional[str] = Query(default=None),
    work_site_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(TimeEntry, Worker.full_name, WorkSite.name)
        .join(Worker, TimeEntry.worker_id == Worker.id)
        .join(WorkSite, TimeEntry.work_site_id == WorkSite.id)
        .order_by(TimeEntry.recorded_at.desc())
    )
    if current_user.role == UserRole.WORKER:
        stmt = stmt.where(TimeEntry.worker_id == current_user.worker_id)
    elif current_user.role != UserRole.SUPERADMIN:
        stmt = stmt.where(TimeEntry.tenant_id == current_user.tenant_id)

    if work_date:
        stmt = stmt.where(TimeEntry.work_date == work_date)
    if validation_status:
        stmt = stmt.where(TimeEntry.validation_status == ValidationStatus(validation_status))
    if work_site_id:
        stmt = stmt.where(TimeEntry.work_site_id == work_site_id)

    res = await db.execute(stmt.limit(200))
    return [_serialize_entry(e, wname, sname) for e, wname, sname in res.all()]


@router.patch("/entries/{entry_id}/review", response_model=TimeEntryResponse)
async def review_time_entry(
    entry_id: UUID,
    payload: PunchReviewRequest,
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(TimeEntry).where(TimeEntry.id == entry_id, TimeEntry.tenant_id == tenant_id)
    )
    entry = res.scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=404, detail="Registro de ponto não encontrado")

    entry.validation_status = ValidationStatus.APPROVED if payload.approved else ValidationStatus.REJECTED
    entry.reviewed_by_user_id = current_user.id
    entry.reviewed_at = utcnow()
    entry.review_notes = payload.notes

    assign_res = await db.execute(select(JobAssignment).where(JobAssignment.id == entry.assignment_id))
    assignment = assign_res.scalar_one()
    await recalculate_workday_summary(db, assignment, entry.work_date)
    await db.commit()
    await db.refresh(entry)

    w_res = await db.execute(select(Worker.full_name).where(Worker.id == entry.worker_id))
    s_res = await db.execute(select(WorkSite.name).where(WorkSite.id == entry.work_site_id))
    return _serialize_entry(entry, w_res.scalar_one_or_none(), s_res.scalar_one_or_none())
