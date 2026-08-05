import json
import logging
from uuid import UUID

from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session
from app.core.rate_limit import ws_event_limiter
from app.core.security import verify_token
from app.models.user import User
from app.services.conversations import ensure_member, get_conversation_member_ids
from app.services.messages import (
    broadcast_new_message,
    create_message,
    get_messages_since,
    message_to_response,
)
from app.services.read_receipts import mark_conversation_read
from app.ws.calls import call_session_manager, handle_call_event
from app.ws.connection import manager
from app.ws.presence import presence_manager
from app.ws.typing import typing_manager

logger = logging.getLogger(__name__)


async def authenticate_ws(token: str | None, db: AsyncSession) -> User | None:
    if not token:
        return None
    user_id = verify_token(token, "access")
    if not user_id:
        return None
    return await db.get(User, user_id)


async def _enrich_messages(db: AsyncSession, messages: list) -> list[dict]:
    if not messages:
        return []
    sender_ids = {m.sender_id for m in messages}
    users_result = await db.execute(select(User).where(User.id.in_(sender_ids)))
    users = {u.id: u for u in users_result.scalars().all()}
    return [
        message_to_response(m, users.get(m.sender_id)).model_dump(mode="json") for m in messages
    ]


async def handle_websocket(websocket: WebSocket, token: str | None) -> None:
    async with async_session() as db:
        cookie_token = websocket.cookies.get("access_token")
        user = await authenticate_ws(token or cookie_token, db)
        if not user:
            # Reject handshake cleanly (avoids half-open sockets / spam reconnects).
            logger.warning("WS auth failed (missing/invalid token)")
            await websocket.close(code=1008, reason="Unauthorized")
            return

        client = await manager.connect(websocket, user.id)

        await manager.send_json(websocket, {"type": "connected", "user_id": str(user.id)})
        await presence_manager.send_snapshot(websocket)

        became_online = presence_manager.user_connected(user.id)
        if became_online:
            await presence_manager.broadcast_presence(user.id, "online", exclude_ws=websocket)

        try:
            while True:
                raw = await websocket.receive_text()
                try:
                    event = json.loads(raw)
                except json.JSONDecodeError:
                    await manager.send_json(websocket, {"type": "error", "message": "Invalid JSON"})
                    continue

                event_type = event.get("type")

                if event_type != "ping":
                    if not ws_event_limiter.allow(str(id(websocket))):
                        await manager.send_json(
                            websocket,
                            {"type": "error", "message": "Слишком много событий. Подождите."},
                        )
                        continue

                if event_type == "ping":
                    await manager.send_json(websocket, {"type": "pong"})
                    continue

                if event_type == "subscribe":
                    conv_ids = event.get("conversation_ids", [])
                    for cid in conv_ids:
                        try:
                            conv_uuid = UUID(cid)
                            await ensure_member(db, conv_uuid, user.id)
                            client.subscribed.add(conv_uuid)
                        except Exception:
                            pass
                    await manager.send_json(
                        websocket,
                        {"type": "subscribed", "conversation_ids": [str(c) for c in client.subscribed]},
                    )
                    continue

                if event_type == "sync":
                    conv_id = event.get("conversation_id")
                    since_seq = event.get("since_seq", 0)
                    if not conv_id:
                        continue
                    try:
                        conv_uuid = UUID(conv_id)
                        await ensure_member(db, conv_uuid, user.id)
                        missed = await get_messages_since(db, conv_uuid, since_seq)
                        enriched = await _enrich_messages(db, missed)
                        await manager.send_json(
                            websocket,
                            {
                                "type": "sync_result",
                                "conversation_id": str(conv_uuid),
                                "messages": enriched,
                            },
                        )
                    except Exception as e:
                        await manager.send_json(websocket, {"type": "error", "message": str(e)})
                    continue

                if event_type == "typing_start":
                    conv_id = event.get("conversation_id")
                    if conv_id:
                        try:
                            conv_uuid = UUID(conv_id)
                            await ensure_member(db, conv_uuid, user.id)
                            typing_manager.start_typing(conv_uuid, user.id)
                            member_ids = await get_conversation_member_ids(db, conv_uuid)
                            await typing_manager.broadcast_typing(
                                conv_uuid, user.id, True, member_ids
                            )
                        except Exception:
                            pass
                    continue

                if event_type == "typing_stop":
                    conv_id = event.get("conversation_id")
                    if conv_id:
                        try:
                            conv_uuid = UUID(conv_id)
                            typing_manager.stop_typing(conv_uuid, user.id)
                            member_ids = await get_conversation_member_ids(db, conv_uuid)
                            await typing_manager.broadcast_typing(
                                conv_uuid, user.id, False, member_ids
                            )
                        except Exception:
                            pass
                    continue

                if event_type == "mark_read":
                    conv_id = event.get("conversation_id")
                    seq = event.get("seq")
                    if conv_id and seq is not None:
                        try:
                            conv_uuid = UUID(conv_id)
                            await ensure_member(db, conv_uuid, user.id)
                            new_seq = await mark_conversation_read(db, conv_uuid, user.id, int(seq))
                            receipt = {
                                "type": "read_receipt",
                                "conversation_id": str(conv_uuid),
                                "user_id": str(user.id),
                                "seq": new_seq,
                            }
                            member_ids = await get_conversation_member_ids(db, conv_uuid)
                            await manager.broadcast_to_conversation(conv_uuid, receipt, member_ids)
                        except Exception as e:
                            await manager.send_json(websocket, {"type": "error", "message": str(e)})
                    continue

                handled = await handle_call_event(event, user, websocket, db, async_session)
                if handled:
                    continue

                if event_type == "send_message":
                    conv_id = event.get("conversation_id")
                    content = (event.get("content") or "").strip() or None
                    content_type = event.get("content_type", "text")
                    file_url = event.get("file_url")
                    client_msg_id = event.get("client_msg_id")

                    if not conv_id or (not content and not file_url):
                        await manager.send_json(
                            websocket,
                            {
                                "type": "error",
                                "message": "Missing fields",
                                "client_msg_id": client_msg_id,
                            },
                        )
                        continue

                    try:
                        conv_uuid = UUID(conv_id)
                        await ensure_member(db, conv_uuid, user.id)
                        typing_manager.stop_typing(conv_uuid, user.id)

                        # Ensure live delivery to this socket even if subscribe was missed.
                        client.subscribed.add(conv_uuid)

                        msg = await create_message(
                            db,
                            conv_uuid,
                            user.id,
                            content,
                            content_type,
                            client_msg_id,
                            file_url,
                        )
                        response = message_to_response(msg, user)
                        payload = {"type": "message", "message": response.model_dump(mode="json")}

                        if client_msg_id:
                            await manager.send_json(
                                websocket,
                                {
                                    "type": "message_ack",
                                    "client_msg_id": client_msg_id,
                                    "message_id": msg.id,
                                    "seq": msg.seq,
                                },
                            )

                        member_ids = await get_conversation_member_ids(db, conv_uuid)
                        await manager.send_json(websocket, payload)
                        await broadcast_new_message(msg, user, member_ids, exclude_ws=websocket)
                    except Exception as e:
                        await manager.send_json(
                            websocket,
                            {
                                "type": "error",
                                "message": str(e),
                                "client_msg_id": client_msg_id,
                            },
                        )
                    continue

                await manager.send_json(websocket, {"type": "error", "message": "Unknown event type"})

        except WebSocketDisconnect:
            await call_session_manager.end_user_calls(user.id, db, reason="disconnect")
            disconnected_user = manager.disconnect(websocket)
            if disconnected_user:
                went_offline = presence_manager.user_disconnected(disconnected_user)
                if went_offline:
                    await presence_manager.broadcast_presence(disconnected_user, "offline")
