from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.conversation import ForwardMessageRequest, MessageResponse, MessageUpdate
from app.services.conversations import ensure_member, get_conversation_member_ids
from app.services.messages import delete_message, edit_message, forward_message, message_to_response
from app.ws.connection import manager

router = APIRouter(prefix="/messages", tags=["messages"])


async def _broadcast_message_event(event_type: str, message: MessageResponse, db: AsyncSession) -> None:
    member_ids = await get_conversation_member_ids(db, message.conversation_id)
    payload = {"type": event_type, "message": message.model_dump(mode="json")}
    await manager.broadcast_to_conversation(message.conversation_id, payload, member_ids)


@router.patch("/{message_id}", response_model=MessageResponse)
async def update_message(
    message_id: str,
    data: MessageUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    msg = await edit_message(db, message_id, current_user.id, data.content)
    await ensure_member(db, msg.conversation_id, current_user.id)
    response = message_to_response(msg, current_user)
    await _broadcast_message_event("message_edited", response, db)
    return response


@router.delete("/{message_id}")
async def remove_message(
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    msg = await delete_message(db, message_id, current_user.id)
    await ensure_member(db, msg.conversation_id, current_user.id)
    response = message_to_response(msg, current_user)
    member_ids = await get_conversation_member_ids(db, msg.conversation_id)
    payload = {
        "type": "message_deleted",
        "message_id": msg.id,
        "conversation_id": str(msg.conversation_id),
    }
    await manager.broadcast_to_conversation(msg.conversation_id, payload, member_ids)
    return {"message_id": msg.id, "conversation_id": str(msg.conversation_id)}


@router.post("/{message_id}/forward", response_model=list[MessageResponse])
async def forward_message_endpoint(
    message_id: str,
    data: ForwardMessageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await forward_message(db, current_user, message_id, data.conversation_ids)
