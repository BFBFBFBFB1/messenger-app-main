import uuid
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from fastapi import WebSocket

from app.models.conversation import ContentType, Message
from app.models.user import User
from app.schemas.conversation import ForwardedFrom, MessageResponse
from app.schemas.user import UserResponse
from app.ws.connection import manager


async def _next_seq(db: AsyncSession, conversation_id: UUID) -> int:
    result = await db.execute(
        select(func.coalesce(func.max(Message.seq), 0)).where(Message.conversation_id == conversation_id)
    )
    return (result.scalar() or 0) + 1


async def create_message(
    db: AsyncSession,
    conversation_id: UUID,
    sender_id: UUID,
    content: str | None = None,
    content_type: str = ContentType.TEXT.value,
    client_msg_id: str | None = None,
    file_url: str | None = None,
    forwarded_from_message_id: str | None = None,
    forwarded_from_conversation_id: UUID | None = None,
    forwarded_from_sender_name: str | None = None,
) -> Message:
    if not content and not file_url:
        raise ValueError("Message must have content or file_url")

    if client_msg_id:
        existing = await db.execute(
            select(Message).where(
                Message.conversation_id == conversation_id,
                Message.client_msg_id == client_msg_id,
            )
        )
        found = existing.scalar_one_or_none()
        if found:
            return found

    seq = await _next_seq(db, conversation_id)
    message = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation_id,
        sender_id=sender_id,
        content=content,
        content_type=content_type,
        file_url=file_url,
        seq=seq,
        client_msg_id=client_msg_id,
        forwarded_from_message_id=forwarded_from_message_id,
        forwarded_from_conversation_id=forwarded_from_conversation_id,
        forwarded_from_sender_name=forwarded_from_sender_name,
    )
    db.add(message)
    await db.commit()
    await db.refresh(message)
    return message


async def get_messages(
    db: AsyncSession,
    conversation_id: UUID,
    before_seq: int | None = None,
    limit: int = 50,
) -> list[Message]:
    query = (
        select(Message)
        .where(Message.conversation_id == conversation_id, Message.deleted_at.is_(None))
        .order_by(Message.seq.desc())
        .limit(limit)
    )
    if before_seq is not None:
        query = query.where(Message.seq < before_seq)

    result = await db.execute(query)
    messages = list(result.scalars().all())
    messages.reverse()
    return messages


async def get_messages_since(
    db: AsyncSession,
    conversation_id: UUID,
    since_seq: int,
    limit: int = 100,
) -> list[Message]:
    result = await db.execute(
        select(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.seq > since_seq,
            Message.deleted_at.is_(None),
        )
        .order_by(Message.seq.asc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def get_message_by_id(db: AsyncSession, message_id: str) -> Message | None:
    result = await db.execute(select(Message).where(Message.id == message_id))
    return result.scalar_one_or_none()


async def edit_message(
    db: AsyncSession,
    message_id: str,
    user_id: UUID,
    content: str,
) -> Message:
    msg = await get_message_by_id(db, message_id)
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    if msg.sender_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Can only edit own messages")
    if msg.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Message is deleted")
    if msg.content_type != ContentType.TEXT.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only text messages can be edited",
        )

    trimmed = content.strip()
    if not trimmed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Content cannot be empty")

    msg.content = trimmed
    msg.edited_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(msg)
    return msg


async def forward_message(
    db: AsyncSession,
    user: User,
    message_id: str,
    target_conversation_ids: list[UUID],
) -> list[MessageResponse]:
    from app.services.conversations import ensure_member

    source = await get_message_by_id(db, message_id)
    if not source:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    if source.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot forward deleted message")
    if source.content_type == ContentType.CALL.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot forward call messages")

    await ensure_member(db, source.conversation_id, user.id)

    original_sender = await db.get(User, source.sender_id)
    sender_name = original_sender.display_name if original_sender else "Unknown"

    results: list[MessageResponse] = []
    for target_id in target_conversation_ids:
        await ensure_member(db, target_id, user.id)
        msg = await create_message(
            db,
            target_id,
            user.id,
            content=source.content,
            content_type=source.content_type,
            file_url=source.file_url,
            client_msg_id=str(uuid.uuid4()),
            forwarded_from_message_id=source.id,
            forwarded_from_conversation_id=source.conversation_id,
            forwarded_from_sender_name=sender_name,
        )
        from app.services.conversations import get_conversation_member_ids

        member_ids = await get_conversation_member_ids(db, target_id)
        await broadcast_new_message(msg, user, member_ids)
        results.append(message_to_response(msg, user))

    return results


async def delete_message(db: AsyncSession, message_id: str, user_id: UUID) -> Message:
    msg = await get_message_by_id(db, message_id)
    if not msg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    if msg.sender_id != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Can only delete own messages")
    if msg.deleted_at is not None:
        return msg

    msg.deleted_at = datetime.now(UTC)
    msg.content = None
    await db.commit()
    await db.refresh(msg)
    return msg


def message_to_response(msg: Message, sender: User | None = None) -> MessageResponse:
    forwarded_from = None
    if msg.forwarded_from_message_id or msg.forwarded_from_sender_name:
        forwarded_from = ForwardedFrom(
            message_id=msg.forwarded_from_message_id,
            conversation_id=msg.forwarded_from_conversation_id,
            sender_name=msg.forwarded_from_sender_name,
        )
    return MessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        sender_id=msg.sender_id,
        sender=UserResponse.model_validate(sender) if sender else None,
        content=msg.content,
        content_type=msg.content_type,
        file_url=msg.file_url,
        seq=msg.seq,
        client_msg_id=msg.client_msg_id,
        edited_at=msg.edited_at,
        deleted_at=msg.deleted_at,
        forwarded_from=forwarded_from,
        created_at=msg.created_at,
    )


async def broadcast_new_message(
    msg: Message,
    sender: User,
    member_ids: list[UUID],
    exclude_ws: WebSocket | None = None,
) -> None:
    payload = {
        "type": "message",
        "message": message_to_response(msg, sender).model_dump(mode="json"),
    }
    await manager.broadcast_to_conversation(
        msg.conversation_id,
        payload,
        member_ids,
        exclude_ws=exclude_ws,
    )
