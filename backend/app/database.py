"""Database Configuration - SQLAlchemy Async (PostgreSQL & SQLite compatible)."""
from datetime import datetime, timezone
from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base

from app.config import settings


def utcnow() -> datetime:
    """Naive UTC timestamp compatible with both SQLite and PostgreSQL."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def create_engine_for_url(url: str):
    if url.startswith("sqlite"):
        return create_async_engine(
            url,
            echo=False,
            future=True,
            connect_args={"check_same_thread": False},
        )
    return create_async_engine(
        url,
        echo=False,
        future=True,
        pool_size=20,
        max_overflow=10,
        pool_pre_ping=True,
        pool_recycle=1800,
        pool_timeout=30,
    )


engine = create_engine_for_url(settings.DATABASE_URL)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

Base = declarative_base()


def ensure_schema_columns(sync_conn) -> None:
    """Idempotently add newly introduced columns on existing DBs (PostgreSQL & SQLite)."""
    inspector = inspect(sync_conn)
    existing_tables = set(inspector.get_table_names())

    alterations: list[tuple[str, str, str]] = [
        ("reviews", "behavior_rating", "INTEGER NOT NULL DEFAULT 5"),
        ("reviews", "tags", "JSON"),
        ("reviews", "reviewer_name", "VARCHAR(255)"),
        ("workday_summaries", "manual_overtime_minutes", "INTEGER NOT NULL DEFAULT 0"),
    ]
    cols_cache: dict[str, set[str]] = {}
    for table, col_name, col_ddl in alterations:
        if table not in existing_tables:
            continue
        if table not in cols_cache:
            cols_cache[table] = {c["name"] for c in inspector.get_columns(table)}
        if col_name not in cols_cache[table]:
            sync_conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_ddl}"))
            cols_cache[table].add(col_name)


async def get_db():
    """FastAPI dependency yielding an async database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
