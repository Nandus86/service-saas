"""Geofence validation, time entry recording, overtime, and workday summary calculation."""
import math
from datetime import date, datetime
from typing import Optional
from uuid import UUID

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_order import JobOrder, PayModel
from app.models.tenant import Tenant
from app.models.time_entry import TimeEntry, TimeEntrySource, TimeEntryType, ValidationStatus
from app.models.user import User
from app.models.work_site import WorkSite
from app.models.workday_summary import WorkdaySummary


def haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in meters between two WGS84 coordinates."""
    earth_radius_m = 6_371_000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = math.sin(d_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(earth_radius_m * c, 2)


def evaluate_punch_validation(
    site: WorkSite,
    tenant_settings: Optional[dict],
    lat: Optional[float],
    lon: Optional[float],
    photo_url: Optional[str],
    source: TimeEntrySource,
) -> tuple[ValidationStatus, Optional[float], Optional[str]]:
    if source == TimeEntrySource.MANUAL:
        return ValidationStatus.APPROVED, None, "Lançamento manual pelo gestor"

    cfg = tenant_settings or {}
    require_selfie = site.require_selfie if site.require_selfie is not None else bool(cfg.get("require_selfie_on_punch", False))
    radius = site.geofence_radius_meters or int(cfg.get("default_geofence_radius_meters", 150))

    if lat is None or lon is None:
        return ValidationStatus.PENDING_APPROVAL, None, "Localização GPS não informada"

    distance_m = haversine_distance_meters(lat, lon, site.latitude, site.longitude)
    if distance_m > radius:
        return (
            ValidationStatus.PENDING_APPROVAL,
            distance_m,
            f"Fora do raio da obra ({int(distance_m)}m > {radius}m)",
        )

    if require_selfie and not photo_url:
        return (
            ValidationStatus.PENDING_APPROVAL,
            distance_m,
            "Selfie obrigatória não enviada",
        )

    return ValidationStatus.VALIDATED, distance_m, f"Dentro do raio ({int(distance_m)}m)"


async def record_time_entry(
    db: AsyncSession,
    assignment: JobAssignment,
    entry_type: TimeEntryType,
    source: TimeEntrySource,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    photo_url: Optional[str] = None,
    recorded_at: Optional[datetime] = None,
    manual_by_user_id: Optional[UUID] = None,
    recorded_by_staff_user: Optional[User] = None,
    review_notes: Optional[str] = None,
) -> TimeEntry:
    ts = recorded_at or utcnow()
    work_date = ts.date()

    site_res = await db.execute(select(WorkSite).where(WorkSite.id == assignment.work_site_id))
    site = site_res.scalar_one()
    tenant_res = await db.execute(select(Tenant).where(Tenant.id == assignment.tenant_id))
    tenant = tenant_res.scalar_one_or_none()

    if recorded_by_staff_user is not None:
        # Supervisor/Encarregado registering punch via WhatsApp on behalf of worker without a phone
        distance_m = (
            haversine_distance_meters(lat, lon, site.latitude, site.longitude)
            if (lat is not None and lon is not None)
            else None
        )
        radius = site.geofence_radius_meters or int((tenant.settings or {}).get("default_geofence_radius_meters", 150) if tenant else 150)
        status = (
            ValidationStatus.VALIDATED
            if (distance_m is not None and distance_m <= radius)
            else ValidationStatus.APPROVED
        )
        base_reason = f"Ponto via WhatsApp pelo encarregado {recorded_by_staff_user.full_name} (sem celular próprio)"
        reason = f"{base_reason} • {int(distance_m)}m da obra" if distance_m is not None else base_reason
        reviewer_id = recorded_by_staff_user.id
        reviewed_ts = ts
    else:
        status, distance_m, reason = evaluate_punch_validation(
            site=site,
            tenant_settings=tenant.settings if tenant else None,
            lat=lat,
            lon=lon,
            photo_url=photo_url,
            source=source,
        )
        reviewer_id = manual_by_user_id if source == TimeEntrySource.MANUAL else None
        reviewed_ts = ts if source == TimeEntrySource.MANUAL else None

    entry = TimeEntry(
        tenant_id=assignment.tenant_id,
        assignment_id=assignment.id,
        worker_id=assignment.worker_id,
        work_site_id=assignment.work_site_id,
        work_date=work_date,
        entry_type=entry_type,
        recorded_at=ts,
        source=source,
        latitude=lat,
        longitude=lon,
        distance_meters=distance_m,
        photo_url=photo_url,
        validation_status=status,
        validation_reason=reason,
        reviewed_by_user_id=reviewer_id,
        reviewed_at=reviewed_ts,
        review_notes=review_notes,
    )
    db.add(entry)

    if entry_type == TimeEntryType.CHECK_IN and assignment.status == AssignmentStatus.CONFIRMED:
        assignment.status = AssignmentStatus.IN_PROGRESS

    await db.flush()
    await recalculate_workday_summary(db, assignment, work_date)
    await db.commit()
    await db.refresh(entry)
    return entry


async def recalculate_workday_summary(
    db: AsyncSession,
    assignment: JobAssignment,
    work_date: date,
    overtime_multiplier_override: Optional[float] = None,
) -> WorkdaySummary:
    entries_res = await db.execute(
        select(TimeEntry)
        .where(
            and_(
                TimeEntry.assignment_id == assignment.id,
                TimeEntry.work_date == work_date,
                TimeEntry.validation_status != ValidationStatus.REJECTED,
            )
        )
        .order_by(TimeEntry.recorded_at.asc())
    )
    entries = entries_res.scalars().all()

    check_in_at: Optional[datetime] = None
    break_start_at: Optional[datetime] = None
    break_end_at: Optional[datetime] = None
    check_out_at: Optional[datetime] = None

    for e in entries:
        if e.entry_type == TimeEntryType.CHECK_IN and check_in_at is None:
            check_in_at = e.recorded_at
        elif e.entry_type == TimeEntryType.BREAK_START and break_start_at is None:
            break_start_at = e.recorded_at
        elif e.entry_type == TimeEntryType.BREAK_END:
            break_end_at = e.recorded_at
        elif e.entry_type == TimeEntryType.CHECK_OUT:
            check_out_at = e.recorded_at

    job_res = await db.execute(select(JobOrder).where(JobOrder.id == assignment.job_order_id))
    job_order = job_res.scalar_one()
    tenant_res = await db.execute(select(Tenant).where(Tenant.id == assignment.tenant_id))
    tenant = tenant_res.scalar_one_or_none()
    late_tolerance = int(tenant.get_setting("late_tolerance_minutes", 15)) if tenant else 15
    allow_overtime = bool(tenant.get_setting("allow_overtime", True)) if tenant else True
    multiplier = (
        float(overtime_multiplier_override)
        if overtime_multiplier_override is not None
        else float(tenant.get_setting("overtime_multiplier", 1.5)) if tenant else 1.5
    )

    summary_res = await db.execute(
        select(WorkdaySummary).where(
            and_(
                WorkdaySummary.assignment_id == assignment.id,
                WorkdaySummary.work_date == work_date,
            )
        )
    )
    summary = summary_res.scalar_one_or_none()
    if summary is None:
        summary = WorkdaySummary(
            tenant_id=assignment.tenant_id,
            assignment_id=assignment.id,
            worker_id=assignment.worker_id,
            work_site_id=assignment.work_site_id,
            work_date=work_date,
        )
        db.add(summary)

    # Expected shift duration in minutes
    expected_start_dt = datetime.combine(work_date, job_order.start_time)
    expected_end_dt = datetime.combine(work_date, job_order.end_time)
    gross_expected_min = max(60, int((expected_end_dt - expected_start_dt).total_seconds() // 60))
    expected_work_min = max(60, gross_expected_min - (job_order.break_minutes or 0))

    break_minutes = 0
    if break_start_at and break_end_at and break_end_at > break_start_at:
        break_minutes = int((break_end_at - break_start_at).total_seconds() // 60)

    worked_minutes = 0
    if check_in_at and check_out_at and check_out_at > check_in_at:
        total_span = int((check_out_at - check_in_at).total_seconds() // 60)
        worked_minutes = max(0, total_span - break_minutes)

    late_minutes = 0
    if check_in_at:
        diff_late = int((check_in_at - expected_start_dt).total_seconds() // 60)
        if diff_late > late_tolerance:
            late_minutes = diff_late

    manual_ot = int(summary.manual_overtime_minutes or 0)
    auto_ot = max(0, worked_minutes - expected_work_min) if allow_overtime else 0
    overtime_minutes = max(auto_ot, manual_ot)

    # Financial calculation
    rate = float(assignment.agreed_rate or job_order.pay_rate)
    base_amount = 0.0
    overtime_amount = 0.0
    hourly_equiv = rate / (expected_work_min / 60.0)

    if worked_minutes > 0:
        if assignment.pay_model == PayModel.DAILY:
            ratio = worked_minutes / float(expected_work_min)
            if ratio >= 0.75:
                base_amount = rate
            elif ratio >= 0.25:
                base_amount = round(rate * 0.5, 2)
            else:
                base_amount = round(rate * ratio, 2)
        elif assignment.pay_model == PayModel.HOURLY:
            regular_min = min(worked_minutes, expected_work_min)
            base_amount = round((regular_min / 60.0) * rate, 2)
        else:  # FIXED
            base_amount = rate

    if overtime_minutes > 0:
        if assignment.pay_model == PayModel.HOURLY:
            overtime_amount = round((overtime_minutes / 60.0) * rate * multiplier, 2)
        else:  # DAILY or FIXED
            overtime_amount = round((overtime_minutes / 60.0) * hourly_equiv * multiplier, 2)

    summary.check_in_at = check_in_at
    summary.break_start_at = break_start_at
    summary.break_end_at = break_end_at
    summary.check_out_at = check_out_at
    summary.worked_minutes = worked_minutes
    summary.break_minutes = break_minutes
    summary.late_minutes = late_minutes
    summary.overtime_minutes = overtime_minutes
    summary.base_amount = round(base_amount, 2)
    summary.overtime_amount = round(overtime_amount, 2)
    summary.total_amount = round(
        summary.base_amount + summary.overtime_amount + (summary.bonus_amount or 0.0) - (summary.deduction_amount or 0.0),
        2,
    )
    await db.flush()
    return summary


async def record_manual_overtime(
    db: AsyncSession,
    assignment: JobAssignment,
    work_date: date,
    overtime_minutes: int,
    multiplier: Optional[float] = None,
    notes: Optional[str] = None,
) -> WorkdaySummary:
    """Explicitly record overtime minutes for an assignment on a given date and recalculate totals."""
    summary_res = await db.execute(
        select(WorkdaySummary).where(
            and_(
                WorkdaySummary.assignment_id == assignment.id,
                WorkdaySummary.work_date == work_date,
            )
        )
    )
    summary = summary_res.scalar_one_or_none()
    if summary is None:
        summary = WorkdaySummary(
            tenant_id=assignment.tenant_id,
            assignment_id=assignment.id,
            worker_id=assignment.worker_id,
            work_site_id=assignment.work_site_id,
            work_date=work_date,
        )
        db.add(summary)

    summary.manual_overtime_minutes = int(overtime_minutes)
    if notes:
        summary.notes = f"{summary.notes} | {notes}" if summary.notes else notes

    await db.flush()
    await recalculate_workday_summary(
        db,
        assignment,
        work_date,
        overtime_multiplier_override=multiplier,
    )
    await db.commit()
    await db.refresh(summary)
    return summary
