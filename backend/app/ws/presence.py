from uuid import UUID

from fastapi import WebSocket

from app.ws.connection import manager


class PresenceManager:
    def __init__(self) -> None:
        self._connections: dict[UUID, int] = {}

    def user_connected(self, user_id: UUID) -> bool:
        count = self._connections.get(user_id, 0)
        self._connections[user_id] = count + 1
        return count == 0

    def user_disconnected(self, user_id: UUID) -> bool:
        count = self._connections.get(user_id, 0)
        if count <= 1:
            self._connections.pop(user_id, None)
            return True
        self._connections[user_id] = count - 1
        return False

    def is_online(self, user_id: UUID) -> bool:
        return user_id in self._connections

    def online_user_ids(self) -> list[UUID]:
        return list(self._connections.keys())

    async def broadcast_presence(
        self, user_id: UUID, status: str, exclude_ws: WebSocket | None = None
    ) -> None:
        payload = {"type": "presence", "user_id": str(user_id), "status": status}
        await manager.broadcast_all(payload, exclude_ws=exclude_ws)

    async def send_snapshot(self, websocket: WebSocket) -> None:
        await manager.send_json(
            websocket,
            {
                "type": "presence_snapshot",
                "online_user_ids": [str(uid) for uid in self.online_user_ids()],
            },
        )


presence_manager = PresenceManager()
