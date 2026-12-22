"""Tenant & WhatsApp Instance Schemas."""
from datetime import datetime
from typing import Any, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class TenantCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    slug: str = Field(min_length=2, max_length=100)
    document: Optional[str] = None
    plan: str = "STARTER"
    settings: Optional[dict[str, Any]] = None


class TenantUpdate(BaseModel):
    name: Optional[str] = None
    document: Optional[str] = None
    plan: Optional[str] = None
    is_active: Optional[bool] = None
    settings: Optional[dict[str, Any]] = None


class TenantResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    document: Optional[str] = None
    plan: str
    is_active: bool
    settings: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class WhatsAppInstanceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    provider: str = "WHATSMEOW"  # WHATSMEOW | META_CLOUD | MOCK
    base_url: Optional[str] = None
    instance_key: str = Field(min_length=2, max_length=120)
    api_token: Optional[str] = None
    webhook_secret: Optional[str] = None
    phone_number: Optional[str] = None
    is_default: bool = False


class WhatsAppInstanceResponse(BaseModel):
    id: UUID
    tenant_id: Optional[UUID] = None
    name: str
    provider: str
    base_url: Optional[str] = None
    instance_key: str
    phone_number: Optional[str] = None
    status: str
    is_active: bool
    is_default: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class SimulateInboundRequest(BaseModel):
    phone: str
    message_type: str = "text"  # text | location | image
    text: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    media_url: Optional[str] = None


class SimulatorResetRequest(BaseModel):
    phone: str


class WhatsAppConnectRequest(BaseModel):
    phone: Optional[str] = None


class TenantUserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: str = Field(min_length=5, max_length=255)
    phone: Optional[str] = None
    password: str = Field(min_length=6)
    role: str = "SUPERVISOR"  # SUPERVISOR | EMPLOYER | TENANT_ADMIN


class TenantUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[str] = None
    full_name: Optional[str] = None
