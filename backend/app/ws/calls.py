import asyncio
import logging
from dataclasses import dataclass, field
from uuid import UUID

from fastapi import HTTPException, WebSocket
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.call import Call, CallStatus
from app.models.user import User
from app.services.calls import (
    can_receive_call,
    create_call_record,
    finalize_call,
    get_call_by_id,
    get_direct_chat_peer,
    join_instant_room,
    mark_call_active,
)
from app.ws.connection import manager

logger = logging.getLogger(__name__)


def _error_message(exc: Exception) -> str:
    if isinstance(exc, HTTPException):
        detail = exc.detail
        if isinstance(detail, str):
            return detail
        return str(detail)
    return str(exc)


CALL_EVENT_TYPES = frozenset(
    {
        "call_invite",
        "call_accept",
        "call_reject",
        "call_busy",
        "call_offer",
        "call_answer",
        "call_ice_candidate",
        "call_end",
        "instant_call_join",
    }
)


@dataclass
class ActiveCallSession:
    call_id: UUID
    caller_id: UUID
    callee_id: UUID
    conversation_id: UUID | None
    timeout_task: asyncio.Task | None = field(default=None, repr=False)


class CallSessionManager:
    def __init__(self) -> None:
        self.sessions: dict[UUID, ActiveCallSession] = {}

    def active_count(self) -> int:
        return len(self.sessions)

    def get_session(self, call_id: UUID) -> ActiveCallSession | None:
        return self.sessions.get(call_id)

    def register(self, call: Call) -> ActiveCallSession:
        session = ActiveCallSession(
            call_id=call.id,
            caller_id=call.caller_id,
            callee_id=call.callee_id,
            conversation_id=call.conversation_id,
        )
        self.sessions[call.id] = session
        return session

    def unregister(self, call_id: UUID) -> None:
        session = self.sessions.pop(call_id, None)
        if session and session.timeout_task and not session.timeout_task.done():
            session.timeout_task.cancel()

    async def schedule_ring_timeout(self, call_id: UUID, db_factory) -> None:
        async def _timeout():
            try:
                await asyncio.sleep(settings.call_ring_timeout_sec)
                session = self.sessions.get(call_id)
                if not session:
                    return
                async with db_factory() as db:
                    call = await get_call_by_id(db, call_id)
                    if call and call.status == CallStatus.RINGING.value:
                        await finalize_call(db, call, CallStatus.MISSED.value, "timeout")
                        self.unregister(call_id)
                        payload = {
                            "type": "call_ended",
                            "call_id": str(call_id),
                            "reason": "timeout",
                            "status": CallStatus.MISSED.value,
                            "duration_sec": 0,
                        }
                        await manager.send_to_user(session.caller_id, payload)
                        await manager.send_to_user(session.callee_id, payload)
            except asyncio.CancelledError:
                pass
            except Exception:
                logger.exception("Ring timeout failed for call %s", call_id)

        session = self.sessions.get(call_id)
        if session:
            session.timeout_task = asyncio.create_task(_timeout())

    def cancel_timeout(self, call_id: UUID) -> None:
        session = self.sessions.get(call_id)
        if session and session.timeout_task and not session.timeout_task.done():
            session.timeout_task.cancel()
            session.timeout_task = None

    async def end_user_calls(self, user_id: UUID, db: AsyncSession, reason: str = "disconnect") -> None:
        for call_id, session in list(self.sessions.items()):
            if user_id not in (session.caller_id, session.callee_id):
                continue
            call = await get_call_by_id(db, call_id)
            if not call:
                self.unregister(call_id)
                continue
            if call.status not in (CallStatus.RINGING.value, CallStatus.ACTIVE.value):
                self.unregister(call_id)
                continue

            if call.status == CallStatus.RINGING.value:
                if user_id == session.caller_id:
                    status_value = CallStatus.ENDED.value
                else:
                    status_value = CallStatus.MISSED.value
            else:
                status_value = CallStatus.ENDED.value

            await finalize_call(db, call, status_value, reason)
            self.cancel_timeout(call_id)
            self.unregister(call_id)
            payload = {
                "type": "call_ended",
                "call_id": str(call_id),
                "reason": reason,
                "status": status_value,
                "duration_sec": call.duration_sec or 0,
            }
            other_id = session.callee_id if user_id == session.caller_id else session.caller_id
            await manager.send_to_user(other_id, payload)


