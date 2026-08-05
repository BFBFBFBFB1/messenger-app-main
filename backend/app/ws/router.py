from fastapi import APIRouter, Query, WebSocket

from app.ws.handler import handle_websocket

router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(default=None),
):
    await handle_websocket(websocket, token)
