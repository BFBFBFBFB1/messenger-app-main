from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class IceServer(BaseModel):
    urls: str | list[str]
    username: str | None = None
    credential: str | None = None


class CallResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    conversation_id: UUID | None
    caller_id: UUID
    callee_id: UUID
    call_type: str
    status: str
    started_at: datetime
    answered_at: datetime | None
    ended_at: datetime | None
    duration_sec: int | None
    end_reason: str | None


class InstantCallCreate(BaseModel):
    call_type: str = Field(default="video", pattern="^(audio|video)$")


class InstantCallResponse(BaseModel):
    token: str
    call_type: str
    expires_at: datetime
    join_url_hint: str


class InstantCallPublicInfo(BaseModel):
    token: str
    call_type: str
    expires_at: datetime
    status: str
    participants_count: int
    is_expired: bool


class CallAvailabilityUpdate(BaseModel):
    call_availability: str | None = Field(default=None, pattern="^(everyone|contacts|nobody)$")
    do_not_disturb_until: datetime | None = None
