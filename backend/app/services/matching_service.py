"""Matching Engine: worker filtering with strict privacy isolation, wave dispatch, atomic lock."""
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional
from uuid import UUID

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_offer import JobOffer, OfferStatus
from app.models.job_order import JobOrder, JobOrderStatus
from app.models.tenant import Tenant
from app.models.worker import TenantWorker, TenantWorkerStatus, Worker
from app.models.work_site import WorkSite
from app.redis_client import redis_client
from app.services.geofence_service import haversine_distance_meters
from app.whatsapp.dispatcher import send_whatsapp_location, send_whatsapp_text


@dataclass
class MatchCandidate:
    worker: Worker
    distance_km: Optional[float]
    score: float
    is_internal_team: bool


async def find_eligible_workers(
    db: AsyncSession,
    job_order: JobOrder,
    exclude_already_offered: bool = True,
    ignore_distance: bool = False,
) -> list[MatchCandidate]:
    site_res = await db.execute(select(WorkSite).where(WorkSite.id == job_order.work_site_id))
    site = site_res.scalar_one()
    tenant_res = await db.execute(select(Tenant).where(Tenant.id == job_order.tenant_id))
    tenant = tenant_res.scalar_one()

    tenant_allows_marketplace = bool(tenant.get_setting("use_shared_marketplace", True))
    allow_marketplace = bool(job_order.include_marketplace and tenant_allows_marketplace)

    # Fetch all active & available workers
    workers_res = await db.execute(
        select(Worker).where(Worker.is_active == True, Worker.is_available == True)
    )
    all_workers = workers_res.scalars().all()

    # Fetch tenant_worker links for this tenant
    links_res = await db.execute(
        select(TenantWorker).where(TenantWorker.tenant_id == job_order.tenant_id)
    )
    links_by_worker = {lw.worker_id: lw for lw in links_res.scalars().all()}

    # Workers already offered for this job_order
    offered_ids: set[UUID] = set()
    if exclude_already_offered:
        offers_res = await db.execute(
            select(JobOffer.worker_id).where(JobOffer.job_order_id == job_order.id)
        )
        offered_ids = set(offers_res.scalars().all())

    # Workers with overlapping active assignments in date range
    busy_res = await db.execute(
        select(JobAssignment.worker_id)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .where(
            and_(
                JobAssignment.status.in_([AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]),
                JobOrder.start_date <= job_order.end_date,
                JobOrder.end_date >= job_order.start_date,
            )
        )
    )
    busy_worker_ids = set(busy_res.scalars().all())

    target_spec = job_order.specialty.strip().upper()
    candidates: list[MatchCandidate] = []

    for w in all_workers:
        if w.id in offered_ids or w.id in busy_worker_ids:
            continue

        link = links_by_worker.get(w.id)
        if link and link.status == TenantWorkerStatus.BLOCKED:
            continue

        is_internal = link is not None and link.status == TenantWorkerStatus.APPROVED

        # Strict privacy enforcement:
        # Private workers (is_marketplace_visible=False) are NEVER visible outside tenants with APPROVED link.
        if not is_internal:
            if not allow_marketplace or not w.is_marketplace_visible:
                continue

        specs = [str(s).strip().upper() for s in (w.specialties or [])]
        if target_spec not in specs and "GERAL" not in specs:
            continue

        # Distance calculation & filter:
        # Internal team (APPROVED link) is NEVER hard-excluded by distance so the
        # company can dispatch its own workers to sites in other cities/states.
        # External marketplace workers respect max_distance_km unless ignored or 0 (unlimited).
        distance_km: Optional[float] = None
        if w.latitude is not None and w.longitude is not None:
            dist_m = haversine_distance_meters(w.latitude, w.longitude, site.latitude, site.longitude)
            distance_km = round(dist_m / 1000.0, 2)
            if (
                not is_internal
                and not ignore_distance
                and job_order.max_distance_km is not None
                and float(job_order.max_distance_km) > 0
            ):
                job_max_km = float(job_order.max_distance_km)
                if w.max_distance_km is not None and float(w.max_distance_km) > 0:
                    effective_max_km = min(job_max_km, float(w.max_distance_km))
                else:
                    effective_max_km = job_max_km
                if distance_km > effective_max_km:
                    continue

        # Performance & behavior match score — always prioritizes top-rated, punctual workers
        rating_avg = float(w.rating_avg or 5.0)
        rating_count = int(w.rating_count or 0)
        score = 20.0
        if is_internal:
            score += 15.0
        score += rating_avg * 8.0  # up to 40 pts (quality & behavior history)
        score += (float(w.punctuality_score or 100.0) / 100.0) * 25.0  # up to 25 pts
        score += min(5.0, float(rating_count) * 1.0)  # track-record bonus
        if rating_count >= 1 and rating_avg < 3.0:
            score -= 20.0  # penalize low-rated workers so better ones are always selected first
        if distance_km is not None:
            score += max(0.0, 15.0 - distance_km * 0.5)

        candidates.append(
            MatchCandidate(
                worker=w,
                distance_km=distance_km,
                score=round(score, 2),
                is_internal_team=is_internal,
            )
        )

    candidates.sort(key=lambda c: c.score, reverse=True)
    return candidates


