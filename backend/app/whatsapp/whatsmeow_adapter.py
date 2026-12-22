"""WhatsMeow Basileia / UAZAPI Adapter (compatible with v0.0.8)."""
import hashlib
import hmac
import time
from typing import Any, Optional

import httpx

from app.auth.security import normalize_phone
from app.whatsapp.base import IncomingWhatsAppMessage, WhatsAppProvider


def verify_whatsmeow_signature(
    secret: Optional[str],
    timestamp_header: Optional[str],
    signature_header: Optional[str],
    raw_body: bytes,
    max_age_seconds: int = 300,
) -> bool:
    """Verify X-Webhook-Signature = 'sha256=' + hex(HMAC(secret, timestamp + '.' + body))."""
    if not secret:
        return True
    if not timestamp_header or not signature_header:
        return False
    try:
        ts_val = int(timestamp_header)
        if abs(int(time.time()) - ts_val) > max_age_seconds:
            return False
    except ValueError:
        return False

    signed_payload = timestamp_header.encode("utf-8") + b"." + raw_body
    expected_hex = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    expected = f"sha256={expected_hex}"
    return hmac.compare_digest(expected, signature_header.strip())


def _extract_basileapi_phone(chat_obj: dict[str, Any], msg_obj: dict[str, Any], payload: dict[str, Any]) -> str:
    """Pick the real sender phone number (ignoring @lid internal JIDs when sender_pn/phone exists)."""
    candidates = [
        msg_obj.get("sender_pn"),
        msg_obj.get("chatid"),
        chat_obj.get("wa_chatid"),
        chat_obj.get("phone"),
        msg_obj.get("owner"),
        payload.get("owner"),
    ]
    for raw in candidates:
        if not raw:
            continue
        s = str(raw).strip()
        if "@lid" in s or "@g.us" in s or "status@broadcast" in s:
            continue
        # Strip @s.whatsapp.net suffix and device suffix (:12)
        if "@" in s:
            s = s.split("@", 1)[0]
        if ":" in s:
            s = s.split(":", 1)[0]
        norm = normalize_phone(s)
        if len(norm) >= 10:
            return norm
    return ""


