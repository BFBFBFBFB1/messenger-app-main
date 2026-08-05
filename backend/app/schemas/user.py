from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserRegister(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=100)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    avatar_url: str | None = Field(default=None, max_length=512)

    @field_validator("avatar_url")
    @classmethod
    def empty_avatar_to_none(cls, v: str | None) -> str | None:
        if v == "":
            return None
        return v


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    username: str
    display_name: str
    avatar_url: str | None
    stars_balance: int = 0
    notify_sound_enabled: bool = True
    notify_toast_enabled: bool = True
    notify_desktop_enabled: bool = False
    notify_call_sound_enabled: bool = True
    username_changed_at: datetime | None = None
    username_change_count: int = 0
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserResponse
    message: str = "ok"
    # Для мобильных клиентов (iOS/Android) — веб использует cookies
    access_token: str | None = None
    refresh_token: str | None = None