async def diagnose_matching(
    db: AsyncSession,
    job_order: JobOrder,
) -> dict:
    """Inspect active workers visible to this tenant and explain non-matches."""
    site_res = await db.execute(select(WorkSite).where(WorkSite.id == job_order.work_site_id))
    site = site_res.scalar_one()
    tenant_res = await db.execute(select(Tenant).where(Tenant.id == job_order.tenant_id))
    tenant = tenant_res.scalar_one()

    tenant_allows_marketplace = bool(tenant.get_setting("use_shared_marketplace", True))
    allow_marketplace = bool(job_order.include_marketplace and tenant_allows_marketplace)

    workers_res = await db.execute(select(Worker).where(Worker.is_active == True))
    all_workers = workers_res.scalars().all()

    links_res = await db.execute(
        select(TenantWorker).where(TenantWorker.tenant_id == job_order.tenant_id)
    )
    links_by_worker = {lw.worker_id: lw for lw in links_res.scalars().all()}

    offers_res = await db.execute(
        select(JobOffer.worker_id).where(JobOffer.job_order_id == job_order.id)
    )
    offered_ids = set(offers_res.scalars().all())

    busy_res = await db.execute(
        select(JobAssignment.worker_id)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .where(
            and_(
                JobAssignment.status.in_([AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]),
                JobOrder.start_date <= job_order.end_date,
                JobOrder.end_date >= job_order.start_date,
            )
        )
    )
    busy_worker_ids = set(busy_res.scalars().all())

    target_spec = job_order.specialty.strip().upper()
    job_max_km = float(job_order.max_distance_km) if job_order.max_distance_km is not None else 0.0

    eligible = 0
    already_offered = 0
    busy_dates = 0
    wrong_specialty = 0
    too_far = 0
    unavailable = 0

    for w in all_workers:
        link = links_by_worker.get(w.id)
        if link and link.status == TenantWorkerStatus.BLOCKED:
            continue

        is_internal = link is not None and link.status == TenantWorkerStatus.APPROVED
        if not is_internal:
            if not allow_marketplace or not w.is_marketplace_visible:
                continue

        specs = [str(s).strip().upper() for s in (w.specialties or [])]
        if target_spec not in specs and "GERAL" not in specs:
            wrong_specialty += 1
            continue

        if not w.is_available:
            unavailable += 1
            continue

        if w.id in offered_ids:
            already_offered += 1
            continue

        if w.id in busy_worker_ids:
            busy_dates += 1
            continue

        if (
            not is_internal
            and job_max_km > 0
            and w.latitude is not None
            and w.longitude is not None
        ):
            dist_m = haversine_distance_meters(w.latitude, w.longitude, site.latitude, site.longitude)
            distance_km = round(dist_m / 1000.0, 2)
            if w.max_distance_km is not None and float(w.max_distance_km) > 0:
                effective_max_km = min(job_max_km, float(w.max_distance_km))
            else:
                effective_max_km = job_max_km
            if distance_km > effective_max_km:
                too_far += 1
                continue

        eligible += 1

    return {
        "eligible": eligible,
        "already_offered": already_offered,
        "busy_dates": busy_dates,
        "wrong_specialty": wrong_specialty,
        "too_far": too_far,
        "unavailable": unavailable,
        "site_city": site.city,
        "max_distance_km": job_max_km,
    }


