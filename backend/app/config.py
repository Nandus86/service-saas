"""ServiceSAAS Application Configuration."""
from functools import lru_cache
from typing import Any
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file="../.env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # App
    APP_NAME: str = "ServiceSAAS"
    APP_VERSION: str = "0.1.0"
    PUBLIC_APP_URL: str = "http://localhost:3015"
    AUTO_SEED_DEMO: bool = True

    # Database (uses SQLite locally by default; Docker sets PostgreSQL asyncpg URL)
    DATABASE_URL: str = "sqlite+aiosqlite:///./servicesaas_local.db"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_db_url(cls, v: Any) -> Any:
        if isinstance(v, str):
            if v.startswith("postgres://"):
                return v.replace("postgres://", "postgresql+asyncpg://", 1)
            if v.startswith("postgresql://"):
                return v.replace("postgresql://", "postgresql+asyncpg://", 1)
        return v

    # Redis
    REDIS_URL: str = "redis://localhost:6482"

    # MinIO / Local Uploads
    MINIO_ENDPOINT: str = "localhost:9102"
    MINIO_ACCESS_KEY: str = "servicesaas"
    MINIO_SECRET_KEY: str = "servicesaas123"
    MINIO_BUCKET: str = "servicesaas-files"
    MINIO_SECURE: bool = False
    LOCAL_UPLOAD_DIR: str = "uploads"

    # Auth
    SECRET_KEY: str = "servicesaas-dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24h
    OTP_EXPIRE_MINUTES: int = 10

    # WhatsApp
    WHATSAPP_MOCK_MODE: bool = True
    DEFAULT_WHATSMEOW_BASE_URL: str = "http://localhost:8080"
    DEFAULT_WHATSMEOW_TOKEN: str = ""
    DEFAULT_WHATSMEOW_WEBHOOK_SECRET: str = ""

    # Business defaults
    DEFAULT_GEOFENCE_RADIUS_METERS: int = 150
    LATE_TOLERANCE_MINUTES: int = 15
    DEFAULT_WAVE_SIZE: int = 5
    OFFER_TTL_MINUTES: int = 60


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
