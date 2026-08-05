from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import Message, PinnedMessage
from app.models.user import User
from app.schemas.conversation import MessageResponse
from app.services.conversations import ensure_member
from app.services.messages import get_message_by_id, message_to_response
from app.ws.connection import manager

MAX_PINS_PER_CONVERSATION = 5


async def list_pinned_messages(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> list[MessageResponse]:
    await ensure_member(db, conversation_id, user_id)
    result = await db.execute(
        select(PinnedMessage, Message)
        .join(Message, Message.id == PinnedMessage.message_id)
        .where(
            PinnedMessage.conversation_id == conversation_id,
            Message.deleted_at.is_(None),
        )
        .order_by(PinnedMessage.pinned_at.desc())
    )
    rows = result.all()
    sender_ids = {msg.sender_id for _, msg in rows}
    users_result = await db.execute(select(User).where(User.id.in_(sender_ids)))
    users = {u.id: u for u in users_result.scalars().all()}

    return [message_to_response(msg, users.get(msg.sender_id)) for _, msg in rows]


async def pin_message(
    db: AsyncSession, conversation_id: UUID, user_id: UUID, message_id: str
) -> MessageResponse:
    await ensure_member(db, conversation_id, user_id)
    msg = await get_message_by_id(db, message_id)
    if not msg or msg.conversation_id != conversation_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    if msg.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot pin deleted message")

    existing = await db.execute(
        select(PinnedMessage).where(
            PinnedMessage.conversation_id == conversation_id,
            PinnedMessage.message_id == message_id,
        )
    )
    if existing.scalar_one_or_none():
        sender = await db.get(User, msg.sender_id)
        return message_to_response(msg, sender)

    count_result = await db.execute(
        select(func.count()).select_from(PinnedMessage).where(
            PinnedMessage.conversation_id == conversation_id
        )
    )
    if (count_result.scalar() or 0) >= MAX_PINS_PER_CONVERSATION:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {MAX_PINS_PER_CONVERSATION} pinned messages per chat",
        )

    db.add(
        PinnedMessage(
            conversation_id=conversation_id,
            message_id=message_id,
            pinned_by=user_id,
        )
    )
    await db.commit()

    sender = await db.get(User, msg.sender_id)
    response = message_to_response(msg, sender)

    from app.services.conversations import get_conversation_member_ids

    member_ids = await get_conversation_member_ids(db, conversation_id)
    await manager.broadcast_to_conversation(
        conversation_id,
        {"type": "message_pinned", "conversation_id": str(conversation_id), "message": response.model_dump(mode="json")},
        member_ids,
    )
    return response


async def unpin_message(
    db: AsyncSession, conversation_id: UUID, user_id: UUID, message_id: str
) -> None:
    await ensure_member(db, conversation_id, user_id)
    result = await db.execute(
        select(PinnedMessage).where(
            PinnedMessage.conversation_id == conversation_id,
            PinnedMessage.message_id == message_id,
        )
    )
    pin = result.scalar_one_or_none()
    if not pin:
        return

    await db.delete(pin)
    await db.commit()

    from app.services.conversations import get_conversation_member_ids

    member_ids = await get_conversation_member_ids(db, conversation_id)
    await manager.broadcast_to_conversation(
        conversation_id,
        {
            "type": "message_unpinned",
            "conversation_id": str(conversation_id),
            "message_id": message_id,
        },
        member_ids,
    )