def parse_whatsmeow_webhook(payload: dict[str, Any]) -> Optional[IncomingWhatsAppMessage]:
    """Normalize payloads from whatsmeow-basileia v0.0.8 (BasileAPI/UAZAPI) or simplified JSON."""
    if not isinstance(payload, dict):
        return None

    # Ignore non-message events (connection.update, receipts.update, etc.)
    event_type = str(payload.get("EventType") or payload.get("event") or "").strip().lower()
    if event_type and event_type not in ("messages", "message"):
        return None

    # --- Format 1: whatsmeow-basileia v0.0.8 BasileAPI format ({ EventType, chat, message }) ---
    if isinstance(payload.get("message"), dict):
        bapi_msg = payload["message"]
        bapi_chat = payload.get("chat") if isinstance(payload.get("chat"), dict) else {}

        if bapi_msg.get("fromMe") or bapi_msg.get("isGroup") or bapi_chat.get("wa_isGroup"):
            return None

        phone = _extract_basileapi_phone(bapi_chat, bapi_msg, payload)
        if not phone:
            return None

        external_id = str(bapi_msg.get("messageid") or bapi_msg.get("id") or "") or None
        bapi_type = str(bapi_msg.get("type") or "text").strip().lower()

        # Location (if forwarded by gateway)
        loc = bapi_msg.get("location") if isinstance(bapi_msg.get("location"), dict) else None
        if bapi_type == "location" or loc or (
            bapi_msg.get("latitude") is not None and bapi_msg.get("longitude") is not None
        ):
            src = loc or bapi_msg
            raw_lat = src.get("latitude") if src.get("latitude") is not None else src.get("degreesLatitude")
            raw_lon = src.get("longitude") if src.get("longitude") is not None else src.get("degreesLongitude")
            if raw_lat is not None and raw_lon is not None:
                return IncomingWhatsAppMessage(
                    phone=phone,
                    message_type="location",
                    text=str(src.get("name") or src.get("address") or bapi_msg.get("text") or "Localização enviada"),
                    latitude=float(raw_lat),
                    longitude=float(raw_lon),
                    external_id=external_id,
                    raw=payload,
                )

        # Image / Selfie
        if bapi_type == "image":
            return IncomingWhatsAppMessage(
                phone=phone,
                message_type="image",
                text=str(bapi_msg.get("caption") or bapi_msg.get("text") or bapi_msg.get("content") or ""),
                media_url=bapi_msg.get("media_url") or bapi_msg.get("url") or bapi_msg.get("file"),
                external_id=external_id,
                raw=payload,
            )

        # Interactive reply or plain text
        text = (
            bapi_msg.get("buttonOrListid")
            or bapi_msg.get("text")
            or bapi_msg.get("content")
            or ""
        )
        text_str = str(text).strip()
        if not text_str:
            return None
        return IncomingWhatsAppMessage(
            phone=phone,
            message_type="text",
            text=text_str,
            media_url=bapi_msg.get("media_url"),
            external_id=external_id,
            raw=payload,
        )

    # --- Format 2: Generic / legacy whatsmeow / simulator JSON ({ data, Info, Message } or flat) ---
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    info = data.get("Info") if isinstance(data.get("Info"), dict) else {}
    msg = data.get("Message") if isinstance(data.get("Message"), dict) else {}

    if data.get("fromMe") or info.get("IsFromMe") or info.get("IsGroup"):
        return None

    raw_phone = (
        data.get("phone")
        or data.get("sender")
        or data.get("from")
        or info.get("Sender")
        or info.get("Chat")
        or payload.get("phone")
        or ""
    )
    phone_str = str(raw_phone)
    if "@g.us" in phone_str or "status@broadcast" in phone_str:
        return None
    if "@" in phone_str:
        phone_str = phone_str.split("@", 1)[0]
    if ":" in phone_str:
        phone_str = phone_str.split(":", 1)[0]
    phone = normalize_phone(phone_str)
    if not phone:
        return None

    external_id = str(info.get("ID") or data.get("id") or data.get("messageId") or "") or None

    # 1. Location message
    loc = (
        msg.get("locationMessage")
        or data.get("location")
        or (data if data.get("latitude") is not None and data.get("longitude") is not None else None)
    )
    if isinstance(loc, dict) and (loc.get("degreesLatitude") is not None or loc.get("latitude") is not None):
        lat = float(loc.get("degreesLatitude") if loc.get("degreesLatitude") is not None else loc.get("latitude"))
        lon = float(loc.get("degreesLongitude") if loc.get("degreesLongitude") is not None else loc.get("longitude"))
        return IncomingWhatsAppMessage(
            phone=phone,
            message_type="location",
            text=str(loc.get("name") or loc.get("address") or "Localização enviada"),
            latitude=lat,
            longitude=lon,
            external_id=external_id,
            raw=payload,
        )

    # 2. Image / Selfie message
    img = msg.get("imageMessage") or data.get("image")
    if isinstance(img, dict) or data.get("message_type") == "image":
        media_url = (img.get("url") if isinstance(img, dict) else None) or data.get("media_url") or data.get("file")
        caption = (img.get("caption") if isinstance(img, dict) else None) or data.get("caption") or data.get("text") or ""
        return IncomingWhatsAppMessage(
            phone=phone,
            message_type="image",
            text=str(caption),
            media_url=media_url,
            external_id=external_id,
            raw=payload,
        )

    # 3. Interactive button/list response or plain text
    button_reply = (
        msg.get("buttonsResponseMessage", {}).get("selectedButtonId")
        if isinstance(msg.get("buttonsResponseMessage"), dict)
        else None
    )
    list_reply = (
        msg.get("listResponseMessage", {}).get("singleSelectReply", {}).get("selectedRowId")
        if isinstance(msg.get("listResponseMessage"), dict)
        else None
    )
    ext_text = (
        msg.get("extendedTextMessage", {}).get("text")
        if isinstance(msg.get("extendedTextMessage"), dict)
        else None
    )
    text = (
        button_reply
        or list_reply
        or msg.get("conversation")
        or ext_text
        or data.get("text")
        or data.get("body")
        or data.get("message")
        or ""
    )
    return IncomingWhatsAppMessage(
        phone=phone,
        message_type="text",
        text=str(text).strip(),
        media_url=data.get("media_url"),
        external_id=external_id,
        raw=payload,
    )


