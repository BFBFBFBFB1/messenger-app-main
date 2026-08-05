from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.call import (
    CallAvailabilityUpdate,
    CallResponse,
    IceServer,
    InstantCallCreate,
    InstantCallPublicInfo,
    InstantCallResponse,
)
from app.services.calls import (
    create_instant_call_room,
    get_call_history,
    get_ice_servers,
    get_instant_room_public,
)

router = APIRouter(prefix="/calls", tags=["calls"])


@router.get("/ice-servers", response_model=list[IceServer])
async def ice_servers(current_user: User = Depends(get_current_user)):
    return get_ice_servers()


@router.get("/history", response_model=list[CallResponse])
async def call_history(
    conversation_id: UUID = Query(...),
    limit: int = Query(default=50, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_call_history(db, conversation_id, current_user.id, limit)


@router.post("/instant", response_model=InstantCallResponse)
async def create_instant_call(
    data: InstantCallCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await create_instant_call_room(db, current_user, data.call_type)


@router.get("/instant/{token}", response_model=InstantCallPublicInfo)
async def get_instant_call(token: str, db: AsyncSession = Depends(get_db)):
    return await get_instant_room_public(db, token)


@router.patch("/me/availability")
async def update_call_availability(
    data: CallAvailabilityUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.call_availability is not None:
        current_user.call_availability = data.call_availability
    if "do_not_disturb_until" in data.model_fields_set:
        current_user.do_not_disturb_until = data.do_not_disturb_until
    await db.commit()
    await db.refresh(current_user)
    return {
        "call_availability": current_user.call_availability,
        "do_not_disturb_until": current_user.do_not_disturb_until,
    }
