import json
import logging
from dataclasses import dataclass, field
from uuid import UUID

from fastapi import WebSocket

logger = logging.getLogger(__name__)


@dataclass
class WSClient:
    websocket: WebSocket
    user_id: UUID
    subscribed: set[UUID] = field(default_factory=set)


class ConnectionManager:
    def __init__(self) -> None:
        self.clients: dict[int, WSClient] = {}

    async def connect(self, websocket: WebSocket, user_id: UUID) -> WSClient:
        await websocket.accept()
        client = WSClient(websocket=websocket, user_id=user_id)
        self.clients[id(websocket)] = client
        return client

    def disconnect(self, websocket: WebSocket) -> UUID | None:
        client = self.clients.pop(id(websocket), None)
        return client.user_id if client else None

    def get_client(self, websocket: WebSocket) -> WSClient | None:
        return self.clients.get(id(websocket))

    async def send_json(self, websocket: WebSocket, data: dict) -> None:
        await websocket.send_text(json.dumps(data, default=str))

    async def broadcast_to_conversation(
        self,
        conversation_id: UUID,
        data: dict,
        member_ids: list[UUID],
        exclude_ws: WebSocket | None = None,
    ) -> None:
        # Deliver to every online member. Requiring `subscribed` previously dropped
        # realtime messages when subscribe was delayed/missed after reconnect.
        _ = conversation_id
        for client in list(self.clients.values()):
            if client.websocket is exclude_ws:
                continue
            if client.user_id not in member_ids:
                continue
            try:
                await self.send_json(client.websocket, data)
            except Exception:
                logger.exception("Failed to send WS message to %s", client.user_id)

    async def broadcast_all(self, data: dict, exclude_ws: WebSocket | None = None) -> None:
        for client in list(self.clients.values()):
            if client.websocket is exclude_ws:
                continue
            try:
                await self.send_json(client.websocket, data)
            except Exception:
                pass

    async def send_to_user(
        self,
        user_id: UUID,
        data: dict,
        exclude_ws: WebSocket | None = None,
    ) -> bool:
        delivered = False
        for client in list(self.clients.values()):
            if client.user_id != user_id:
                continue
            if client.websocket is exclude_ws:
                continue
            try:
                await self.send_json(client.websocket, data)
                delivered = True
            except Exception:
                logger.exception("Failed to send WS message to user %s", user_id)
        return delivered

    def is_user_online(self, user_id: UUID) -> bool:
        return any(client.user_id == user_id for client in self.clients.values())


manager = ConnectionManager()
