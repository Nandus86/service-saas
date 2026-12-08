"""Redis client with automatic in-memory fallback for local dev & tests."""
import json
import logging
import time
import uuid
from typing import Any, Optional

import redis.asyncio as aioredis

from app.config import settings

logger = logging.getLogger(__name__)


class RedisClient:
    def __init__(self) -> None:
        self._client: Optional[aioredis.Redis] = None
        self._memory: dict[str, tuple[str, Optional[float]]] = {}
        self._use_memory: bool = False

    async def connect(self) -> None:
        try:
            client = aioredis.from_url(
                settings.REDIS_URL,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=2,
            )
            await client.ping()
            self._client = client
            self._use_memory = False
            logger.info("Connected to Redis at %s", settings.REDIS_URL)
        except Exception as exc:
            logger.warning("Redis unavailable (%s). Using in-memory fallback.", exc)
            self._client = None
            self._use_memory = True

    async def disconnect(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _cleanup_memory_key(self, key: str) -> None:
        entry = self._memory.get(key)
        if entry is not None:
            _, expires_at = entry
            if expires_at is not None and time.monotonic() > expires_at:
                self._memory.pop(key, None)

    async def get(self, key: str) -> Optional[str]:
        if self._client is not None and not self._use_memory:
            try:
                return await self._client.get(key)
            except Exception:
                self._use_memory = True
        self._cleanup_memory_key(key)
        entry = self._memory.get(key)
        return entry[0] if entry is not None else None

    async def set(self, key: str, value: str, ex: Optional[int] = None) -> None:
        if self._client is not None and not self._use_memory:
            try:
                await self._client.set(key, value, ex=ex)
                return
            except Exception:
                self._use_memory = True
        expires_at = (time.monotonic() + ex) if ex else None
        self._memory[key] = (value, expires_at)

    async def delete(self, key: str) -> None:
        if self._client is not None and not self._use_memory:
            try:
                await self._client.delete(key)
                return
            except Exception:
                self._use_memory = True
        self._memory.pop(key, None)

    async def get_json(self, key: str) -> Optional[dict[str, Any]]:
        raw = await self.get(key)
        if not raw:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None

    async def set_json(self, key: str, data: dict[str, Any], ex: Optional[int] = None) -> None:
        await self.set(key, json.dumps(data, default=str), ex=ex)

    async def acquire_lock(self, key: str, ttl_seconds: int = 10) -> Optional[str]:
        token = str(uuid.uuid4())
        if self._client is not None and not self._use_memory:
            try:
                ok = await self._client.set(key, token, ex=ttl_seconds, nx=True)
                return token if ok else None
            except Exception:
                self._use_memory = True
        self._cleanup_memory_key(key)
        if key in self._memory:
            return None
        self._memory[key] = (token, time.monotonic() + ttl_seconds)
        return token

    async def release_lock(self, key: str, token: Optional[str] = None) -> None:
        if self._client is not None and not self._use_memory:
            try:
                if token is None:
                    await self._client.delete(key)
                else:
                    current = await self._client.get(key)
                    if current == token:
                        await self._client.delete(key)
                return
            except Exception:
                self._use_memory = True
        entry = self._memory.get(key)
        if entry is not None and (token is None or entry[0] == token):
            self._memory.pop(key, None)


redis_client = RedisClient()
