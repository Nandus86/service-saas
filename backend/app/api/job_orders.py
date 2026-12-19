"""JobOrders (Demandas), Matching Preview, Dispatch Waves & Worker Offer Actions."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_worker, get_required_tenant_id, require_role
from app.database import get_db
from app.models.job_offer import JobOffer, OfferStatus
from app.models.job_order import JobOrder, JobOrderStatus, PayModel
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.worker import Worker
from app.schemas.job_order import (
    JobAssignmentResponse,
    JobOfferResponse,
    JobOrderCreate,
    JobOrderResponse,
)
from app.services import matching_service

router = APIRouter()


def _serialize_job(job: JobOrder, site_name: Optional[str] = None) -> JobOrderResponse:
    return JobOrderResponse(
        id=job.id,
        tenant_id=job.tenant_id,
        work_site_id=job.work_site_id,
        work_site_name=site_name or (job.work_site.name if job.work_site else None),
        title=job.title,
        description=job.description,
        specialty=job.specialty,
        vacancies_total=job.vacancies_total,
        vacancies_filled=job.vacancies_filled,
        start_date=job.start_date,
        end_date=job.end_date,
        start_time=job.start_time,
        end_time=job.end_time,
        break_minutes=job.break_minutes,
        pay_model=job.pay_model.value,
        pay_rate=job.pay_rate,
        provides_lunch=job.provides_lunch,
        provides_transport=job.provides_transport,
        include_marketplace=job.include_marketplace,
        max_distance_km=job.max_distance_km,
        status=job.status.value,
        current_wave=job.current_wave,
        created_at=job.created_at,
    )


@router.get("", response_model=list[JobOrderResponse])
async def list_job_orders(
    status: Optional[str] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(JobOrder).where(JobOrder.tenant_id == tenant_id).order_by(JobOrder.created_at.desc())
    if status:
        stmt = stmt.where(JobOrder.status == JobOrderStatus(status))
    res = await db.execute(stmt)
    return [_serialize_job(j) for j in res.scalars().all()]


@router.post("", response_model=JobOrderResponse, status_code=201)
async def create_job_order(
    payload: JobOrderCreate,
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    site_res = await db.execute(select(WorkSite).where(WorkSite.id == payload.work_site_id, WorkSite.tenant_id == tenant_id))
    site = site_res.scalar_one_or_none()
    if site is None:
        raise HTTPException(status_code=404, detail="Obra não encontrada")

    job = JobOrder(
        tenant_id=tenant_id,
        work_site_id=site.id,
        created_by_user_id=current_user.id,
        title=payload.title,
        description=payload.description,
        specialty=payload.specialty.strip().upper(),
        vacancies_total=payload.vacancies_total,
        start_date=payload.start_date,
        end_date=payload.end_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        break_minutes=payload.break_minutes,
        pay_model=PayModel(payload.pay_model),
        pay_rate=payload.pay_rate,
        provides_lunch=payload.provides_lunch,
        provides_transport=payload.provides_transport,
        include_marketplace=payload.include_marketplace,
        max_distance_km=payload.max_distance_km,
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    if payload.auto_dispatch:
        await matching_service.dispatch_wave(db, job)
        await db.refresh(job)

    return _serialize_job(job, site.name)


# Worker Endpoints for Offers (registered before /{job_id}/* to avoid UUID path collision)
@router.get("/worker/offers", response_model=list[JobOfferResponse])
async def list_my_offers(
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JobOffer, JobOrder, WorkSite)
        .join(JobOrder, JobOffer.job_order_id == JobOrder.id)
        .join(WorkSite, JobOrder.work_site_id == WorkSite.id)
        .where(JobOffer.worker_id == worker.id)
        .order_by(JobOffer.sent_at.desc())
    )
    return [
        JobOfferResponse(
            id=o.id,
            job_order_id=o.job_order_id,
            worker_id=o.worker_id,
            worker_name=worker.full_name,
            worker_phone=worker.phone,
            job_title=j.title,
            work_site_name=s.name,
            pay_rate=j.pay_rate,
            start_date=j.start_date,
            wave_number=o.wave_number,
            match_score=o.match_score,
            status=o.status.value,
            sent_at=o.sent_at,
            responded_at=o.responded_at,
        )
        for o, j, s in res.all()
    ]


@router.post("/worker/offers/{offer_id}/accept")
async def worker_accept_offer(
    offer_id: UUID,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db),
):
    try:
        offer, assignment, message = await matching_service.accept_offer(db, offer_id, worker.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "status": offer.status.value,
        "message": message,
        "assignment_id": str(assignment.id) if assignment else None,
    }


@router.post("/worker/offers/{offer_id}/decline")
async def worker_decline_offer(
    offer_id: UUID,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db),
):
    try:
        offer = await matching_service.decline_offer(db, offer_id, worker.id, reason="Recusado pelo App")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": offer.status.value}


@router.get("/{job_id}/candidates")
async def preview_matching_candidates(
    job_id: UUID,
    ignore_distance: bool = Query(default=False),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobOrder).where(JobOrder.id == job_id, JobOrder.tenant_id == tenant_id))
    job = res.scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    candidates = await matching_service.find_eligible_workers(db, job, ignore_distance=ignore_distance)
    return [
        {
            "worker_id": str(c.worker.id),
            "full_name": c.worker.full_name,
            "phone": c.worker.phone,
            "specialties": c.worker.specialties,
            "rating_avg": c.worker.rating_avg,
            "punctuality_score": c.worker.punctuality_score,
            "distance_km": c.distance_km,
            "match_score": c.score,
            "is_internal_team": c.is_internal_team,
            "expected_daily_rate": c.worker.expected_daily_rate,
        }
        for c in candidates
    ]


@router.get("/{job_id}/diagnostics")
async def get_matching_diagnostics(
    job_id: UUID,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobOrder).where(JobOrder.id == job_id, JobOrder.tenant_id == tenant_id))
    job = res.scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    return await matching_service.diagnose_matching(db, job)


@router.post("/{job_id}/dispatch", response_model=list[JobOfferResponse])
async def dispatch_job_wave(
    job_id: UUID,
    wave_size: Optional[int] = Query(default=None, ge=1, le=50),
    ignore_distance: bool = Query(default=False),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobOrder).where(JobOrder.id == job_id, JobOrder.tenant_id == tenant_id))
    job = res.scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")

    offers = await matching_service.dispatch_wave(
        db,
        job,
        wave_size=wave_size,
        ignore_distance=ignore_distance,
    )
    return [
        JobOfferResponse(
            id=o.id,
            job_order_id=o.job_order_id,
            worker_id=o.worker_id,
            worker_name=o.worker.full_name if o.worker else None,
            worker_phone=o.worker.phone if o.worker else None,
            job_title=job.title,
            work_site_name=job.work_site.name if job.work_site else None,
            pay_rate=job.pay_rate,
            start_date=job.start_date,
            wave_number=o.wave_number,
            match_score=o.match_score,
            status=o.status.value,
            sent_at=o.sent_at,
            responded_at=o.responded_at,
        )
        for o in offers
    ]


@router.get("/{job_id}/offers", response_model=list[JobOfferResponse])
async def list_job_offers(
    job_id: UUID,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JobOffer)
        .where(JobOffer.job_order_id == job_id, JobOffer.tenant_id == tenant_id)
        .order_by(JobOffer.sent_at.desc())
    )
    offers = res.scalars().all()
    return [
        JobOfferResponse(
            id=o.id,
            job_order_id=o.job_order_id,
            worker_id=o.worker_id,
            worker_name=o.worker.full_name if o.worker else None,
            worker_phone=o.worker.phone if o.worker else None,
            wave_number=o.wave_number,
            match_score=o.match_score,
            status=o.status.value,
            sent_at=o.sent_at,
            responded_at=o.responded_at,
        )
        for o in offers
    ]


@router.patch("/{job_id}/cancel", response_model=JobOrderResponse)
async def cancel_job_order(
    job_id: UUID,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobOrder).where(JobOrder.id == job_id, JobOrder.tenant_id == tenant_id))
    job = res.scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=404, detail="Serviço não encontrado")
    job.status = JobOrderStatus.CANCELLED
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job)
