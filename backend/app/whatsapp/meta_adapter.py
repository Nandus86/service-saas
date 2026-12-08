"""Meta WhatsApp Cloud API (Official v21.0) Adapter."""
from typing import Any, Optional

import httpx

from app.auth.security import normalize_phone
from app.whatsapp.base import IncomingWhatsAppMessage, WhatsAppProvider


def parse_meta_webhook(payload: dict[str, Any]) -> Optional[IncomingWhatsAppMessage]:
    try:
        entry = (payload.get("entry") or [])[0]
        change = (entry.get("changes") or [])[0]
        value = change.get("value") or {}
        messages = value.get("messages") or []
        if not messages:
            return None
        msg = messages[0]
        phone = normalize_phone(msg.get("from", ""))
        msg_type = msg.get("type", "text")
        if msg_type == "location":
            loc = msg.get("location") or {}
            return IncomingWhatsAppMessage(
                phone=phone,
                message_type="location",
                text=loc.get("name") or "Localização enviada",
                latitude=float(loc.get("latitude")),
                longitude=float(loc.get("longitude")),
                external_id=msg.get("id"),
                raw=payload,
            )
        if msg_type == "image":
            img = msg.get("image") or {}
            return IncomingWhatsAppMessage(
                phone=phone,
                message_type="image",
                text=img.get("caption", ""),
                media_url=img.get("id"),
                external_id=msg.get("id"),
                raw=payload,
            )
        text = (msg.get("text") or {}).get("body", "")
        if msg_type == "interactive":
            inter = msg.get("interactive") or {}
            text = (
                (inter.get("button_reply") or {}).get("id")
                or (inter.get("list_reply") or {}).get("id")
                or ""
            )
        return IncomingWhatsAppMessage(
            phone=phone,
            message_type="text",
            text=text.strip(),
            external_id=msg.get("id"),
            raw=payload,
        )
    except Exception:
        return None


class MetaCloudAdapter(WhatsAppProvider):
    """Official Meta Cloud API adapter for enterprise tenants."""

    def __init__(self, phone_number_id: str, access_token: str, timeout: float = 10.0) -> None:
        self.phone_number_id = phone_number_id
        self.access_token = access_token
        self.timeout = timeout
        self.endpoint = f"https://graph.facebook.com/v21.0/{phone_number_id}/messages"

    async def _post(self, body: dict[str, Any]) -> dict[str, Any]:
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(self.endpoint, json=body, headers=headers)
            resp.raise_for_status()
            return resp.json()

    async def send_text(self, phone: str, text: str) -> dict[str, Any]:
        return await self._post(
            {
                "messaging_product": "whatsapp",
                "to": normalize_phone(phone),
                "type": "text",
                "text": {"body": text},
            }
        )

    async def send_location(
        self,
        phone: str,
        latitude: float,
        longitude: float,
        name: str = "",
        address: str = "",
    ) -> dict[str, Any]:
        return await self._post(
            {
                "messaging_product": "whatsapp",
                "to": normalize_phone(phone),
                "type": "location",
                "location": {
                    "latitude": latitude,
                    "longitude": longitude,
                    "name": name,
                    "address": address,
                },
            }
        )

    async def send_menu(
        self,
        phone: str,
        title: str,
        body: str,
        options: list[dict[str, str]],
    ) -> dict[str, Any]:
        numbered = "\n".join(f"{o.get('id', i+1)} - {o.get('title')}" for i, o in enumerate(options))
        return await self.send_text(phone, f"*{title}*\n{body}\n\n{numbered}")

    async def send_media(
        self,
        phone: str,
        media_url: str,
        caption: str = "",
        media_type: str = "image",
    ) -> dict[str, Any]:
        return await self._post(
            {
                "messaging_product": "whatsapp",
                "to": normalize_phone(phone),
                "type": media_type,
                media_type: {"link": media_url, "caption": caption},
            }
        )
