"""ServiceSAAS - Main FastAPI Application."""
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import (
    assignments,
    auth,
    dashboard,
    finance,
    health,
    job_orders,
    reviews,
    tenants,
    timekeeping,
    webhooks,
    whatsapp_instances,
    work_sites,
    workers,
)
from app.config import settings
from app.database import AsyncSessionLocal, Base, engine, ensure_schema_columns
from app.models import *  # noqa: F401, F403
from app.redis_client import redis_client
from app.services.seed_service import seed_demo_data

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(settings.LOCAL_UPLOAD_DIR, exist_ok=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(ensure_schema_columns)

    await redis_client.connect()

    if settings.AUTO_SEED_DEMO:
        try:
            async with AsyncSessionLocal() as session:
                await seed_demo_data(session)
        except Exception as exc:
            logger.warning("Auto seed skipped/failed: %s", exc)

    yield

    await redis_client.disconnect()
    await engine.dispose()


app = FastAPI(
    title=settings.APP_NAME,
    description="SaaS Multi-Tenant para Gestão de Trabalhadores da Construção Civil via WhatsApp e PWA",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs(settings.LOCAL_UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.LOCAL_UPLOAD_DIR), name="uploads")

# Routers
app.include_router(health.router, tags=["Health"])
app.include_router(auth.router, prefix="/api/auth", tags=["Auth"])
app.include_router(tenants.router, prefix="/api/tenants", tags=["Tenants"])
app.include_router(whatsapp_instances.router, prefix="/api/whatsapp", tags=["WhatsApp"])
app.include_router(webhooks.router, prefix="/api/webhooks", tags=["Webhooks"])
app.include_router(work_sites.router, prefix="/api/work-sites", tags=["Work Sites"])
app.include_router(workers.router, prefix="/api/workers", tags=["Workers"])
app.include_router(job_orders.router, prefix="/api/job-orders", tags=["Job Orders"])
app.include_router(assignments.router, prefix="/api/assignments", tags=["Assignments"])
app.include_router(timekeeping.router, prefix="/api/timekeeping", tags=["Timekeeping"])
app.include_router(finance.router, prefix="/api/finance", tags=["Finance"])
app.include_router(reviews.router, prefix="/api/reviews", tags=["Reviews"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["Dashboard"])


@app.get("/")
async def root():
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "running",
        "docs": "/docs",
    }