def _format_offer_whatsapp_message(
    job_order: JobOrder,
    site: WorkSite,
    tenant_name: str,
    offer: JobOffer,
) -> str:
    benefits = []
    if job_order.provides_lunch:
        benefits.append("Almoço")
    if job_order.provides_transport:
        benefits.append("Vale-Transporte")
    benefits_str = ", ".join(benefits) if benefits else "Não informado"
    pay_label = {"DAILY": "diária", "HOURLY": "hora", "FIXED": "fechado"}.get(job_order.pay_model.value, "diária")
    period = (
        f"{job_order.start_date.strftime('%d/%m/%Y')}"
        if job_order.start_date == job_order.end_date
        else f"{job_order.start_date.strftime('%d/%m/%Y')} a {job_order.end_date.strftime('%d/%m/%Y')}"
    )
    return (
        f"🔨 *NOVA VAGA DE SERVIÇO — {tenant_name}*\n\n"
        f"👷 *Função:* {job_order.specialty}\n"
        f"🧱 *Serviço:* {job_order.title}\n"
        f"📝 *Descrição:* {job_order.description}\n"
        f"📍 *Obra:* {site.name} ({site.neighborhood or site.city})\n"
        f"📅 *Data:* {period}\n"
        f"⏰ *Horário:* {job_order.start_time.strftime('%H:%M')} às {job_order.end_time.strftime('%H:%M')}\n"
        f"💰 *Valor:* R$ {job_order.pay_rate:.2f} / {pay_label}\n"
        f"🍽️ *Benefícios:* {benefits_str}\n\n"
        f"Responda para esta vaga:\n"
        f"*1* - Aceitar serviço\n"
        f"*2* - Recusar\n"
        f"*3* - Ver detalhes do endereço"
    )


async def dispatch_wave(
    db: AsyncSession,
    job_order: JobOrder,
    wave_size: Optional[int] = None,
    ignore_distance: bool = False,
) -> list[JobOffer]:
    if job_order.status in (JobOrderStatus.FILLED, JobOrderStatus.CANCELLED, JobOrderStatus.COMPLETED):
        return []

    tenant_res = await db.execute(select(Tenant).where(Tenant.id == job_order.tenant_id))
    tenant = tenant_res.scalar_one()
    site_res = await db.execute(select(WorkSite).where(WorkSite.id == job_order.work_site_id))
    site = site_res.scalar_one()

    size = wave_size or int(tenant.get_setting("wave_size", settings.DEFAULT_WAVE_SIZE))
    ttl_min = int(tenant.get_setting("offer_ttl_minutes", settings.OFFER_TTL_MINUTES))

    candidates = await find_eligible_workers(
        db,
        job_order,
        exclude_already_offered=True,
        ignore_distance=ignore_distance,
    )
    selected = candidates[:size]
    if not selected:
        return []

    next_wave = (job_order.current_wave or 0) + 1
    job_order.current_wave = next_wave
    if job_order.status == JobOrderStatus.OPEN:
        job_order.status = JobOrderStatus.DISPATCHING

    created_offers: list[JobOffer] = []
    now = utcnow()
    for cand in selected:
        offer = JobOffer(
            tenant_id=job_order.tenant_id,
            job_order_id=job_order.id,
            worker_id=cand.worker.id,
            wave_number=next_wave,
            match_score=cand.score,
            status=OfferStatus.SENT,
            sent_at=now,
            expires_at=now + timedelta(minutes=ttl_min),
        )
        db.add(offer)
        await db.flush()
        created_offers.append(offer)

        msg_text = _format_offer_whatsapp_message(job_order, site, tenant.name, offer)
        await send_whatsapp_text(
            db,
            phone=cand.worker.phone,
            text=msg_text,
            tenant_id=job_order.tenant_id,
            worker_id=cand.worker.id,
            sender_role="SYSTEM",
            metadata_json={"offer_id": str(offer.id), "job_order_id": str(job_order.id)},
        )

    await db.commit()
    for o in created_offers:
        await db.refresh(o)
    return created_offers


