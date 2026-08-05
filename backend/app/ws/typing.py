import time
from uuid import UUID

from app.ws.connection import manager

TYPING_TTL_SEC = 4.0


class TypingManager:
    def __init__(self) -> None:
        self._typing: dict[UUID, dict[UUID, float]] = {}

    def start_typing(self, conversation_id: UUID, user_id: UUID) -> None:
        if conversation_id not in self._typing:
            self._typing[conversation_id] = {}
        self._typing[conversation_id][user_id] = time.monotonic() + TYPING_TTL_SEC

    def stop_typing(self, conversation_id: UUID, user_id: UUID) -> None:
        conv = self._typing.get(conversation_id)
        if conv:
            conv.pop(user_id, None)

    async def broadcast_typing(
        self,
        conversation_id: UUID,
        user_id: UUID,
        is_typing: bool,
        member_ids: list[UUID],
    ) -> None:
        payload = {
            "type": "typing",
            "conversation_id": str(conversation_id),
            "user_id": str(user_id),
            "is_typing": is_typing,
        }
        for client in list(manager.clients.values()):
            if client.user_id == user_id:
                continue
            if client.user_id not in member_ids:
                continue
            if conversation_id not in client.subscribed:
                continue
            try:
                await manager.send_json(client.websocket, payload)
            except Exception:
                pass


typing_manager = TypingManager()
