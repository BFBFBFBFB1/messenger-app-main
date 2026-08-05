import uuid
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.conversation import (
    Conversation,
    ConversationMember,
    ConversationType,
    DirectChatPair,
    MemberRole,
    Message,
    SavedChat,
)
from app.models.user import User
from app.schemas.conversation import (
    ConversationListItem,
    ConversationResponse,
    MessageResponse,
)
from app.schemas.user import UserResponse
from app.services.messages import get_messages, message_to_response


def _sorted_pair(a: UUID, b: UUID) -> tuple[UUID, UUID]:
    return (a, b) if str(a) < str(b) else (b, a)


async def _get_member(db: AsyncSession, conversation_id: UUID, user_id: UUID) -> ConversationMember | None:
    result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
    )
    return result.scalar_one_or_none()


async def ensure_member(db: AsyncSession, conversation_id: UUID, user_id: UUID) -> ConversationMember:
    member = await _get_member(db, conversation_id, user_id)
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this conversation")
    return member


async def create_direct_chat(db: AsyncSession, current_user: User, other_user_id: UUID) -> Conversation:
    if current_user.id == other_user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot chat with yourself")

    other = await db.get(User, other_user_id)
    if not other:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user_a, user_b = _sorted_pair(current_user.id, other_user_id)
    existing = await db.execute(
        select(DirectChatPair).where(
            DirectChatPair.user_a_id == user_a,
            DirectChatPair.user_b_id == user_b,
        )
    )
    pair = existing.scalar_one_or_none()
    if pair:
        conv = await db.get(Conversation, pair.conversation_id)
        if conv:
            return conv

    conversation = Conversation(
        type=ConversationType.DIRECT.value,
        created_by=current_user.id,
    )
    db.add(conversation)
    await db.flush()

    db.add(ConversationMember(conversation_id=conversation.id, user_id=current_user.id, role=MemberRole.MEMBER.value))
    db.add(ConversationMember(conversation_id=conversation.id, user_id=other_user_id, role=MemberRole.MEMBER.value))
    db.add(DirectChatPair(user_a_id=user_a, user_b_id=user_b, conversation_id=conversation.id))
    await db.commit()
    await db.refresh(conversation)
    return conversation


async def create_group_chat(
    db: AsyncSession, current_user: User, name: str, member_ids: list[UUID]
) -> Conversation:
    unique_ids = set(member_ids)
    unique_ids.discard(current_user.id)

    if not unique_ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Need at least one other member")

    users_result = await db.execute(select(User).where(User.id.in_(unique_ids)))
    users = list(users_result.scalars().all())
    if len(users) != len(unique_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Some users not found")

    conversation = Conversation(
        type=ConversationType.GROUP.value,
        name=name,
        created_by=current_user.id,
    )
    db.add(conversation)
    await db.flush()

    db.add(
        ConversationMember(
            conversation_id=conversation.id, user_id=current_user.id, role=MemberRole.OWNER.value
        )
    )
    for uid in unique_ids:
        db.add(
            ConversationMember(
                conversation_id=conversation.id, user_id=uid, role=MemberRole.MEMBER.value
            )
        )
    await db.commit()
    await db.refresh(conversation)
    return conversation


async def _load_members(db: AsyncSession, conversation_id: UUID) -> list[User]:
    result = await db.execute(
        select(User)
        .join(ConversationMember, ConversationMember.user_id == User.id)
        .where(ConversationMember.conversation_id == conversation_id)
    )
    return list(result.scalars().all())


async def _last_message(db: AsyncSession, conversation_id: UUID) -> Message | None:
    result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id, Message.deleted_at.is_(None))
        .order_by(Message.seq.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def _unread_count(db: AsyncSession, conversation_id: UUID, last_read_seq: int) -> int:
    result = await db.execute(
        select(func.count(Message.id)).where(
            Message.conversation_id == conversation_id,
            Message.seq > last_read_seq,
            Message.deleted_at.is_(None),
        )
    )
    return result.scalar() or 0


def _message_to_response(msg: Message, sender: User | None = None) -> MessageResponse:
    return message_to_response(msg, sender)


async def get_or_create_saved_chat(db: AsyncSession, user: User) -> Conversation:
    result = await db.execute(select(SavedChat).where(SavedChat.user_id == user.id))
    saved = result.scalar_one_or_none()
    if saved:
        conv = await db.get(Conversation, saved.conversation_id)
        if conv:
            return conv

    conversation = Conversation(
        type=ConversationType.SAVED.value,
        created_by=user.id,
    )
    db.add(conversation)
    await db.flush()

    db.add(
        ConversationMember(
            conversation_id=conversation.id,
            user_id=user.id,
            role=MemberRole.OWNER.value,
        )
    )
    db.add(SavedChat(user_id=user.id, conversation_id=conversation.id))
    await db.commit()
    await db.refresh(conversation)
    return conversation


async def ensure_saved_chats_for_users(db: AsyncSession) -> None:
    """Backfill saved chats for users without one."""
    from app.models.user import User as UserModel

    users_result = await db.execute(select(UserModel.id))
    user_ids = list(users_result.scalars().all())
    for uid in user_ids:
        existing = await db.execute(select(SavedChat).where(SavedChat.user_id == uid))
        if not existing.scalar_one_or_none():
            user = await db.get(UserModel, uid)
            if user:
                await get_or_create_saved_chat(db, user)


async def archive_conversation(db: AsyncSession, conversation_id: UUID, user_id: UUID) -> None:
    conv = await db.get(Conversation, conversation_id)
    if conv and conv.type == ConversationType.SAVED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot archive saved chat",
        )
    member = await ensure_member(db, conversation_id, user_id)
    member.is_archived = True
    member.archived_at = datetime.now(UTC)
    await db.commit()


