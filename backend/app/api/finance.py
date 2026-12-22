"""Finance Endpoints: workday summaries, adjustments, mark paid, PDF & CSV export."""
from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, get_required_tenant_id, require_role
from app.database import get_db
from app.models.job_assignment import JobAssignment
from app.models.tenant import Tenant
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.workday_summary import PaymentStatus, WorkdaySummary
from app.models.worker import Worker
from app.schemas.finance import (
    MarkPaidRequest,
    WorkdayAdjustmentRequest,
    WorkdaySummaryResponse,
)
from app.services.finance_service import (
    generate_timesheet_csv,
    generate_timesheet_pdf,
    mark_summaries_paid,
)
from app.services.geofence_service import recalculate_workday_summary

router = APIRouter()


def _serialize_summary(s: WorkdaySummary, w: Worker, site: WorkSite) -> WorkdaySummaryResponse:
    return WorkdaySummaryResponse(
        id=s.id,
        tenant_id=s.tenant_id,
        assignment_id=s.assignment_id,
        worker_id=s.worker_id,
        worker_name=w.full_name,
        worker_pix=w.pix_key,
        work_site_id=s.work_site_id,
        work_site_name=site.name,
        work_date=s.work_date,
        check_in_at=s.check_in_at,
        break_start_at=s.break_start_at,
        break_end_at=s.break_end_at,
        check_out_at=s.check_out_at,
        worked_minutes=s.worked_minutes,
        break_minutes=s.break_minutes,
        late_minutes=s.late_minutes,
        overtime_minutes=s.overtime_minutes,
        base_amount=s.base_amount,
        overtime_amount=s.overtime_amount,
        bonus_amount=s.bonus_amount,
        deduction_amount=s.deduction_amount,
        total_amount=s.total_amount,
        payment_status=s.payment_status.value,
        paid_at=s.paid_at,
        notes=s.notes,
    )


async def _query_summaries(
    db: AsyncSession,
    tenant_id: Optional[UUID],
    worker_id: Optional[UUID],
    start_date: Optional[date],
    end_date: Optional[date],
    payment_status: Optional[str],
    work_site_id: Optional[UUID],
):
    stmt = (
        select(WorkdaySummary, Worker, WorkSite)
        .join(Worker, WorkdaySummary.worker_id == Worker.id)
        .join(WorkSite, WorkdaySummary.work_site_id == WorkSite.id)
        .order_by(WorkdaySummary.work_date.desc())
    )
    if worker_id is not None:
        stmt = stmt.where(WorkdaySummary.worker_id == worker_id)
    elif tenant_id is not None:
        stmt = stmt.where(WorkdaySummary.tenant_id == tenant_id)
    if start_date:
        stmt = stmt.where(WorkdaySummary.work_date >= start_date)
    if end_date:
        stmt = stmt.where(WorkdaySummary.work_date <= end_date)
    if payment_status:
        stmt = stmt.where(WorkdaySummary.payment_status == PaymentStatus(payment_status))
    if work_site_id:
        stmt = stmt.where(WorkdaySummary.work_site_id == work_site_id)

    res = await db.execute(stmt)
    return res.all()


@router.get("/summaries", response_model=list[WorkdaySummaryResponse])
async def list_summaries(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    payment_status: Optional[str] = Query(default=None),
    work_site_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    worker_id = current_user.worker_id if current_user.role == UserRole.WORKER else None
    tenant_id = None if current_user.role in (UserRole.SUPERADMIN, UserRole.WORKER) else current_user.tenant_id
    rows = await _query_summaries(db, tenant_id, worker_id, start_date, end_date, payment_status, work_site_id)
    return [_serialize_summary(s, w, site) for s, w, site in rows]


@router.patch("/summaries/{summary_id}", response_model=WorkdaySummaryResponse)
async def adjust_summary(
    summary_id: UUID,
    payload: WorkdayAdjustmentRequest,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(WorkdaySummary).where(WorkdaySummary.id == summary_id, WorkdaySummary.tenant_id == tenant_id)
    )
    summary = res.scalar_one_or_none()
    if summary is None:
        raise HTTPException(status_code=404, detail="Fechamento não encontrado")

    if payload.bonus_amount is not None:
        summary.bonus_amount = payload.bonus_amount
    if payload.deduction_amount is not None:
        summary.deduction_amount = payload.deduction_amount
    if payload.notes is not None:
        summary.notes = payload.notes

    if payload.overtime_minutes is not None:
        summary.manual_overtime_minutes = payload.overtime_minutes
        await db.flush()
        assign = (
            await db.execute(select(JobAssignment).where(JobAssignment.id == summary.assignment_id))
        ).scalar_one()
        await recalculate_workday_summary(
            db,
            assign,
            summary.work_date,
            overtime_multiplier_override=payload.overtime_multiplier,
        )
    else:
        summary.total_amount = round(
            summary.base_amount + summary.overtime_amount + (summary.bonus_amount or 0.0) - (summary.deduction_amount or 0.0),
            2,
        )
    await db.commit()
    await db.refresh(summary)

    w = (await db.execute(select(Worker).where(Worker.id == summary.worker_id))).scalar_one()
    site = (await db.execute(select(WorkSite).where(WorkSite.id == summary.work_site_id))).scalar_one()
    return _serialize_summary(summary, w, site)


@router.post("/mark-paid")
async def mark_paid(
    payload: MarkPaidRequest,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    updated = await mark_summaries_paid(
        db,
        tenant_id=tenant_id,
        summary_ids=payload.summary_ids,
        receipt_url=payload.receipt_url,
        notify_whatsapp=payload.notify_whatsapp,
    )
    return {"updated_count": len(updated)}


@router.get("/export/csv")
async def export_csv(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    rows = await _query_summaries(db, tenant_id, None, start_date, end_date, None, None)
    data = generate_timesheet_csv(rows)
    return Response(
        content=data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=fechamento_ponto.csv"},
    )


@router.get("/export/pdf")
async def export_pdf(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one()
    rows = await _query_summaries(db, tenant_id, None, start_date, end_date, None, None)
    pdf_bytes = generate_timesheet_pdf(tenant.name, rows, start_date=start_date, end_date=end_date)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=espelho_ponto_servicesaas.pdf"},
    )
