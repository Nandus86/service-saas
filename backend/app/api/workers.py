"""Workers & TenantWorker Endpoints with strict marketplace privacy isolation."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_worker, get_required_tenant_id, require_role
from app.auth.security import normalize_phone
from app.database import get_db
from app.models.user import User, UserRole
from app.models.worker import TenantWorker, TenantWorkerStatus, Worker
from app.schemas.worker import (
    TenantWorkerStatusUpdate,
    WorkerCreate,
    WorkerResponse,
    WorkerUpdate,
)

router = APIRouter()


def _serialize_worker(w: Worker, link: Optional[TenantWorker] = None) -> WorkerResponse:
    return WorkerResponse(
        id=w.id,
        full_name=w.full_name,
        nickname=w.nickname,
        phone=w.phone,
        specialties=w.specialties or [],
        experience_years=w.experience_years,
        has_own_tools=w.has_own_tools,
        city=w.city,
        neighborhood=w.neighborhood,
        latitude=w.latitude,
        longitude=w.longitude,
        max_distance_km=w.max_distance_km,
        expected_daily_rate=float(link.custom_daily_rate) if (link and link.custom_daily_rate) else w.expected_daily_rate,
        pix_key=w.pix_key,
        photo_url=w.photo_url,
        availability_days=w.availability_days or [],
        is_active=w.is_active,
        is_available=w.is_available,
        is_marketplace_visible=w.is_marketplace_visible,
        origin_tenant_id=w.origin_tenant_id,
        rating_avg=w.rating_avg,
        rating_count=w.rating_count,
        punctuality_score=w.punctuality_score,
        tenant_status=link.status.value if link else None,
        is_exclusive_private=link.is_exclusive_private if link else None,
        created_at=w.created_at,
    )


@router.get("/me", response_model=WorkerResponse)
async def get_my_worker_profile(worker: Worker = Depends(get_current_worker)):
    return _serialize_worker(worker)


@router.patch("/me", response_model=WorkerResponse)
async def update_my_worker_profile(
    payload: WorkerUpdate,
    worker: Worker = Depends(get_current_worker),
    db: AsyncSession = Depends(get_db),
):
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "specialties" and value is not None:
            value = [s.strip().upper() for s in value if s.strip()]
        setattr(worker, field, value)
    await db.commit()
    await db.refresh(worker)
    return _serialize_worker(worker)


@router.get("", response_model=list[WorkerResponse])
async def list_workers(
    scope: str = Query(default="all", pattern="^(team|marketplace|all|blocked)$"),
    specialty: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    links_res = await db.execute(select(TenantWorker).where(TenantWorker.tenant_id == tenant_id))
    links_by_worker = {lw.worker_id: lw for lw in links_res.scalars().all()}

    workers_res = await db.execute(select(Worker).where(Worker.is_active == True).order_by(Worker.created_at.desc()))
    workers = workers_res.scalars().all()

    results: list[WorkerResponse] = []
    spec_filter = specialty.strip().upper() if specialty else None
    search_filter = search.strip().lower() if search else None

    for w in workers:
        link = links_by_worker.get(w.id)
        is_blocked = link is not None and link.status == TenantWorkerStatus.BLOCKED
        is_team = link is not None and not is_blocked

        if scope == "blocked":
            if not is_blocked:
                continue
        elif scope == "team":
            if not is_team:
                continue
        elif scope == "marketplace":
            if is_blocked or not w.is_marketplace_visible or is_team:
                continue
        else:  # scope == "all"
            if is_blocked:
                continue
            # Privacy rule: private workers ONLY appear to tenants with an explicit link
            if not is_team and not w.is_marketplace_visible:
                continue

        if spec_filter:
            specs = [s.upper() for s in (w.specialties or [])]
            if spec_filter not in specs:
                continue

        if search_filter:
            hay = f"{w.full_name} {w.nickname or ''} {w.phone}".lower()
            if search_filter not in hay:
                continue

        results.append(_serialize_worker(w, link))

    return results


@router.post("", response_model=WorkerResponse, status_code=201)
async def create_or_link_worker(
    payload: WorkerCreate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    phone = normalize_phone(payload.phone)
    if len(phone) < 10:
        raise HTTPException(status_code=400, detail="Telefone inválido")

    res = await db.execute(select(Worker).where(Worker.phone == phone))
    worker = res.scalar_one_or_none()
    specs = [s.strip().upper() for s in payload.specialties if s.strip()] or ["SERVENTE"]

    # If private/exclusive requested, enforce is_marketplace_visible = False
    effective_marketplace_visible = False if payload.is_exclusive_private else payload.is_marketplace_visible

    if worker is None:
        worker = Worker(
            full_name=payload.full_name,
            nickname=payload.nickname,
            phone=phone,
            cpf=payload.cpf,
            specialties=specs,
            experience_years=payload.experience_years,
            has_own_tools=payload.has_own_tools,
            city=payload.city,
            neighborhood=payload.neighborhood,
            latitude=payload.latitude,
            longitude=payload.longitude,
            max_distance_km=payload.max_distance_km,
            expected_daily_rate=payload.expected_daily_rate,
            pix_key=payload.pix_key,
            is_marketplace_visible=effective_marketplace_visible,
            origin_tenant_id=tenant_id,
        )
        db.add(worker)
        await db.flush()

        db.add(
            User(
                tenant_id=tenant_id,
                worker_id=worker.id,
                full_name=worker.full_name,
                phone=phone,
                role=UserRole.WORKER,
                is_active=True,
            )
        )
    else:
        # Existing worker: only allow linking if visible in marketplace or already linked to this tenant
        existing_link_res = await db.execute(
            select(TenantWorker).where(TenantWorker.tenant_id == tenant_id, TenantWorker.worker_id == worker.id)
        )
        existing_link = existing_link_res.scalar_one_or_none()
        if existing_link is None and not worker.is_marketplace_visible:
            raise HTTPException(
                status_code=403,
                detail="Este trabalhador possui cadastro privado exclusivo de outra empresa.",
            )

    link_res = await db.execute(
        select(TenantWorker).where(TenantWorker.tenant_id == tenant_id, TenantWorker.worker_id == worker.id)
    )
    link = link_res.scalar_one_or_none()
    if link is None:
        link = TenantWorker(
            tenant_id=tenant_id,
            worker_id=worker.id,
            status=TenantWorkerStatus.APPROVED,
            is_exclusive_private=payload.is_exclusive_private or not effective_marketplace_visible,
            custom_daily_rate=payload.custom_daily_rate,
            internal_notes=payload.internal_notes,
        )
        db.add(link)
    else:
        link.status = TenantWorkerStatus.APPROVED
        if payload.custom_daily_rate is not None:
            link.custom_daily_rate = payload.custom_daily_rate
        if payload.internal_notes is not None:
            link.internal_notes = payload.internal_notes

    await db.commit()
    await db.refresh(worker)
    await db.refresh(link)
    return _serialize_worker(worker, link)


@router.patch("/{worker_id}/tenant-status", response_model=WorkerResponse)
async def update_tenant_worker_status(
    worker_id: UUID,
    payload: TenantWorkerStatusUpdate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    w_res = await db.execute(select(Worker).where(Worker.id == worker_id))
    worker = w_res.scalar_one_or_none()
    if worker is None:
        raise HTTPException(status_code=404, detail="Trabalhador não encontrado")

    link_res = await db.execute(
        select(TenantWorker).where(TenantWorker.tenant_id == tenant_id, TenantWorker.worker_id == worker_id)
    )
    link = link_res.scalar_one_or_none()
    if link is None:
        if not worker.is_marketplace_visible:
            raise HTTPException(status_code=403, detail="Trabalhador privado não acessível")
        link = TenantWorker(tenant_id=tenant_id, worker_id=worker_id)
        db.add(link)

    link.status = TenantWorkerStatus(payload.status)
    if payload.custom_daily_rate is not None:
        link.custom_daily_rate = payload.custom_daily_rate
    if payload.is_exclusive_private is not None:
        link.is_exclusive_private = payload.is_exclusive_private
        if worker.origin_tenant_id == tenant_id:
            worker.is_marketplace_visible = not payload.is_exclusive_private
    if payload.internal_notes is not None:
        link.internal_notes = payload.internal_notes

    await db.commit()
    await db.refresh(worker)
    await db.refresh(link)
    return _serialize_worker(worker, link)


@router.patch("/{worker_id}", response_model=WorkerResponse)
async def update_worker(
    worker_id: UUID,
    payload: WorkerUpdate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    w_res = await db.execute(select(Worker).where(Worker.id == worker_id))
    worker = w_res.scalar_one_or_none()
    if worker is None:
        raise HTTPException(status_code=404, detail="Trabalhador não encontrado")

    link_res = await db.execute(
        select(TenantWorker).where(TenantWorker.tenant_id == tenant_id, TenantWorker.worker_id == worker_id)
    )
    link = link_res.scalar_one_or_none()
    if link is None and worker.origin_tenant_id != tenant_id:
        raise HTTPException(status_code=403, detail="Apenas empresas vinculadas podem editar este trabalhador")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if field == "specialties" and value is not None:
            value = [s.strip().upper() for s in value if s.strip()] or ["SERVENTE"]
        setattr(worker, field, value)

    if "is_marketplace_visible" in updates and link is not None and worker.origin_tenant_id == tenant_id:
        link.is_exclusive_private = not bool(updates["is_marketplace_visible"])

    await db.commit()
    await db.refresh(worker)
    if link is not None:
        await db.refresh(link)
    return _serialize_worker(worker, link)
