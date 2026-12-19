"""Tenant Management Endpoints (SuperAdmin & Current Tenant Settings)."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_required_tenant_id, require_role
from app.auth.security import hash_password, normalize_phone
from app.database import get_db
from app.models.tenant import DEFAULT_TENANT_SETTINGS, Tenant
from app.models.user import User, UserRole
from app.schemas.auth import UserResponse
from app.schemas.tenant import (
    TenantCreate,
    TenantResponse,
    TenantUpdate,
    TenantUserCreate,
    TenantUserUpdate,
)

router = APIRouter()


@router.get("/current", response_model=TenantResponse)
async def get_current_tenant(
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = res.scalar_one_or_none()
    if tenant is None:
        raise HTTPException(status_code=404, detail="Empresa não encontrada")
    return tenant


@router.patch("/current", response_model=TenantResponse)
async def update_current_tenant(
    payload: TenantUpdate,
    current_user: User = Depends(require_role(UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERADMIN)),
    tenant_id: UUID = Depends(get_required_tenant_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = res.scalar_one_or_none()
    if tenant is None:
        raise HTTPException(status_code=404, detail="Empresa não encontrada")

    if payload.name is not None:
        tenant.name = payload.name
    if payload.document is not None:
        tenant.document = payload.document
    if payload.settings is not None:
        merged = dict(tenant.settings or DEFAULT_TENANT_SETTINGS)
        merged.update(payload.settings)
        tenant.settings = merged

    await db.commit()
    await db.refresh(tenant)
    return tenant


@router.get("/current/users", response_model=list[UserResponse])
async def list_current_tenant_users(
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(User)
        .where(User.tenant_id == tenant_id, User.role != UserRole.WORKER)
        .order_by(User.created_at.desc())
    )
    return [UserResponse.model_validate(u) for u in res.scalars().all()]


@router.post("/current/users", response_model=UserResponse, status_code=201)
async def create_current_tenant_user(
    payload: TenantUserCreate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    email = payload.email.lower().strip()
    existing = await db.execute(select(User.id).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Este e-mail já está cadastrado")

    allowed_roles = {UserRole.SUPERVISOR.value, UserRole.EMPLOYER.value, UserRole.TENANT_ADMIN.value}
    role_val = payload.role.strip().upper()
    if role_val not in allowed_roles:
        raise HTTPException(status_code=400, detail="Perfil inválido. Use SUPERVISOR, EMPLOYER ou TENANT_ADMIN")

    user = User(
        tenant_id=tenant_id,
        full_name=payload.full_name.strip(),
        email=email,
        phone=normalize_phone(payload.phone or "") or None,
        password_hash=hash_password(payload.password),
        role=UserRole(role_val),
        is_active=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return UserResponse.model_validate(user)


@router.patch("/current/users/{user_id}", response_model=UserResponse)
async def update_current_tenant_user(
    user_id: UUID,
    payload: TenantUserUpdate,
    tenant_id: UUID = Depends(get_required_tenant_id),
    _: User = Depends(require_role(UserRole.TENANT_ADMIN, UserRole.EMPLOYER, UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).where(User.id == user_id, User.tenant_id == tenant_id))
    user = res.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.role is not None:
        role_val = payload.role.strip().upper()
        if role_val not in {UserRole.SUPERVISOR.value, UserRole.EMPLOYER.value, UserRole.TENANT_ADMIN.value}:
            raise HTTPException(status_code=400, detail="Perfil inválido")
        user.role = UserRole(role_val)
    await db.commit()
    await db.refresh(user)
    return UserResponse.model_validate(user)


@router.get("", response_model=list[TenantResponse])
async def list_tenants(
    _: User = Depends(require_role(UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Tenant).order_by(Tenant.created_at.desc()))
    return res.scalars().all()


@router.post("", response_model=TenantResponse, status_code=201)
async def create_tenant(
    payload: TenantCreate,
    _: User = Depends(require_role(UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    exists = await db.execute(select(Tenant.id).where(Tenant.slug == payload.slug))
    if exists.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Slug já utilizado")

    tenant = Tenant(
        name=payload.name,
        slug=payload.slug,
        document=payload.document,
        plan=payload.plan,
        settings={**DEFAULT_TENANT_SETTINGS, **(payload.settings or {})},
    )
    db.add(tenant)
    await db.commit()
    await db.refresh(tenant)
    return tenant


@router.patch("/{tenant_id}", response_model=TenantResponse)
async def admin_update_tenant(
    tenant_id: UUID,
    payload: TenantUpdate,
    _: User = Depends(require_role(UserRole.SUPERADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = res.scalar_one_or_none()
    if tenant is None:
        raise HTTPException(status_code=404, detail="Tenant não encontrado")
    if payload.name is not None:
        tenant.name = payload.name
    if payload.plan is not None:
        tenant.plan = payload.plan
    if payload.is_active is not None:
        tenant.is_active = payload.is_active
    if payload.settings is not None:
        merged = dict(tenant.settings or DEFAULT_TENANT_SETTINGS)
        merged.update(payload.settings)
        tenant.settings = merged
    await db.commit()
    await db.refresh(tenant)
    return tenant
