"""Auth Endpoints: email/password login, tenant signup, WhatsApp OTP for workers."""
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.security import (
    create_access_token,
    generate_otp_code,
    hash_password,
    normalize_phone,
    verify_password,
)
from app.config import settings
from app.database import get_db, utcnow
from app.models.otp_code import OtpCode
from app.models.tenant import DEFAULT_TENANT_SETTINGS, Tenant
from app.models.user import User, UserRole
from app.models.worker import Worker
from app.schemas.auth import (
    LoginRequest,
    OtpRequestSchema,
    OtpVerifySchema,
    TenantSignupRequest,
    TokenResponse,
    UserResponse,
)
from app.services.seed_service import seed_demo_data
from app.whatsapp.dispatcher import send_whatsapp_text

router = APIRouter()


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "empresa"


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(User).where(User.email == payload.email.lower().strip()))
    user = res.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash or ""):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="E-mail ou senha inválidos")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuário desativado")

    token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        tenant_id=str(user.tenant_id) if user.tenant_id else None,
        worker_id=str(user.worker_id) if user.worker_id else None,
    )
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/signup-tenant", response_model=TokenResponse, status_code=201)
async def signup_tenant(payload: TenantSignupRequest, db: AsyncSession = Depends(get_db)):
    email = payload.email.lower().strip()
    existing_user = await db.execute(select(User).where(User.email == email))
    if existing_user.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Este e-mail já está cadastrado")

    base_slug = _slugify(payload.company_name)
    slug = base_slug
    idx = 1
    while (await db.execute(select(Tenant.id).where(Tenant.slug == slug))).scalar_one_or_none() is not None:
        idx += 1
        slug = f"{base_slug}-{idx}"

    tenant = Tenant(
        name=payload.company_name.strip(),
        slug=slug,
        document=payload.document,
        plan="STARTER",
        settings=dict(DEFAULT_TENANT_SETTINGS),
    )
    db.add(tenant)
    await db.flush()

    user = User(
        tenant_id=tenant.id,
        full_name=payload.admin_name.strip(),
        email=email,
        phone=normalize_phone(payload.phone or "") or None,
        password_hash=hash_password(payload.password),
        role=UserRole.TENANT_ADMIN,
        is_active=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        tenant_id=str(tenant.id),
    )
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/otp/request")
async def request_otp(payload: OtpRequestSchema, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(payload.phone)
    if len(phone) < 10:
        raise HTTPException(status_code=400, detail="Telefone inválido")

    code = generate_otp_code(6)
    otp = OtpCode(
        phone=phone,
        code_hash=hash_password(code),
        expires_at=utcnow() + timedelta(minutes=settings.OTP_EXPIRE_MINUTES),
    )
    db.add(otp)
    await db.flush()

    w_res = await db.execute(select(Worker).where(Worker.phone == phone))
    worker = w_res.scalar_one_or_none()

    await send_whatsapp_text(
        db,
        phone=phone,
        text=f"🔐 Seu código de acesso *ServiceSAAS* é: *{code}*\nVálido por {settings.OTP_EXPIRE_MINUTES} minutos.",
        tenant_id=worker.origin_tenant_id if worker else None,
        worker_id=worker.id if worker else None,
        sender_role="SYSTEM",
    )
    await db.commit()

    resp = {"status": "sent", "phone": phone, "expires_in_minutes": settings.OTP_EXPIRE_MINUTES}
    if settings.WHATSAPP_MOCK_MODE:
        resp["dev_code"] = code
    return resp


@router.post("/otp/verify", response_model=TokenResponse)
async def verify_otp(payload: OtpVerifySchema, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(payload.phone)
    now = utcnow()
    res = await db.execute(
        select(OtpCode)
        .where(OtpCode.phone == phone, OtpCode.consumed_at.is_(None))
        .order_by(OtpCode.created_at.desc())
        .limit(1)
    )
    otp = res.scalar_one_or_none()
    if otp is None or otp.expires_at < now:
        raise HTTPException(status_code=400, detail="Código expirado ou inválido")
    if otp.attempts >= 5:
        raise HTTPException(status_code=429, detail="Muitas tentativas. Solicite novo código.")

    otp.attempts += 1
    if not verify_password(payload.code.strip(), otp.code_hash):
        await db.commit()
        raise HTTPException(status_code=401, detail="Código incorreto")

    otp.consumed_at = now

    u_res = await db.execute(select(User).where(User.phone == phone, User.role == UserRole.WORKER))
    user = u_res.scalar_one_or_none()
    if user is None:
        w_res = await db.execute(select(Worker).where(Worker.phone == phone))
        worker = w_res.scalar_one_or_none()
        if worker is None:
            # Create basic worker profile automatically so OTP login works smoothly
            worker = Worker(
                full_name=f"Trabalhador {phone[-4:]}",
                phone=phone,
                specialties=["SERVENTE"],
                is_marketplace_visible=True,
            )
            db.add(worker)
            await db.flush()
        user = User(
            tenant_id=worker.origin_tenant_id,
            worker_id=worker.id,
            full_name=worker.full_name,
            phone=phone,
            role=UserRole.WORKER,
            is_active=True,
        )
        db.add(user)
        await db.flush()

    await db.commit()
    await db.refresh(user)

    token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        tenant_id=str(user.tenant_id) if user.tenant_id else None,
        worker_id=str(user.worker_id) if user.worker_id else None,
    )
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.post("/seed-demo")
async def trigger_seed_demo(db: AsyncSession = Depends(get_db)):
    return await seed_demo_data(db)
