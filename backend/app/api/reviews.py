"""Post-service Reviews Endpoints."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_required_tenant_id, require_role
from app.database import get_db
from app.models.job_assignment import JobAssignment
from app.models.review import Review
from app.models.user import User, UserRole
from app.models.worker import Worker
from app.schemas.finance import ReviewCreateRequest, ReviewResponse

router = APIRouter()


@router.get("", response_model=list[ReviewResponse])
async def list_reviews(
    worker_id: Optional[UUID] = Query(default=None),
    assignment_id: Optional[UUID] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Review).where(Review.tenant_id == tenant_id).order_by(Review.created_at.desc())
    if worker_id:
        stmt = stmt.where(Review.worker_id == worker_id)
    if assignment_id:
        stmt = stmt.where(Review.assignment_id == assignment_id)
    res = await db.execute(stmt)
    return res.scalars().all()


@router.post("", response_model=ReviewResponse, status_code=201)
async def create_review(
    payload: ReviewCreateRequest,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    assign_res = await db.execute(
        select(JobAssignment).where(JobAssignment.id == payload.assignment_id, JobAssignment.tenant_id == tenant_id)
    )
    assignment = assign_res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    review = Review(
        tenant_id=tenant_id,
        assignment_id=assignment.id,
        reviewer_role="EMPLOYER",
        worker_id=assignment.worker_id,
        rating=payload.rating,
        punctuality_rating=payload.punctuality_rating,
        comment=payload.comment,
    )
    db.add(review)

    worker_res = await db.execute(select(Worker).where(Worker.id == assignment.worker_id))
    worker = worker_res.scalar_one()
    old_count = worker.rating_count or 0
    new_count = old_count + 1
    worker.rating_avg = round(((worker.rating_avg * old_count) + payload.rating) / new_count, 2)
    worker.rating_count = new_count
    worker.punctuality_score = round(
        ((worker.punctuality_score * old_count) + (payload.punctuality_rating * 20.0)) / new_count,
        1,
    )

    await db.commit()
    await db.refresh(review)
    return review