async def unarchive_conversation(db: AsyncSession, conversation_id: UUID, user_id: UUID) -> None:
    member = await ensure_member(db, conversation_id, user_id)
    member.is_archived = False
    member.archived_at = None
    await db.commit()


async def list_user_conversations(
    db: AsyncSession, user_id: UUID, include_archived: bool = False
) -> list[ConversationListItem]:
    user = await db.get(User, user_id)
    if not user:
        return []
    await get_or_create_saved_chat(db, user)

    query = (
        select(Conversation, ConversationMember)
        .join(ConversationMember, ConversationMember.conversation_id == Conversation.id)
        .where(ConversationMember.user_id == user_id)
    )
    if not include_archived:
        query = query.where(ConversationMember.is_archived.is_(False))
    else:
        query = query.where(ConversationMember.is_archived.is_(True))

    result = await db.execute(query.order_by(Conversation.created_at.desc()))
    rows = result.all()

    items: list[ConversationListItem] = []
    for conv, membership in rows:
        members = await _load_members(db, conv.id)
        last_msg = await _last_message(db, conv.id)
        unread = await _unread_count(db, conv.id, membership.last_read_seq)

        sender = None
        if last_msg:
            sender = next((m for m in members if m.id == last_msg.sender_id), None)

        other_user = None
        title = conv.name or "Чат"
        if conv.type == ConversationType.SAVED.value:
            title = "Избранное"
        elif conv.type == ConversationType.DIRECT.value:
            other = next((m for m in members if m.id != user_id), None)
            if other:
                other_user = UserResponse.model_validate(other)
                title = other.display_name

        updated_at = last_msg.created_at if last_msg else conv.created_at

        items.append(
            ConversationListItem(
                id=conv.id,
                type=conv.type,
                title=title,
                avatar_url=conv.avatar_url or (other_user.avatar_url if other_user else None),
                other_user=other_user,
                last_message=_message_to_response(last_msg, sender) if last_msg else None,
                unread_count=unread,
                is_archived=membership.is_archived,
                updated_at=updated_at,
            )
        )

    items.sort(
        key=lambda x: (
            0 if x.type == ConversationType.SAVED.value else 1,
            -x.updated_at.timestamp(),
        )
    )
    return items


async def get_conversation_detail(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> ConversationResponse:
    await ensure_member(db, conversation_id, user_id)
    conv = await db.get(Conversation, conversation_id)
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    members = await _load_members(db, conversation_id)
    membership = await _get_member(db, conversation_id, user_id)
    last_msg = await _last_message(db, conversation_id)
    unread = await _unread_count(db, conversation_id, membership.last_read_seq if membership else 0)

    sender = None
    if last_msg:
        sender = next((m for m in members if m.id == last_msg.sender_id), None)

    return ConversationResponse(
        id=conv.id,
        type=conv.type,
        name=conv.name,
        avatar_url=conv.avatar_url,
        created_at=conv.created_at,
        members=[UserResponse.model_validate(m) for m in members],
        last_message=_message_to_response(last_msg, sender) if last_msg else None,
        unread_count=unread,
    )


async def get_conversation_member_ids(db: AsyncSession, conversation_id: UUID) -> list[UUID]:
    result = await db.execute(
        select(ConversationMember.user_id).where(ConversationMember.conversation_id == conversation_id)
    )
    return list(result.scalars().all())


async def _get_member_role(db: AsyncSession, conversation_id: UUID, user_id: UUID) -> str | None:
    member = await _get_member(db, conversation_id, user_id)
    return member.role if member else None


def _can_manage_members(role: str) -> bool:
    return role in (MemberRole.OWNER.value, MemberRole.ADMIN.value)


async def add_group_member(
    db: AsyncSession, conversation_id: UUID, actor_id: UUID, new_user_id: UUID
) -> ConversationResponse:
    conv = await db.get(Conversation, conversation_id)
    if not conv or conv.type != ConversationType.GROUP.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Not a group chat")

    actor_role = await _get_member_role(db, conversation_id, actor_id)
    if not actor_role or not _can_manage_members(actor_role):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admin can add members")

    if await _get_member(db, conversation_id, new_user_id):
        return await get_conversation_detail(db, conversation_id, actor_id)

    new_user = await db.get(User, new_user_id)
    if not new_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    db.add(
        ConversationMember(
            conversation_id=conversation_id,
            user_id=new_user_id,
            role=MemberRole.MEMBER.value,
        )
    )
    await db.commit()
    return await get_conversation_detail(db, conversation_id, actor_id)


async def remove_group_member(
    db: AsyncSession, conversation_id: UUID, actor_id: UUID, remove_user_id: UUID
) -> ConversationResponse | None:
    conv = await db.get(Conversation, conversation_id)
    if not conv or conv.type != ConversationType.GROUP.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Not a group chat")

    actor_role = await _get_member_role(db, conversation_id, actor_id)
    remove_role = await _get_member_role(db, conversation_id, remove_user_id)

    if not remove_role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not in group")

    if actor_id != remove_user_id:
        if not actor_role or not _can_manage_members(actor_role):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only admin can remove members")
        if remove_role == MemberRole.OWNER.value:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot remove group owner")

    member = await _get_member(db, conversation_id, remove_user_id)
    if member:
        await db.delete(member)
        await db.commit()

    if actor_id == remove_user_id:
        return None

    return await get_conversation_detail(db, conversation_id, actor_id)
