from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.user import UserResponse


class DirectChatCreate(BaseModel):
    user_id: UUID


class GroupChatCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    member_ids: list[UUID] = Field(min_length=1)


class MessageCreate(BaseModel):
    content: str | None = Field(default=None, max_length=10000)
    content_type: str = "text"
    client_msg_id: str | None = None
    file_url: str | None = None


class MessageUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=10000)


class AddMemberRequest(BaseModel):
    user_id: UUID


class MarkReadRequest(BaseModel):
    seq: int = Field(ge=0)


class ForwardMessageRequest(BaseModel):
    conversation_ids: list[UUID] = Field(min_length=1, max_length=20)


class PinMessageRequest(BaseModel):
    message_id: str


class ForwardedFrom(BaseModel):
    message_id: str | None = None
    conversation_id: UUID | None = None
    sender_name: str | None = None


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: UUID
    sender_id: UUID
    sender: UserResponse | None = None
    content: str | None
    content_type: str
    file_url: str | None
    seq: int
    client_msg_id: str | None
    edited_at: datetime | None = None
    deleted_at: datetime | None = None
    forwarded_from: ForwardedFrom | None = None
    created_at: datetime


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    type: str
    name: str | None
    avatar_url: str | None
    created_at: datetime
    members: list[UserResponse] = []
    last_message: MessageResponse | None = None
    unread_count: int = 0


class ConversationListItem(BaseModel):
    id: UUID
    type: str
    title: str
    avatar_url: str | None
    other_user: UserResponse | None = None
    last_message: MessageResponse | None = None
    unread_count: int = 0
    is_archived: bool = False
    updated_at: datetime
