"""Scheduled background jobs: D-1 reminders, H-1 reminders, late alerts, wave expiration."""
import logging
from datetime import datetime, timedelta

from sqlalchemy import and_, select

from app.database import AsyncSessionLocal, utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_offer import JobOffer, OfferStatus
from app.models.job_order import JobOrder, JobOrderStatus
from app.models.time_entry import TimeEntry, TimeEntryType
from app.models.work_site import WorkSite
from app.models.worker import Worker
from app.services.matching_service import dispatch_wave
from app.whatsapp.dispatcher import send_whatsapp_text

logger = logging.getLogger(__name__)


async def send_day_before_reminders() -> int:
    """Send D-1 presence confirmation messages around 18:00-20:00."""
    tomorrow = (utcnow() + timedelta(days=1)).date()
    sent_count = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(JobAssignment, Worker, WorkSite, JobOrder)
            .join(Worker, JobAssignment.worker_id == Worker.id)
            .join(WorkSite, JobAssignment.work_site_id == WorkSite.id)
            .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
            .where(
                and_(
                    JobAssignment.status == AssignmentStatus.CONFIRMED,
                    JobAssignment.reminder_d1_sent_at.is_(None),
                    JobOrder.start_date == tomorrow,
                )
            )
        )
        for assign, worker, site, job in res.all():
            await send_whatsapp_text(
                db,
                phone=worker.phone,
                text=(
                    f"📅 *Lembrete de Obra Amanhã ({tomorrow.strftime('%d/%m')})*\n\n"
                    f"Obra: *{site.name}* ({site.address})\n"
                    f"Horário: *{job.start_time.strftime('%H:%M')}*\n\n"
                    "Confirma sua presença?\n"
                    "Responda *CONFIRMAR* ou *IMPREVISTO*."
                ),
                tenant_id=assign.tenant_id,
                worker_id=worker.id,
                assignment_id=assign.id,
            )
            assign.reminder_d1_sent_at = utcnow()
            sent_count += 1
        await db.commit()
    return sent_count


async def send_hour_before_reminders() -> int:
    """Send H-1 reminder on the morning of work."""
    now = utcnow()
    today = now.date()
    sent_count = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(JobAssignment, Worker, WorkSite, JobOrder)
            .join(Worker, JobAssignment.worker_id == Worker.id)
            .join(WorkSite, JobAssignment.work_site_id == WorkSite.id)
            .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
            .where(
                and_(
                    JobAssignment.status == AssignmentStatus.CONFIRMED,
                    JobAssignment.reminder_h1_sent_at.is_(None),
                    JobOrder.start_date <= today,
                    JobOrder.end_date >= today,
                )
            )
        )
        for assign, worker, site, job in res.all():
            start_dt = datetime.combine(today, job.start_time)
            diff_min = (start_dt - now).total_seconds() / 60.0
            if 0 <= diff_min <= 70:
                await send_whatsapp_text(
                    db,
                    phone=worker.phone,
                    text=(
                        f"⏰ *Sua obra começa em breve ({job.start_time.strftime('%H:%M')})!*\n"
                        f"📍 {site.name} — {site.address}\n"
                        "Ao chegar no local, digite *PONTO* ou use o App para bater entrada."
                    ),
                    tenant_id=assign.tenant_id,
                    worker_id=worker.id,
                    assignment_id=assign.id,
                )
                assign.reminder_h1_sent_at = now
                sent_count += 1
        await db.commit()
    return sent_count


async def expire_and_advance_waves() -> int:
    """Expire stale SENT offers and automatically dispatch the next wave."""
    now = utcnow()
    expired_count = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(JobOffer).where(
                and_(
                    JobOffer.status == OfferStatus.SENT,
                    JobOffer.expires_at.is_not(None),
                    JobOffer.expires_at < now,
                )
            )
        )
        affected_jobs = set()
        for offer in res.scalars().all():
            offer.status = OfferStatus.EXPIRED
            affected_jobs.add(offer.job_order_id)
            expired_count += 1
        await db.commit()

        for jid in affected_jobs:
            job_res = await db.execute(select(JobOrder).where(JobOrder.id == jid))
            job = job_res.scalar_one_or_none()
            if job and job.status == JobOrderStatus.DISPATCHING and job.vacancies_filled < job.vacancies_total:
                pending = (
                    await db.execute(
                        select(JobOffer.id).where(JobOffer.job_order_id == jid, JobOffer.status == OfferStatus.SENT)
                    )
                ).first()
                if pending is None:
                    await dispatch_wave(db, job)
    return expired_count


async def check_missed_checkins() -> int:
    """Alert workers who are >20 min past start_time without CHECK_IN today."""
    now = utcnow()
    today = now.date()
    alerted = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(JobAssignment, Worker, JobOrder)
            .join(Worker, JobAssignment.worker_id == Worker.id)
            .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
            .where(
                and_(
                    JobAssignment.status == AssignmentStatus.CONFIRMED,
                    JobOrder.start_date <= today,
                    JobOrder.end_date >= today,
                )
            )
        )
        for assign, worker, job in res.all():
            start_dt = datetime.combine(today, job.start_time)
            if (now - start_dt).total_seconds() < 1200:
                continue
            punch = (
                await db.execute(
                    select(TimeEntry.id).where(
                        TimeEntry.assignment_id == assign.id,
                        TimeEntry.work_date == today,
                        TimeEntry.entry_type == TimeEntryType.CHECK_IN,
                    )
                )
            ).first()
            if punch is None:
                logger.info("Worker %s late for assignment %s", worker.full_name, assign.id)
                alerted += 1
    return alerted
