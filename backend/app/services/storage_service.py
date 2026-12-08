"""Storage Service: uploads to MinIO S3 when configured, with local disk fallback."""
import io
import logging
import os
import uuid
from typing import Optional

import aiofiles

from app.config import settings

logger = logging.getLogger(__name__)


async def save_upload(
    content: bytes,
    filename: str,
    folder: str = "general",
    content_type: str = "application/octet-stream",
) -> str:
    ext = os.path.splitext(filename or "")[1] or ".bin"
    object_key = f"{folder}/{uuid.uuid4().hex}{ext}"

    # Try MinIO when endpoint is configured and not in pure local fallback
    if settings.MINIO_ENDPOINT and settings.MINIO_ACCESS_KEY:
        try:
            from minio import Minio

            client = Minio(
                settings.MINIO_ENDPOINT,
                access_key=settings.MINIO_ACCESS_KEY,
                secret_key=settings.MINIO_SECRET_KEY,
                secure=settings.MINIO_SECURE,
            )
            if not client.bucket_exists(settings.MINIO_BUCKET):
                client.make_bucket(settings.MINIO_BUCKET)
            client.put_object(
                settings.MINIO_BUCKET,
                object_key,
                io.BytesIO(content),
                length=len(content),
                content_type=content_type,
            )
            scheme = "https" if settings.MINIO_SECURE else "http"
            return f"{scheme}://{settings.MINIO_ENDPOINT}/{settings.MINIO_BUCKET}/{object_key}"
        except Exception as exc:
            logger.debug("MinIO unavailable (%s); falling back to local uploads folder.", exc)

    # Local upload fallback
    target_path = os.path.join(settings.LOCAL_UPLOAD_DIR, object_key)
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    async with aiofiles.open(target_path, "wb") as f:
        await f.write(content)
    return f"/uploads/{object_key}"


async def save_base64_image(data_url_or_b64: str, folder: str = "selfies") -> Optional[str]:
    import base64

    if not data_url_or_b64:
        return None
    if data_url_or_b64.startswith(("http://", "https://", "/uploads/")):
        return data_url_or_b64
    raw_b64 = data_url_or_b64
    ext = ".jpg"
    content_type = "image/jpeg"
    if "," in data_url_or_b64 and data_url_or_b64.startswith("data:"):
        header, raw_b64 = data_url_or_b64.split(",", 1)
        if "png" in header:
            ext = ".png"
            content_type = "image/png"
    try:
        decoded = base64.b64decode(raw_b64)
        return await save_upload(decoded, f"photo{ext}", folder=folder, content_type=content_type)
    except Exception:
        return None
