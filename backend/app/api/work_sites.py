"""WorkSites (Obras) CRUD Endpoints."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_required_tenant_id, require_role
from app.database import get_db
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.schemas.work_site import WorkSiteCreate, WorkSiteResponse, WorkSiteUpdate

router = APIRouter()


@router.get("", response_model=list[WorkSiteResponse])
async def list_work_sites(
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(WorkSite)
        .where(WorkSite.tenant_id == tenant_id)
        .order_by(WorkSite.created_at.desc())
    )
    return res.scalars().all()


@router.post("", response_model=WorkSiteResponse, status_code=201)
async def create_work_site(
    payload: WorkSiteCreate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    site = WorkSite(
        tenant_id=tenant_id,
        supervisor_user_id=payload.supervisor_user_id,
        name=payload.name,
        address=payload.address,
        neighborhood=payload.neighborhood,
        city=payload.city,
        reference_point=payload.reference_point,
        latitude=payload.latitude,
        longitude=payload.longitude,
        geofence_radius_meters=payload.geofence_radius_meters,
        require_selfie=payload.require_selfie,
    )
    db.add(site)
    await db.commit()
    await db.refresh(site)
    return site


@router.patch("/{site_id}", response_model=WorkSiteResponse)
async def update_work_site(
    site_id: UUID,
    payload: WorkSiteUpdate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERVISOR)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(WorkSite).where(WorkSite.id == site_id, WorkSite.tenant_id == tenant_id))
    site = res.scalar_one_or_none()
    if site is None:
        raise HTTPException(status_code=404, detail="Obra não encontrada")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(site, field, value)

    await db.commit()
    await db.refresh(site)
    return site


@router.delete("/{site_id}", status_code=204)
async def delete_work_site(
    site_id: UUID,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.SUPERADMIN, UserRole.TENANT_ADMIN, UserRole.EMPLOYER)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(WorkSite).where(WorkSite.id == site_id, WorkSite.tenant_id == tenant_id))
    site = res.scalar_one_or_none()
    if site is None:
        raise HTTPException(status_code=404, detail="Obra não encontrada")
    site.is_active = False
    await db.commit()
