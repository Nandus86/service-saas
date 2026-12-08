"""Base contract for WhatsApp providers."""
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class IncomingWhatsAppMessage:
    phone: str
    message_type: str = "text"  # text | location | image | button
    text: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    media_url: Optional[str] = None
    external_id: Optional[str] = None
    raw: Optional[dict[str, Any]] = None


class WhatsAppProvider(ABC):
    @abstractmethod
    async def send_text(self, phone: str, text: str) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def send_location(
        self,
        phone: str,
        latitude: float,
        longitude: float,
        name: str = "",
        address: str = "",
    ) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def send_menu(
        self,
        phone: str,
        title: str,
        body: str,
        options: list[dict[str, str]],
    ) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def send_media(
        self,
        phone: str,
        media_url: str,
        caption: str = "",
        media_type: str = "image",
    ) -> dict[str, Any]:
        raise NotImplementedError
