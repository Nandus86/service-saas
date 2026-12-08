"""Pytest Fixtures: isolated async SQLite DB, memory Redis, and AsyncClient."""
import os
import tempfile

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Ensure mock WhatsApp mode and disable auto-seed during tests
os.environ["WHATSAPP_MOCK_MODE"] = "true"
os.environ["AUTO_SEED_DEMO"] = "false"

from app.database import Base, get_db  # noqa: E402
from app.redis_client import redis_client  # noqa: E402
from main import app  # noqa: E402


@pytest_asyncio.fixture
async def db_session():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    url = f"sqlite+aiosqlite:///{path}"
    test_engine = create_async_engine(url, connect_args={"check_same_thread": False})
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    redis_client._client = None
    redis_client._use_memory = True
    redis_client._memory.clear()

    async with session_factory() as session:
        yield session

    app.dependency_overrides.clear()
    await test_engine.dispose()
    try:
        os.remove(path)
    except OSError:
        pass


@pytest_asyncio.fixture
async def client(db_session):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
