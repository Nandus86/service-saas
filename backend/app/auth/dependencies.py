"""FastAPI Auth & Multi-Tenant Dependencies."""
from typing import Optional
from uuid import UUID

from fastapi import Depends, HTTPException, Header, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import decode_access_token
from app.database import get_db
from app.models.tenant import Tenant
from app.models.user import User, UserRole
from app.models.worker import Worker

security_scheme = HTTPBearer()


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido ou expirado",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido")

    try:
        uid = UUID(str(user_id))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido")

    result = await db.execute(select(User).where(User.id == uid))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário não encontrado ou inativo",
        )
    return user


def require_role(*allowed_roles: UserRole):
    async def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Perfil necessário: {', '.join(r.value for r in allowed_roles)}",
            )
        return current_user

    return role_checker


async def get_current_tenant_id(
    current_user: User = Depends(get_current_user),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
) -> Optional[UUID]:
    """Return current tenant_id (None for SUPERADMIN unless X-Tenant-ID header is sent)."""
    if current_user.role == UserRole.SUPERADMIN:
        if x_tenant_id:
            try:
                return UUID(x_tenant_id)
            except ValueError:
                raise HTTPException(status_code=400, detail="X-Tenant-ID inválido")
        return None
    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuário não associado a nenhuma empresa/tenant",
        )
    return current_user.tenant_id


async def get_required_tenant_id(
    current_user: User = Depends(get_current_user),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
    db: AsyncSession = Depends(get_db),
) -> UUID:
    """Return a guaranteed tenant_id for write operations."""
    if current_user.role == UserRole.SUPERADMIN and x_tenant_id:
        try:
            return UUID(x_tenant_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="X-Tenant-ID inválido")

    if current_user.tenant_id:
        return current_user.tenant_id

    if current_user.role == UserRole.SUPERADMIN:
        res = await db.execute(
            select(Tenant.id).where(Tenant.is_active == True).order_by(Tenant.created_at).limit(1)
        )
        tid = res.scalar_one_or_none()
        if tid:
            return tid

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Nenhum tenant ativo disponível para esta operação",
    )


async def get_current_worker(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Worker:
    if current_user.role != UserRole.WORKER or not current_user.worker_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso exclusivo para trabalhadores cadastrados",
        )
    res = await db.execute(select(Worker).where(Worker.id == current_user.worker_id))
    worker = res.scalar_one_or_none()
    if worker is None or not worker.is_active:
        raise HTTPException(status_code=404, detail="Perfil de trabalhador não encontrado ou inativo")
    return worker
