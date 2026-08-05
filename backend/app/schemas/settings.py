from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class UserSettingsUpdate(BaseModel):
    notify_sound_enabled: bool | None = None
    notify_toast_enabled: bool | None = None
    notify_desktop_enabled: bool | None = None
    notify_call_sound_enabled: bool | None = None


class UserSettingsResponse(BaseModel):
    notify_sound_enabled: bool
    notify_toast_enabled: bool
    notify_desktop_enabled: bool
    notify_call_sound_enabled: bool


class UsernameChangeRequest(BaseModel):
    username: str = Field(min_length=3, max_length=32)


class UsernameCheckResponse(BaseModel):
    available: bool
    reason: str | None = None
    message: str | None = None


class UsernameCooldownResponse(BaseModel):
    can_change: bool
    next_change_at: datetime | None = None


class PremiumUsernameItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    price_stars: int
    tier: str


class PurchaseUsernameRequest(BaseModel):
    catalog_id: UUID
