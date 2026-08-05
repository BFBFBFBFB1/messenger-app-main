import json
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.call import Call, CallStatus, CallType, InstantCallRoom
from app.models.conversation import ContentType, Conversation, ConversationType, DirectChatPair
from app.models.user import CallAvailability, User
from app.schemas.call import CallResponse, IceServer, InstantCallPublicInfo, InstantCallResponse
from app.services.conversations import create_direct_chat, get_conversation_member_ids
from app.services.messages import broadcast_new_message, create_message


def get_ice_servers() -> list[IceServer]:
    servers: list[IceServer] = [IceServer(urls=url) for url in settings.stun_urls]
    if settings.turn_url:
        servers.append(
            IceServer(
                urls=settings.turn_url,
                username=settings.turn_username or None,
                credential=settings.turn_credential or None,
            )
        )
    return servers


async def get_direct_chat_peer(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> tuple[Conversation, UUID]:
    conv = await db.get(Conversation, conversation_id)
    if not conv or conv.type != ConversationType.DIRECT.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Calls only in direct chats")

    member_ids = await get_conversation_member_ids(db, conversation_id)
    if len(member_ids) != 2:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Direct chat must have 2 members")
    if user_id not in member_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this conversation")

    peer_id = next(uid for uid in member_ids if uid != user_id)
    return conv, peer_id


async def _is_contact(db: AsyncSession, user_id: UUID, other_id: UUID) -> bool:
    user_a, user_b = (user_id, other_id) if str(user_id) < str(other_id) else (other_id, user_id)
    result = await db.execute(
        select(DirectChatPair).where(
            DirectChatPair.user_a_id == user_a,
            DirectChatPair.user_b_id == user_b,
        )
    )
    return result.scalar_one_or_none() is not None


def _is_dnd_active(user: User) -> bool:
    if user.do_not_disturb_until is None:
        return False
    dnd = user.do_not_disturb_until
    if dnd.tzinfo is None:
        dnd = dnd.replace(tzinfo=UTC)
    return dnd > datetime.now(UTC)


async def can_receive_call(db: AsyncSession, callee: User, caller_id: UUID) -> bool:
    if _is_dnd_active(callee):
        return False
    if callee.call_availability == CallAvailability.NOBODY.value:
        return False
    if callee.call_availability == CallAvailability.CONTACTS.value:
        return await _is_contact(db, callee.id, caller_id)
    return True


async def get_active_call_for_pair(db: AsyncSession, user_a: UUID, user_b: UUID) -> Call | None:
    result = await db.execute(
        select(Call).where(
            Call.status.in_([CallStatus.RINGING.value, CallStatus.ACTIVE.value]),
            or_(
                (Call.caller_id == user_a) & (Call.callee_id == user_b),
                (Call.caller_id == user_b) & (Call.callee_id == user_a),
            ),
        )
    )
    return result.scalar_one_or_none()


async def create_call_record(
    db: AsyncSession,
    caller_id: UUID,
    callee_id: UUID,
    call_type: str,
    conversation_id: UUID | None = None,
    instant_token: str | None = None,
) -> Call:
    if call_type not in (CallType.AUDIO.value, CallType.VIDEO.value):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid call_type")

    existing = await get_active_call_for_pair(db, caller_id, callee_id)
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Active call already exists")

    call = Call(
        id=uuid.uuid4(),
        conversation_id=conversation_id,
        caller_id=caller_id,
        callee_id=callee_id,
        call_type=call_type,
        status=CallStatus.RINGING.value,
        instant_token=instant_token,
    )
    db.add(call)
    await db.commit()
    await db.refresh(call)
    return call


async def mark_call_active(db: AsyncSession, call: Call) -> Call:
    call.status = CallStatus.ACTIVE.value
    call.answered_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(call)
    return call


def _call_duration_sec(call: Call) -> int | None:
    if call.answered_at and call.ended_at:
        answered = call.answered_at if call.answered_at.tzinfo else call.answered_at.replace(tzinfo=UTC)
        ended = call.ended_at if call.ended_at.tzinfo else call.ended_at.replace(tzinfo=UTC)
        return max(0, int((ended - answered).total_seconds()))
    return None


async def finalize_call(
    db: AsyncSession,
    call: Call,
    status_value: str,
    end_reason: str | None = None,
    *,
    broadcast: bool = True,
) -> Call:
    if call.status in (
        CallStatus.ENDED.value,
        CallStatus.MISSED.value,
        CallStatus.REJECTED.value,
        CallStatus.BUSY.value,
    ):
        return call

    call.status = status_value
    call.end_reason = end_reason
    call.ended_at = datetime.now(UTC)
    call.duration_sec = _call_duration_sec(call)
    await db.commit()
    await db.refresh(call)

    if broadcast and call.conversation_id:
        await create_call_system_message(db, call)

    return call


async def create_call_system_message(db: AsyncSession, call: Call) -> None:
    if not call.conversation_id:
        return

    payload = {
        "call_id": str(call.id),
        "status": call.status,
        "call_type": call.call_type,
        "duration": call.duration_sec or 0,
        "caller_id": str(call.caller_id),
        "callee_id": str(call.callee_id),
    }
    sender_id = call.caller_id if call.status == CallStatus.MISSED.value else call.caller_id
    if call.status in (CallStatus.REJECTED.value, CallStatus.BUSY.value):
        sender_id = call.callee_id

    msg = await create_message(
        db,
        call.conversation_id,
        sender_id,
        json.dumps(payload),
        ContentType.CALL.value,
    )
    sender = await db.get(User, sender_id)
    if sender:
        member_ids = await get_conversation_member_ids(db, call.conversation_id)
        await broadcast_new_message(msg, sender, member_ids)


async def get_call_history(
    db: AsyncSession,
    conversation_id: UUID,
    user_id: UUID,
    limit: int = 50,
) -> list[CallResponse]:
    from app.services.conversations import ensure_member

    await ensure_member(db, conversation_id, user_id)
    result = await db.execute(
        select(Call)
        .where(Call.conversation_id == conversation_id)
        .order_by(Call.started_at.desc())
        .limit(limit)
    )
    return [CallResponse.model_validate(c) for c in result.scalars().all()]


async def get_call_by_id(db: AsyncSession, call_id: UUID) -> Call | None:
    return await db.get(Call, call_id)


async def create_instant_call_room(
    db: AsyncSession,
    user: User,
    call_type: str,
) -> InstantCallResponse:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(hours=24)
    room = InstantCallRoom(
        token=token,
        created_by=user.id,
        call_type=call_type,
        expires_at=expires_at,
    )
    db.add(room)
    await db.commit()
    return InstantCallResponse(
        token=token,
        call_type=call_type,
        expires_at=expires_at,
        join_url_hint=f"/call/join/{token}",
    )


async def get_instant_room_public(db: AsyncSession, token: str) -> InstantCallPublicInfo:
    room = await db.get(InstantCallRoom, token)
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

    now = datetime.now(UTC)
    expires = room.expires_at if room.expires_at.tzinfo else room.expires_at.replace(tzinfo=UTC)
    is_expired = expires <= now
    participants = sum(1 for pid in (room.peer_a_id, room.peer_b_id) if pid is not None)

    if room.call_id:
        status_label = "in_call"
    elif participants >= 2:
        status_label = "ready"
    elif participants == 1:
        status_label = "waiting"
    else:
        status_label = "open"

    if is_expired:
        status_label = "expired"

    return InstantCallPublicInfo(
        token=room.token,
        call_type=room.call_type,
        expires_at=room.expires_at,
        status=status_label,
        participants_count=participants,
        is_expired=is_expired,
    )


async def join_instant_room(
    db: AsyncSession,
    token: str,
    user: User,
) -> tuple[InstantCallRoom, Call | None, UUID | None]:
    room = await db.get(InstantCallRoom, token)
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

    expires = room.expires_at if room.expires_at.tzinfo else room.expires_at.replace(tzinfo=UTC)
    if expires <= datetime.now(UTC):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Room expired")

    if room.call_id:
        call = await db.get(Call, room.call_id)
        return room, call, room.conversation_id

    if room.peer_a_id is None:
        room.peer_a_id = user.id
        await db.commit()
        await db.refresh(room)
        return room, None, None

    if room.peer_a_id == user.id:
        return room, None, room.conversation_id

    if room.peer_b_id is None:
        room.peer_b_id = user.id
        conv = await create_direct_chat(db, await db.get(User, room.peer_a_id), user.id)
        room.conversation_id = conv.id
        call = await create_call_record(
            db,
            caller_id=room.peer_a_id,
            callee_id=user.id,
            call_type=room.call_type,
            conversation_id=conv.id,
            instant_token=token,
        )
        room.call_id = call.id
        await db.commit()
        await db.refresh(room)
        return room, call, conv.id

    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Room is full")


def call_to_response(call: Call) -> CallResponse:
    return CallResponse.model_validate(call)


def active_session_count() -> int:
    from app.ws.calls import call_session_manager

    return call_session_manager.active_count()