call_session_manager = CallSessionManager()


async def _get_peer_id(call: Call, user_id: UUID) -> UUID | None:
    if call.caller_id == user_id:
        return call.callee_id
    if call.callee_id == user_id:
        return call.caller_id
    return None


async def _relay_to_peer(
    call: Call,
    user_id: UUID,
    payload: dict,
    exclude_ws: WebSocket | None = None,
) -> bool:
    peer_id = await _get_peer_id(call, user_id)
    if not peer_id:
        return False
    return await manager.send_to_user(peer_id, payload, exclude_ws=exclude_ws)


async def handle_call_event(
    event: dict,
    user: User,
    websocket: WebSocket,
    db: AsyncSession,
    db_factory,
) -> bool:
    event_type = event.get("type")
    if event_type not in CALL_EVENT_TYPES:
        return False

    if event_type == "instant_call_join":
        token = event.get("token")
        if not token:
            await manager.send_json(websocket, {"type": "error", "message": "Missing token"})
            return True
        try:
            room, call, conversation_id = await join_instant_room(db, token, user)
            if call is None:
                await manager.send_json(
                    websocket,
                    {
                        "type": "instant_call_waiting",
                        "token": token,
                        "participants_count": 1 if room.peer_b_id is None else 2,
                    },
                )
                return True

            call_session_manager.register(call)
            await call_session_manager.schedule_ring_timeout(call.id, db_factory)
            callee = await db.get(User, call.callee_id)
            caller = await db.get(User, call.caller_id)

            await manager.send_json(
                websocket,
                {
                    "type": "call_ringing",
                    "call_id": str(call.id),
                    "conversation_id": str(conversation_id) if conversation_id else None,
                    "call_type": call.call_type,
                },
            )
            await manager.send_to_user(
                call.callee_id,
                {
                    "type": "call_incoming",
                    "call_id": str(call.id),
                    "caller_id": str(call.caller_id),
                    "caller_name": caller.display_name if caller else None,
                    "conversation_id": str(conversation_id) if conversation_id else None,
                    "call_type": call.call_type,
                    "instant_token": token,
                },
            )
        except Exception as e:
            await manager.send_json(websocket, {"type": "error", "message": _error_message(e)})
        return True

    if event_type == "call_invite":
        conv_id_raw = event.get("conversation_id")
        call_type = event.get("call_type", "audio")
        if not conv_id_raw:
            await manager.send_json(websocket, {"type": "error", "message": "Missing conversation_id"})
            return True
        try:
            conv_uuid = UUID(conv_id_raw)
            _, peer_id = await get_direct_chat_peer(db, conv_uuid, user.id)
            callee = await db.get(User, peer_id)
            if not callee:
                await manager.send_json(websocket, {"type": "error", "message": "Callee not found"})
                return True

            if not await can_receive_call(db, callee, user.id):
                await manager.send_json(
                    websocket,
                    {"type": "call_busy", "call_id": None, "reason": "unavailable"},
                )
                return True

            if not manager.is_user_online(peer_id):
                await manager.send_json(
                    websocket,
                    {"type": "call_busy", "call_id": None, "reason": "offline"},
                )
                return True

            call = await create_call_record(db, user.id, peer_id, call_type, conv_uuid)
            call_session_manager.register(call)
            await call_session_manager.schedule_ring_timeout(call.id, db_factory)

            await manager.send_json(
                websocket,
                {
                    "type": "call_ringing",
                    "call_id": str(call.id),
                    "conversation_id": str(conv_uuid),
                    "call_type": call.call_type,
                },
            )
            delivered = await manager.send_to_user(
                peer_id,
                {
                    "type": "call_incoming",
                    "call_id": str(call.id),
                    "caller_id": str(user.id),
                    "caller_name": user.display_name,
                    "conversation_id": str(conv_uuid),
                    "call_type": call.call_type,
                },
            )
            if not delivered:
                await finalize_call(db, call, CallStatus.MISSED.value, "offline")
                call_session_manager.unregister(call.id)
                await manager.send_json(
                    websocket,
                    {"type": "call_ended", "call_id": str(call.id), "reason": "offline", "status": "missed"},
                )
        except Exception as e:
            await manager.send_json(websocket, {"type": "error", "message": _error_message(e)})
        return True

    call_id_raw = event.get("call_id")
    if not call_id_raw:
        await manager.send_json(websocket, {"type": "error", "message": "Missing call_id"})
        return True

    try:
        call_id = UUID(call_id_raw)
    except ValueError:
        await manager.send_json(websocket, {"type": "error", "message": "Invalid call_id"})
        return True

    call = await get_call_by_id(db, call_id)
    if not call:
        await manager.send_json(websocket, {"type": "error", "message": "Call not found"})
        return True

    if user.id not in (call.caller_id, call.callee_id):
        await manager.send_json(websocket, {"type": "error", "message": "Not a participant"})
        return True

    if event_type == "call_accept":
        if call.status != CallStatus.RINGING.value:
            await manager.send_json(websocket, {"type": "error", "message": "Call not ringing"})
            return True
        if user.id != call.callee_id:
            await manager.send_json(websocket, {"type": "error", "message": "Only callee can accept"})
            return True

        await mark_call_active(db, call)
        call_session_manager.cancel_timeout(call_id)
        if call_id not in call_session_manager.sessions:
            call_session_manager.register(call)

        await manager.send_json(websocket, {"type": "call_accepted", "call_id": str(call_id)})
        await manager.send_to_user(
            call.caller_id,
            {"type": "call_accepted", "call_id": str(call_id), "callee_id": str(user.id)},
            exclude_ws=websocket,
        )
        return True

    if event_type == "call_reject":
        if user.id != call.callee_id:
            await manager.send_json(websocket, {"type": "error", "message": "Only callee can reject"})
            return True
        reason = event.get("reason", "rejected")
        await finalize_call(db, call, CallStatus.REJECTED.value, reason)
        call_session_manager.unregister(call_id)
        await manager.send_json(
            websocket,
            {"type": "call_rejected", "call_id": str(call_id), "reason": reason},
        )
        await manager.send_to_user(
            call.caller_id,
            {"type": "call_rejected", "call_id": str(call_id), "reason": reason},
        )
        return True

    if event_type == "call_busy":
        if user.id != call.callee_id:
            await manager.send_json(websocket, {"type": "error", "message": "Only callee can send busy"})
            return True
        reason = event.get("reason", "busy")
        await finalize_call(db, call, CallStatus.BUSY.value, reason)
        call_session_manager.unregister(call_id)
        await manager.send_to_user(
            call.caller_id,
            {"type": "call_busy", "call_id": str(call_id), "reason": reason},
        )
        return True

    if event_type == "call_end":
        reason = event.get("reason", "hangup")
        status_value = CallStatus.ENDED.value
        if call.status == CallStatus.RINGING.value and user.id == call.caller_id:
            status_value = CallStatus.ENDED.value
        elif call.status == CallStatus.RINGING.value and user.id == call.callee_id:
            status_value = CallStatus.MISSED.value

        await finalize_call(db, call, status_value, reason)
        call_session_manager.unregister(call_id)
        payload = {
            "type": "call_ended",
            "call_id": str(call_id),
            "reason": reason,
            "status": status_value,
            "duration_sec": call.duration_sec or 0,
        }
        await manager.send_json(websocket, payload)
        await _relay_to_peer(call, user.id, payload, exclude_ws=websocket)
        return True

    if event_type in ("call_offer", "call_answer", "call_ice_candidate"):
        if call.status not in (CallStatus.RINGING.value, CallStatus.ACTIVE.value):
            await manager.send_json(websocket, {"type": "error", "message": "Call not active"})
            return True

        relay = {"type": event_type, "call_id": str(call_id)}
        if event_type in ("call_offer", "call_answer"):
            relay["sdp"] = event.get("sdp")
        else:
            relay["candidate"] = event.get("candidate")
            relay["sdpMid"] = event.get("sdpMid")
            relay["sdpMLineIndex"] = event.get("sdpMLineIndex")

        relay["from_user_id"] = str(user.id)
        delivered = await _relay_to_peer(call, user.id, relay, exclude_ws=websocket)
        if not delivered:
            await manager.send_json(websocket, {"type": "error", "message": "Peer offline"})
        return True

    return False