class WhatsMeowAdapter(WhatsAppProvider):
    """HTTP adapter targeting whatsmeow-basileia v0.0.8 UAZAPI endpoints."""

    def __init__(self, base_url: str, api_token: str, timeout: float = 15.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_token = api_token
        self.timeout = timeout

    def _headers(self) -> dict[str, str]:
        return {
            "Content-Type": "application/json",
            "token": self.api_token,
            "X-API-Key": self.api_token,
        }

    async def _post(self, path: str, body: Optional[dict[str, Any]] = None, timeout: Optional[float] = None) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        async with httpx.AsyncClient(timeout=timeout or self.timeout) as client:
            resp = await client.post(url, json=body or {}, headers=self._headers())
            resp.raise_for_status()
            return resp.json() if resp.content else {"status": "ok"}

    async def _get(self, path: str, timeout: Optional[float] = None) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        async with httpx.AsyncClient(timeout=timeout or self.timeout) as client:
            resp = await client.get(url, headers=self._headers())
            resp.raise_for_status()
            return resp.json() if resp.content else {}

    async def get_status(self) -> dict[str, Any]:
        return await self._get("/api/instance/status", timeout=10.0)

    async def connect(self, phone: Optional[str] = None) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if phone:
            body["phone"] = normalize_phone(phone)
        return await self._post("/api/instance/connect", body, timeout=45.0)

    async def disconnect(self) -> dict[str, Any]:
        return await self._post("/api/instance/disconnect", {}, timeout=15.0)

    async def sync_webhook(self, webhook_url: str, secret: Optional[str] = None) -> dict[str, Any]:
        """Register or update the ServiceSAAS webhook on whatsmeow-basileia."""
        async with httpx.AsyncClient(timeout=15.0) as client:
            # First list existing webhooks for this instance to avoid duplicates
            existing_id = None
            try:
                list_resp = await client.get(f"{self.base_url}/api/webhooks", headers=self._headers())
                if list_resp.status_code == 200 and isinstance(list_resp.json(), list):
                    for wh in list_resp.json():
                        if isinstance(wh, dict) and wh.get("url") == webhook_url:
                            existing_id = wh.get("id")
                            break
            except Exception:
                pass

            payload: dict[str, Any] = {
                "url": webhook_url,
                "events": ["messages"],
                "exclude_messages": ["fromMeYes", "isGroupYes"],
                "enabled": True,
            }
            if secret:
                payload["secret"] = secret

            if existing_id:
                resp = await client.put(
                    f"{self.base_url}/api/webhooks/{existing_id}",
                    json=payload,
                    headers=self._headers(),
                )
            else:
                resp = await client.post(
                    f"{self.base_url}/api/webhooks",
                    json=payload,
                    headers=self._headers(),
                )
            resp.raise_for_status()
            return resp.json() if resp.content else {"status": "ok"}

    async def send_text(self, phone: str, text: str) -> dict[str, Any]:
        return await self._post(
            "/api/send/text",
            {"number": normalize_phone(phone), "text": text, "delay": 400},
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
            "/api/send/location",
            {
                "number": normalize_phone(phone),
                "latitude": latitude,
                "longitude": longitude,
                "name": name,
                "address": address,
            },
        )

    async def send_menu(
        self,
        phone: str,
        title: str,
        body: str,
        options: list[dict[str, str]],
    ) -> dict[str, Any]:
        choices = [f"[{title}]"] + [
            f"{opt.get('title', '')}|{opt.get('id', str(idx + 1))}|{opt.get('description', '')}"
            for idx, opt in enumerate(options)
        ]
        try:
            return await self._post(
                "/api/send/menu",
                {
                    "number": normalize_phone(phone),
                    "type": "list",
                    "text": body,
                    "listButton": "Escolher opção",
                    "choices": choices,
                },
            )
        except Exception:
            numbered = "\n".join(f"*{o.get('id', i+1)}* - {o.get('title')}" for i, o in enumerate(options))
            return await self.send_text(phone, f"*{title}*\n{body}\n\n{numbered}")

    async def send_media(
        self,
        phone: str,
        media_url: str,
        caption: str = "",
        media_type: str = "image",
    ) -> dict[str, Any]:
        return await self._post(
            "/api/send/media",
            {
                "number": normalize_phone(phone),
                "type": media_type,
                "file": media_url,
                "caption": caption,
            },
        )