async def accept_offer(
    db: AsyncSession,
    offer_id: UUID,
    worker_id: UUID,
) -> tuple[JobOffer, Optional[JobAssignment], str]:
    offer_res = await db.execute(select(JobOffer).where(JobOffer.id == offer_id, JobOffer.worker_id == worker_id))
    offer = offer_res.scalar_one_or_none()
    if offer is None:
        raise ValueError("Oferta não encontrada")

    if offer.status == OfferStatus.ACCEPTED:
        existing_res = await db.execute(select(JobAssignment).where(JobAssignment.offer_id == offer.id))
        return offer, existing_res.scalar_one_or_none(), "Vaga já confirmada anteriormente."

    if offer.status in (OfferStatus.DECLINED, OfferStatus.EXPIRED):
        raise ValueError("Esta oferta não está mais disponível")

    lock_key = f"lock:job_order:{offer.job_order_id}"
    lock_token = await redis_client.acquire_lock(lock_key, ttl_seconds=10)
    try:
        job_res = await db.execute(
            select(JobOrder).where(JobOrder.id == offer.job_order_id).with_for_update()
        )
        job_order = job_res.scalar_one()

        if job_order.status in (JobOrderStatus.CANCELLED, JobOrderStatus.COMPLETED):
            offer.status = OfferStatus.EXPIRED
            offer.responded_at = utcnow()
            await db.commit()
            return offer, None, "Esta vaga foi encerrada pelo empregador."

        if job_order.vacancies_filled >= job_order.vacancies_total:
            offer.status = OfferStatus.WAITLIST
            offer.responded_at = utcnow()
            await db.commit()
            worker_res = await db.execute(select(Worker).where(Worker.id == worker_id))
            worker = worker_res.scalar_one()
            await send_whatsapp_text(
                db,
                phone=worker.phone,
                text=(
                    f"⏳ As vagas para *{job_order.title}* acabaram de ser preenchidas.\n"
                    "Você entrou na *lista de espera*! Se alguém desistir, avisaremos na hora."
                ),
                tenant_id=job_order.tenant_id,
                worker_id=worker.id,
            )
            await db.commit()
            return offer, None, "Vagas preenchidas. Você foi colocado na lista de espera."

        # Check worker custom daily rate for this tenant if linked
        link_res = await db.execute(
            select(TenantWorker).where(
                TenantWorker.tenant_id == job_order.tenant_id,
                TenantWorker.worker_id == worker_id,
            )
        )
        link = link_res.scalar_one_or_none()
        agreed_rate = float(link.custom_daily_rate) if (link and link.custom_daily_rate) else float(job_order.pay_rate)

        assignment = JobAssignment(
            tenant_id=job_order.tenant_id,
            job_order_id=job_order.id,
            work_site_id=job_order.work_site_id,
            worker_id=worker_id,
            offer_id=offer.id,
            agreed_rate=agreed_rate,
            pay_model=job_order.pay_model,
            status=AssignmentStatus.CONFIRMED,
        )
        db.add(assignment)

        offer.status = OfferStatus.ACCEPTED
        offer.responded_at = utcnow()
        job_order.vacancies_filled = (job_order.vacancies_filled or 0) + 1
        if job_order.vacancies_filled >= job_order.vacancies_total:
            job_order.status = JobOrderStatus.FILLED

        await db.flush()

        site_res = await db.execute(select(WorkSite).where(WorkSite.id == job_order.work_site_id))
        site = site_res.scalar_one()
        worker_res = await db.execute(select(Worker).where(Worker.id == worker_id))
        worker = worker_res.scalar_one()

        await send_whatsapp_text(
            db,
            phone=worker.phone,
            text=(
                f"✅ *SERVIÇO CONFIRMADO!*\n\n"
                f"Você foi escalado para *{job_order.title}*.\n"
                f"📍 *Local:* {site.name} — {site.address}, {site.city}\n"
                f"📅 *Data:* {job_order.start_date.strftime('%d/%m/%Y')} às {job_order.start_time.strftime('%H:%M')}\n\n"
                f"💬 Qualquer recado que você enviar aqui será repassado diretamente ao responsável pela obra.\n"
                f"⏱️ No dia da obra, digite *PONTO* ou use o App para registrar sua entrada."
            ),
            tenant_id=job_order.tenant_id,
            worker_id=worker.id,
            assignment_id=assignment.id,
        )
        await send_whatsapp_location(
            db,
            phone=worker.phone,
            latitude=site.latitude,
            longitude=site.longitude,
            name=site.name,
            address=f"{site.address}, {site.city}",
            tenant_id=job_order.tenant_id,
            worker_id=worker.id,
            assignment_id=assignment.id,
        )

        await db.commit()
        await db.refresh(offer)
        await db.refresh(assignment)
        return offer, assignment, "Serviço confirmado com sucesso!"
    finally:
        await redis_client.release_lock(lock_key, lock_token)


