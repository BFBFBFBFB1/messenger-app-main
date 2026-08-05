from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.conversation import (
    AddMemberRequest,
    ConversationListItem,
    ConversationResponse,
    DirectChatCreate,
    GroupChatCreate,
    MarkReadRequest,
    MessageCreate,
    MessageResponse,
    PinMessageRequest,
)
from app.services.conversations import (
    add_group_member,
    archive_conversation,
    create_direct_chat,
    create_group_chat,
    ensure_member,
    get_conversation_detail,
    get_conversation_member_ids,
    get_or_create_saved_chat,
    list_user_conversations,
    remove_group_member,
    unarchive_conversation,
)
from app.services.messages import broadcast_new_message, create_message, get_messages, message_to_response
from app.services.pins import list_pinned_messages, pin_message, unpin_message
from app.services.read_receipts import mark_conversation_read

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("", response_model=list[ConversationListItem])
async def list_conversations(
    include_archived: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await list_user_conversations(db, current_user.id, include_archived)


@router.get("/saved", response_model=ConversationResponse)
async def get_saved_chat(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    conv = await get_or_create_saved_chat(db, current_user)
    return await get_conversation_detail(db, conv.id, current_user.id)


@router.post("/direct", response_model=ConversationResponse)
async def start_direct_chat(
    data: DirectChatCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    conv = await create_direct_chat(db, current_user, data.user_id)
    return await get_conversation_detail(db, conv.id, current_user.id)


@router.post("/group", response_model=ConversationResponse)
async def start_group_chat(
    data: GroupChatCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    conv = await create_group_chat(db, current_user, data.name, data.member_ids)
    return await get_conversation_detail(db, conv.id, current_user.id)


@router.get("/{conversation_id}", response_model=ConversationResponse)
async def get_conversation(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_conversation_detail(db, conversation_id, current_user.id)


@router.get("/{conversation_id}/messages", response_model=list[MessageResponse])
async def list_messages(
    conversation_id: UUID,
    before_seq: int | None = Query(default=None),
    since_seq: int | None = Query(default=None),
    limit: int = Query(default=50, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await ensure_member(db, conversation_id, current_user.id)

    if since_seq is not None:
        from app.services.messages import get_messages_since

        messages = await get_messages_since(db, conversation_id, since_seq, limit)
    else:
        messages = await get_messages(db, conversation_id, before_seq, limit)

    if not messages:
        return []

    sender_ids = {m.sender_id for m in messages}
    users_result = await db.execute(select(User).where(User.id.in_(sender_ids)))
    users = {u.id: u for u in users_result.scalars().all()}

    return [message_to_response(m, users.get(m.sender_id)) for m in messages]


@router.post("/{conversation_id}/messages", response_model=MessageResponse)
async def send_message_rest(
    conversation_id: UUID,
    data: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await ensure_member(db, conversation_id, current_user.id)
    if not data.content and not data.file_url:
        raise HTTPException(status_code=400, detail="content or file_url required")
    msg = await create_message(
        db,
        conversation_id,
        current_user.id,
        data.content,
        data.content_type,
        data.client_msg_id,
        data.file_url,
    )
    member_ids = await get_conversation_member_ids(db, conversation_id)
    await broadcast_new_message(msg, current_user, member_ids)
    return message_to_response(msg, current_user)


@router.post("/{conversation_id}/members", response_model=ConversationResponse)
async def add_member(
    conversation_id: UUID,
    data: AddMemberRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await add_group_member(db, conversation_id, current_user.id, data.user_id)


@router.delete("/{conversation_id}/members/{user_id}")
async def remove_member(
    conversation_id: UUID,
    user_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await remove_group_member(db, conversation_id, current_user.id, user_id)
    if result is None:
        return {"message": "left"}
    return result


@router.post("/{conversation_id}/archive")
async def archive_chat(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await archive_conversation(db, conversation_id, current_user.id)
    return {"conversation_id": str(conversation_id), "is_archived": True}


@router.post("/{conversation_id}/unarchive")
async def unarchive_chat(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await unarchive_conversation(db, conversation_id, current_user.id)
    return {"conversation_id": str(conversation_id), "is_archived": False}


@router.get("/{conversation_id}/pins", response_model=list[MessageResponse])
async def get_pins(
    conversation_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await list_pinned_messages(db, conversation_id, current_user.id)


@router.post("/{conversation_id}/pins", response_model=MessageResponse)
async def add_pin(
    conversation_id: UUID,
    data: PinMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await pin_message(db, conversation_id, current_user.id, data.message_id)


@router.delete("/{conversation_id}/pins/{message_id}")
async def remove_pin(
    conversation_id: UUID,
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await unpin_message(db, conversation_id, current_user.id, message_id)
    return {"message_id": message_id, "conversation_id": str(conversation_id)}


@router.post("/{conversation_id}/read")
async def mark_read(
    conversation_id: UUID,
    data: MarkReadRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await ensure_member(db, conversation_id, current_user.id)
    new_seq = await mark_conversation_read(db, conversation_id, current_user.id, data.seq)
    return {"conversation_id": str(conversation_id), "seq": new_seq}
