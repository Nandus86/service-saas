"""Mock WhatsApp Adapter for local dev, tests, and built-in UI Simulator."""
import logging
import uuid
from typing import Any

from app.whatsapp.base import WhatsAppProvider

logger = logging.getLogger(__name__)


class MockWhatsAppAdapter(WhatsAppProvider):
    async def send_text(self, phone: str, text: str) -> dict[str, Any]:
        logger.info("[MOCK WHATSAPP -> %s] %s", phone, text)
        return {"status": "mock_sent", "external_id": f"mock_{uuid.uuid4().hex[:12]}"}

    async def send_location(
        self,
        phone: str,
        latitude: float,
        longitude: float,
        name: str = "",
        address: str = "",
    ) -> dict[str, Any]:
        logger.info("[MOCK WHATSAPP LOCATION -> %s] %s (%s, %s)", phone, name, latitude, longitude)
        return {"status": "mock_sent", "external_id": f"mock_{uuid.uuid4().hex[:12]}"}

    async def send_menu(
        self,
        phone: str,
        title: str,
        body: str,
        options: list[dict[str, str]],
    ) -> dict[str, Any]:
        logger.info("[MOCK WHATSAPP MENU -> %s] %s: %s (%d opts)", phone, title, body, len(options))
        return {"status": "mock_sent", "external_id": f"mock_{uuid.uuid4().hex[:12]}"}

    async def send_media(
        self,
        phone: str,
        media_url: str,
        caption: str = "",
        media_type: str = "image",
    ) -> dict[str, Any]:
        logger.info("[MOCK WHATSAPP MEDIA -> %s] %s (%s)", phone, media_url, caption)
        return {"status": "mock_sent", "external_id": f"mock_{uuid.uuid4().hex[:12]}"}
