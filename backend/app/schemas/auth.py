"""Auth & Signup Schemas."""
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TenantSignupRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=255)
    document: Optional[str] = None
    admin_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    phone: Optional[str] = None
    password: str = Field(min_length=6)


class OtpRequestSchema(BaseModel):
    phone: str = Field(min_length=8, max_length=32)


class OtpVerifySchema(BaseModel):
    phone: str = Field(min_length=8, max_length=32)
    code: str = Field(min_length=4, max_length=8)


class UserResponse(BaseModel):
    id: UUID
    tenant_id: Optional[UUID] = None
    worker_id: Optional[UUID] = None
    full_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
