"""JobAssignments (Alocações) & Mediated Chat Endpoints."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, get_required_tenant_id, require_role
from app.database import get_db, utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_order import JobOrder
from app.models.message import Message
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.worker import Worker
from app.schemas.job_order import (
    JobAssignmentResponse,
    MessageResponse,
    SendChatMessageRequest,
)
from app.services import matching_service
from app.whatsapp.dispatcher import send_whatsapp_text

router = APIRouter()


def _serialize_assignment(a: JobAssignment, worker: Worker, site: WorkSite, job: JobOrder) -> JobAssignmentResponse:
    return JobAssignmentResponse(
        id=a.id,
        tenant_id=a.tenant_id,
        job_order_id=a.job_order_id,
        work_site_id=a.work_site_id,
        worker_id=a.worker_id,
        worker_name=worker.full_name,
        worker_phone=worker.phone,
        work_site_name=site.name,
        work_site_address=f"{site.address}, {site.city}",
        work_site_latitude=site.latitude,
        work_site_longitude=site.longitude,
        geofence_radius_meters=site.geofence_radius_meters,
        job_title=job.title,
        specialty=job.specialty,
        start_date=job.start_date,
        end_date=job.end_date,
        start_time=job.start_time,
        end_time=job.end_time,
        agreed_rate=a.agreed_rate,
        pay_model=a.pay_model.value,
        status=a.status.value,
        day_before_confirmed_at=a.day_before_confirmed_at,
        created_at=a.created_at,
    )


@router.get("", response_model=list[JobAssignmentResponse])
async def list_assignments(
    status: Optional[str] = Query(default=None),
    job_order_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(JobAssignment, Worker, WorkSite, JobOrder)
        .join(Worker, JobAssignment.worker_id == Worker.id)
        .join(WorkSite, JobAssignment.work_site_id == WorkSite.id)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .order_by(JobAssignment.created_at.desc())
    )
    if current_user.role == UserRole.WORKER:
        stmt = stmt.where(JobAssignment.worker_id == current_user.worker_id)
    elif current_user.role != UserRole.SUPERADMIN:
        stmt = stmt.where(JobAssignment.tenant_id == current_user.tenant_id)

    if status:
        stmt = stmt.where(JobAssignment.status == AssignmentStatus(status))
    if job_order_id:
        stmt = stmt.where(JobAssignment.job_order_id == job_order_id)

    res = await db.execute(stmt)
    return [_serialize_assignment(a, w, s, j) for a, w, s, j in res.all()]


@router.post("/{assignment_id}/cancel")
async def cancel_assignment_endpoint(
    assignment_id: UUID,
    reason: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    if current_user.role == UserRole.WORKER and assignment.worker_id != current_user.worker_id:
        raise HTTPException(status_code=403, detail="Sem permissão")
    if current_user.role not in (UserRole.SUPERADMIN, UserRole.WORKER) and assignment.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=403, detail="Sem permissão")

    cancelled, promoted = await matching_service.cancel_assignment(db, assignment_id, reason=reason)
    return {
        "status": cancelled.status.value,
        "promoted_assignment_id": str(promoted.id) if promoted else None,
    }


@router.post("/{assignment_id}/complete")
async def complete_assignment(
    assignment_id: UUID,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JobAssignment).where(JobAssignment.id == assignment_id, JobAssignment.tenant_id == tenant_id)
    )
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")
    assignment.status = AssignmentStatus.COMPLETED
    await db.commit()
    return {"status": assignment.status.value}


@router.post("/{assignment_id}/confirm-presence")
async def confirm_assignment_presence(
    assignment_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    if current_user.role == UserRole.WORKER and assignment.worker_id != current_user.worker_id:
        raise HTTPException(status_code=403, detail="Sem permissão")
    if current_user.role not in (UserRole.SUPERADMIN, UserRole.WORKER) and assignment.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=403, detail="Sem permissão")

    assignment.day_before_confirmed_at = utcnow()
    await db.commit()
    return {
        "status": assignment.status.value,
        "day_before_confirmed_at": assignment.day_before_confirmed_at.isoformat(),
    }


@router.get("/{assignment_id}/messages", response_model=list[MessageResponse])
async def get_assignment_messages(
    assignment_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    if current_user.role == UserRole.WORKER and assignment.worker_id != current_user.worker_id:
        raise HTTPException(status_code=403, detail="Sem permissão")
    if current_user.role not in (UserRole.SUPERADMIN, UserRole.WORKER) and assignment.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=403, detail="Sem permissão")

    msgs = await db.execute(
        select(Message).where(Message.assignment_id == assignment_id).order_by(Message.created_at.asc())
    )
    return msgs.scalars().all()


@router.post("/{assignment_id}/messages", response_model=MessageResponse, status_code=201)
async def send_assignment_message(
    assignment_id: UUID,
    payload: SendChatMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise HTTPException(status_code=404, detail="Alocação não encontrada")

    if current_user.role == UserRole.WORKER:
        if assignment.worker_id != current_user.worker_id:
            raise HTTPException(status_code=403, detail="Sem permissão")
        msg = Message(
            tenant_id=assignment.tenant_id,
            assignment_id=assignment.id,
            worker_id=assignment.worker_id,
            sender_role="WORKER",
            sender_user_id=current_user.id,
            channel="APP",
            direction="INBOUND",
            message_type="text",
            content=payload.content,
        )
        db.add(msg)
        await db.commit()
        await db.refresh(msg)
        return msg

    if current_user.role != UserRole.SUPERADMIN and assignment.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=403, detail="Sem permissão")

    w_res = await db.execute(select(Worker).where(Worker.id == assignment.worker_id))
    worker = w_res.scalar_one()

    msg = await send_whatsapp_text(
        db,
        phone=worker.phone,
        text=f"💬 *Mensagem do Gestor ({current_user.full_name}):*\n{payload.content}",
        tenant_id=assignment.tenant_id,
        worker_id=worker.id,
        assignment_id=assignment.id,
        sender_role="EMPLOYER",
        sender_user_id=current_user.id,
    )
    await db.commit()
    await db.refresh(msg)
    return msg