async def decline_offer(
    db: AsyncSession,
    offer_id: UUID,
    worker_id: UUID,
    reason: Optional[str] = None,
) -> JobOffer:
    offer_res = await db.execute(select(JobOffer).where(JobOffer.id == offer_id, JobOffer.worker_id == worker_id))
    offer = offer_res.scalar_one_or_none()
    if offer is None:
        raise ValueError("Oferta não encontrada")

    offer.status = OfferStatus.DECLINED
    offer.responded_at = utcnow()
    offer.decline_reason = reason
    await db.commit()

    # Auto-dispatch next wave if vacancies still open and no pending SENT offers remain
    job_res = await db.execute(select(JobOrder).where(JobOrder.id == offer.job_order_id))
    job_order = job_res.scalar_one()
    if job_order.vacancies_filled < job_order.vacancies_total and job_order.status == JobOrderStatus.DISPATCHING:
        pending_res = await db.execute(
            select(JobOffer.id).where(
                JobOffer.job_order_id == job_order.id,
                JobOffer.status == OfferStatus.SENT,
            )
        )
        if pending_res.first() is None:
            await dispatch_wave(db, job_order)

    await db.refresh(offer)
    return offer


async def cancel_assignment(
    db: AsyncSession,
    assignment_id: UUID,
    reason: Optional[str] = None,
) -> tuple[JobAssignment, Optional[JobAssignment]]:
    res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
    assignment = res.scalar_one_or_none()
    if assignment is None:
        raise ValueError("Alocação não encontrada")

    if assignment.status == AssignmentStatus.CANCELLED:
        return assignment, None

    assignment.status = AssignmentStatus.CANCELLED
    if reason:
        assignment.notes = f"Cancelado: {reason}"

    job_res = await db.execute(select(JobOrder).where(JobOrder.id == assignment.job_order_id))
    job_order = job_res.scalar_one()
    job_order.vacancies_filled = max(0, (job_order.vacancies_filled or 1) - 1)
    if job_order.status == JobOrderStatus.FILLED:
        job_order.status = JobOrderStatus.DISPATCHING

    await db.commit()

    # Promote earliest waitlist offer if one exists
    wait_res = await db.execute(
        select(JobOffer)
        .where(
            JobOffer.job_order_id == job_order.id,
            JobOffer.status == OfferStatus.WAITLIST,
        )
        .order_by(JobOffer.responded_at.asc())
        .limit(1)
    )
    wait_offer = wait_res.scalar_one_or_none()
    promoted: Optional[JobAssignment] = None
    if wait_offer is not None:
        _, promoted, _ = await accept_offer(db, wait_offer.id, wait_offer.worker_id)
    elif job_order.status == JobOrderStatus.DISPATCHING:
        await dispatch_wave(db, job_order)

    await db.refresh(assignment)
    return assignment, promoted
