"""Post-service Uber-style Reviews Endpoints (mandatory explanation for low ratings)."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_required_tenant_id, require_role
from app.database import get_db
from app.models.job_assignment import JobAssignment
from app.models.job_order import JobOrder
from app.models.review import Review
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.worker import Worker
from app.schemas.finance import ReviewCreateRequest, ReviewResponse

router = APIRouter()


def _serialize_review(
    r: Review,
    worker_name: Optional[str] = None,
    job_title: Optional[str] = None,
    work_site_name: Optional[str] = None,
) -> ReviewResponse:
    return ReviewResponse(
        id=r.id,
        assignment_id=r.assignment_id,
        worker_id=r.worker_id,
        worker_name=worker_name,
        job_title=job_title,
        work_site_name=work_site_name,
        reviewer_role=r.reviewer_role,
        reviewer_name=r.reviewer_name,
        rating=r.rating,
        behavior_rating=r.behavior_rating if r.behavior_rating is not None else r.rating,
        punctuality_rating=r.punctuality_rating,
        tags=list(r.tags or []),
        comment=r.comment,
        created_at=r.created_at,
    )


@router.get("", response_model=list[ReviewResponse])
async def list_reviews(
    worker_id: Optional[UUID] = Query(default=None),
    assignment_id: Optional[UUID] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Review, Worker.full_name, JobOrder.title, WorkSite.name)
        .join(Worker, Review.worker_id == Worker.id)
        .join(JobAssignment, Review.assignment_id == JobAssignment.id)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .join(WorkSite, JobAssignment.work_site_id == WorkSite.id)
        .where(Review.tenant_id == tenant_id)
        .order_by(Review.created_at.desc())
    )
    if worker_id:
        stmt = stmt.where(Review.worker_id == worker_id)
    if assignment_id:
        stmt = stmt.where(Review.assignment_id == assignment_id)
    res = await db.execute(stmt)
    return [_serialize_review(r, wname, jtitle, sname) for r, wname, jtitle, sname in res.all()]


@router.post("", response_model=ReviewResponse, status_code=201)
async def create_review(
    payload: ReviewCreateRequest,
    tenant_id: UUID = Depends(get_required_tenant_id),
    current_user: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    if (
        payload.rating <= 3
        or payload.punctuality_rating <= 3
        or payload.behavior_rating <= 3
    ) and len((payload.comment or "").strip()) < 5:
        raise HTTPException(
            status_code=422,
            detail="Para notas baixas (1 a 3 estrelas), é obrigatório explicar o motivo (mínimo 5 caracteres).",
        )

    assign_res = await db.execute(
        select(JobAssignment).where(JobAssignment.id == payload.assignment_id, JobAssignment.tenant_id == tenant_id)
    )
    assignment = assign_res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    review = Review(
        tenant_id=tenant_id,
        assignment_id=assignment.id,
        reviewer_role=current_user.role.value,
        reviewer_name=current_user.full_name,
        worker_id=assignment.worker_id,
        rating=payload.rating,
        behavior_rating=payload.behavior_rating,
        punctuality_rating=payload.punctuality_rating,
        tags=[t.strip() for t in (payload.tags or []) if t.strip()],
        comment=(payload.comment or "").strip() or None,
    )
    db.add(review)

    worker_res = await db.execute(select(Worker).where(Worker.id == assignment.worker_id))
    worker = worker_res.scalar_one()
    old_count = worker.rating_count or 0
    new_count = old_count + 1
    composite = (payload.rating + payload.behavior_rating) / 2.0
    worker.rating_avg = round(((worker.rating_avg * old_count) + composite) / new_count, 2)
    worker.rating_count = new_count
    worker.punctuality_score = round(
        ((worker.punctuality_score * old_count) + (payload.punctuality_rating * 20.0)) / new_count,
        1,
    )

    await db.commit()
    await db.refresh(review)

    job_title = (await db.execute(select(JobOrder.title).where(JobOrder.id == assignment.job_order_id))).scalar_one_or_none()
    site_name = (await db.execute(select(WorkSite.name).where(WorkSite.id == assignment.work_site_id))).scalar_one_or_none()
    return _serialize_review(review, worker.full_name, job_title, site_name)
