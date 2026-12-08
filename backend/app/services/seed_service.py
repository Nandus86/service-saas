"""Idempotent demo data seeder for rapid testing & onboarding."""
from datetime import time, timedelta
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import hash_password
from app.database import utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_order import JobOrder, JobOrderStatus, PayModel
from app.models.tenant import DEFAULT_TENANT_SETTINGS, Tenant
from app.models.user import User, UserRole
from app.models.whatsapp_instance import WhatsAppInstance, WhatsAppProviderType
from app.models.work_site import WorkSite
from app.models.worker import TenantWorker, TenantWorkerStatus, Worker


async def seed_demo_data(db: AsyncSession) -> dict[str, str]:
    existing = await db.execute(select(User.id).limit(1))
    if existing.scalar_one_or_none() is not None:
        return {"status": "already_seeded"}

    # SuperAdmin
    superadmin = User(
        full_name="Administrador ServiceSAAS",
        email="superadmin@servicesaas.com.br",
        password_hash=hash_password("admin123"),
        role=UserRole.SUPERADMIN,
        is_active=True,
    )
    db.add(superadmin)

    # Tenant 1: Construtora Horizonte
    t1 = Tenant(
        name="Construtora Horizonte Ltda",
        slug="construtora-horizonte",
        document="12.345.678/0001-90",
        plan="PRO",
        settings=dict(DEFAULT_TENANT_SETTINGS),
    )
    # Tenant 2: Obras Silva
    t2 = Tenant(
        name="Obras Silva Engenharia",
        slug="obras-silva",
        document="98.765.432/0001-10",
        plan="STARTER",
        settings=dict(DEFAULT_TENANT_SETTINGS),
    )
    db.add_all([t1, t2])
    await db.flush()

    # WhatsApp Mock/WhatsMeow instances
    db.add_all(
        [
            WhatsAppInstance(
                tenant_id=t1.id,
                name="WhatsApp Horizonte (Simulador/WhatsMeow)",
                provider=WhatsAppProviderType.MOCK,
                instance_key="horizonte-main",
                status="CONNECTED",
                is_default=True,
            ),
            WhatsAppInstance(
                tenant_id=t2.id,
                name="WhatsApp Silva (Simulador/WhatsMeow)",
                provider=WhatsAppProviderType.MOCK,
                instance_key="silva-main",
                status="CONNECTED",
                is_default=True,
            ),
        ]
    )

    # Users
    u1 = User(
        tenant_id=t1.id,
        full_name="Carlos Eduardo (Gestor)",
        email="gestor@horizonte.com.br",
        phone="5511988880001",
        password_hash=hash_password("gestor123"),
        role=UserRole.TENANT_ADMIN,
    )
    u_sup = User(
        tenant_id=t1.id,
        full_name="Mestre Roberto",
        email="mestre@horizonte.com.br",
        phone="5511988880002",
        password_hash=hash_password("mestre123"),
        role=UserRole.SUPERVISOR,
    )
    u2 = User(
        tenant_id=t2.id,
        full_name="Marcos Silva (Gestor)",
        email="gestor@silva.com.br",
        phone="5511988880003",
        password_hash=hash_password("gestor123"),
        role=UserRole.TENANT_ADMIN,
    )
    db.add_all([u1, u_sup, u2])
    await db.flush()

    # WorkSites
    site1 = WorkSite(
        tenant_id=t1.id,
        supervisor_user_id=u_sup.id,
        name="Residencial Jardim Europa",
        address="Av. Europa, 1200",
        neighborhood="Jardim Europa",
        city="São Paulo",
        reference_point="Portão azul ao lado da padaria",
        latitude=-23.5675,
        longitude=-46.6789,
        geofence_radius_meters=150,
    )
    site2 = WorkSite(
        tenant_id=t1.id,
        supervisor_user_id=u_sup.id,
        name="Galpão Logístico Anhanguera",
        address="Rod. Anhanguera, Km 18",
        neighborhood="Perus",
        city="São Paulo",
        latitude=-23.4321,
        longitude=-46.7543,
        geofence_radius_meters=200,
    )
    site_t2 = WorkSite(
        tenant_id=t2.id,
        name="Reforma Comercial Moema",
        address="Al. dos Maracatins, 500",
        neighborhood="Moema",
        city="São Paulo",
        latitude=-23.6012,
        longitude=-46.6634,
        geofence_radius_meters=150,
    )
    db.add_all([site1, site2, site_t2])
    await db.flush()

    # Workers
    w1 = Worker(
        full_name="João Batista da Silva",
        nickname="João Pedreiro",
        phone="5511999990001",
        specialties=["PEDREIRO", "AZULEJISTA"],
        experience_years=12,
        has_own_tools=True,
        city="São Paulo",
        neighborhood="Pinheiros",
        latitude=-23.5668,
        longitude=-46.6801,
        max_distance_km=30,
        expected_daily_rate=220.0,
        pix_key="11999990001",
        is_marketplace_visible=True,
        origin_tenant_id=t1.id,
        rating_avg=4.9,
        rating_count=18,
        punctuality_score=98.0,
    )
    w2 = Worker(
        full_name="Lucas Ferreira Santos",
        nickname="Lucão Servente",
        phone="5511999990002",
        specialties=["SERVENTE"],
        experience_years=4,
        has_own_tools=False,
        city="São Paulo",
        neighborhood="Lapa",
        latitude=-23.5290,
        longitude=-46.7010,
        max_distance_km=35,
        expected_daily_rate=140.0,
        pix_key="11999990002",
        is_marketplace_visible=True,
        origin_tenant_id=t1.id,
        rating_avg=4.7,
        rating_count=9,
        punctuality_score=95.0,
    )
    w3_private = Worker(
        full_name="Antônio Carlos (Equipe Fechada Horizonte)",
        nickname="Tonho",
        phone="5511999990003",
        specialties=["PEDREIRO", "CARPINTEIRO"],
        experience_years=15,
        has_own_tools=True,
        city="São Paulo",
        neighborhood="Butantã",
        latitude=-23.5712,
        longitude=-46.7089,
        max_distance_km=25,
        expected_daily_rate=240.0,
        pix_key="11999990003",
        is_marketplace_visible=False,  # Privado da Horizonte!
        origin_tenant_id=t1.id,
        rating_avg=5.0,
        rating_count=22,
        punctuality_score=100.0,
    )
    db.add_all([w1, w2, w3_private])
    await db.flush()

    db.add_all(
        [
            TenantWorker(tenant_id=t1.id, worker_id=w1.id, status=TenantWorkerStatus.APPROVED),
            TenantWorker(tenant_id=t1.id, worker_id=w2.id, status=TenantWorkerStatus.APPROVED),
            TenantWorker(
                tenant_id=t1.id,
                worker_id=w3_private.id,
                status=TenantWorkerStatus.APPROVED,
                is_exclusive_private=True,
            ),
        ]
    )

    # Worker User accounts (login via WhatsApp OTP)
    db.add_all(
        [
            User(tenant_id=t1.id, worker_id=w1.id, full_name=w1.full_name, phone=w1.phone, role=UserRole.WORKER),
            User(tenant_id=t1.id, worker_id=w2.id, full_name=w2.full_name, phone=w2.phone, role=UserRole.WORKER),
            User(
                tenant_id=t1.id,
                worker_id=w3_private.id,
                full_name=w3_private.full_name,
                phone=w3_private.phone,
                role=UserRole.WORKER,
            ),
        ]
    )

    today = utcnow().date()
    job1 = JobOrder(
        tenant_id=t1.id,
        work_site_id=site1.id,
        created_by_user_id=u1.id,
        title="Alvenaria e Reboco — Muro Lateral",
        description="Levantamento de 25m de muro em bloco estrutural e chapisco.",
        specialty="PEDREIRO",
        vacancies_total=2,
        vacancies_filled=1,
        start_date=today,
        end_date=today + timedelta(days=4),
        start_time=time(7, 0),
        end_time=time(17, 0),
        break_minutes=60,
        pay_model=PayModel.DAILY,
        pay_rate=220.0,
        provides_lunch=True,
        provides_transport=True,
        include_marketplace=True,
        status=JobOrderStatus.DISPATCHING,
    )
    db.add(job1)
    await db.flush()

    assign1 = JobAssignment(
        tenant_id=t1.id,
        job_order_id=job1.id,
        work_site_id=site1.id,
        worker_id=w1.id,
        agreed_rate=220.0,
        pay_model=PayModel.DAILY,
        status=AssignmentStatus.CONFIRMED,
    )
    db.add(assign1)
    await db.commit()
    return {"status": "seeded"}
