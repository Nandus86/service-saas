"""Dashboard KPIs & SuperAdmin Global Overview Endpoints."""
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_required_tenant_id, require_role
from app.database import get_db, utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_order import JobOrder, JobOrderStatus
from app.models.tenant import Tenant
from app.models.time_entry import TimeEntry, ValidationStatus
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.workday_summary import PaymentStatus, WorkdaySummary
from app.models.worker import TenantWorker, TenantWorkerStatus, Worker

router = APIRouter()


@router.get("/summary")
async def tenant_dashboard_summary(
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    today = utcnow().date()

    sites_count = (
        await db.execute(select(func.count(WorkSite.id)).where(WorkSite.tenant_id == tenant_id, WorkSite.is_active == True))
    ).scalar_one()

    team_count = (
        await db.execute(
            select(func.count(TenantWorker.id)).where(
                TenantWorker.tenant_id == tenant_id,
                TenantWorker.status == TenantWorkerStatus.APPROVED,
            )
        )
    ).scalar_one()

    open_jobs_count = (
        await db.execute(
            select(func.count(JobOrder.id)).where(
                JobOrder.tenant_id == tenant_id,
                JobOrder.status.in_([JobOrderStatus.OPEN, JobOrderStatus.DISPATCHING]),
            )
        )
    ).scalar_one()

    active_assignments_count = (
        await db.execute(
            select(func.count(JobAssignment.id)).where(
                JobAssignment.tenant_id == tenant_id,
                JobAssignment.status.in_([AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]),
            )
        )
    ).scalar_one()

    pending_punches_count = (
        await db.execute(
            select(func.count(TimeEntry.id)).where(
                TimeEntry.tenant_id == tenant_id,
                TimeEntry.validation_status == ValidationStatus.PENDING_APPROVAL,
            )
        )
    ).scalar_one()

    punches_today_count = (
        await db.execute(
            select(func.count(TimeEntry.id)).where(
                TimeEntry.tenant_id == tenant_id,
                TimeEntry.work_date == today,
            )
        )
    ).scalar_one()

    open_payroll = (
        await db.execute(
            select(func.coalesce(func.sum(WorkdaySummary.total_amount), 0.0)).where(
                WorkdaySummary.tenant_id == tenant_id,
                WorkdaySummary.payment_status != PaymentStatus.PAID,
            )
        )
    ).scalar_one()

    return {
        "active_sites": sites_count,
        "team_workers": team_count,
        "open_jobs": open_jobs_count,
        "active_assignments": active_assignments_count,
        "pending_punch_approvals": pending_punches_count,
        "punches_today": punches_today_count,
        "open_payroll_amount": round(float(open_payroll or 0.0), 2),
    }


@router.get("/superadmin")
async def superadmin_overview(
    _: User = Depends(require_role(UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    tenants_count = (await db.execute(select(func.count(Tenant.id)))).scalar_one()
    workers_count = (await db.execute(select(func.count(Worker.id)))).scalar_one()
    jobs_count = (await db.execute(select(func.count(JobOrder.id)))).scalar_one()
    punches_count = (await db.execute(select(func.count(TimeEntry.id)))).scalar_one()
    return {
        "tenants_total": tenants_count,
        "workers_total": workers_count,
        "job_orders_total": jobs_count,
        "time_entries_total": punches_count,
    }
