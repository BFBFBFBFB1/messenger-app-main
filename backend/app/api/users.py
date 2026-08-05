from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.settings import (
    UserSettingsResponse,
    UserSettingsUpdate,
    UsernameChangeRequest,
    UsernameCheckResponse,
    UsernameCooldownResponse,
)
from app.schemas.user import UserResponse, UserUpdate
from app.services.auth import get_user_by_id, search_users, update_user
from app.services.storage import save_avatar
from app.services.username import change_username, check_username_available, USERNAME_CHANGE_COOLDOWN_DAYS

router = APIRouter(prefix="/users", tags=["users"])


def _settings_response(user: User) -> UserSettingsResponse:
    return UserSettingsResponse(
        notify_sound_enabled=user.notify_sound_enabled,
        notify_toast_enabled=user.notify_toast_enabled,
        notify_desktop_enabled=user.notify_desktop_enabled,
        notify_call_sound_enabled=user.notify_call_sound_enabled,
    )


@router.get("/search", response_model=list[UserResponse])
async def search(
    q: str = Query(min_length=1, max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    users = await search_users(db, q)
    return [UserResponse.model_validate(u) for u in users if u.id != current_user.id]


@router.get("/username/check", response_model=UsernameCheckResponse)
async def username_check(
    username: str = Query(min_length=3, max_length=32),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await check_username_available(db, username, current_user.id)
    return UsernameCheckResponse(**result)


@router.get("/username/cooldown", response_model=UsernameCooldownResponse)
async def username_cooldown(current_user: User = Depends(get_current_user)):
    if not current_user.username_changed_at:
        return UsernameCooldownResponse(can_change=True)
    next_at = current_user.username_changed_at + timedelta(days=USERNAME_CHANGE_COOLDOWN_DAYS)
    can = datetime.now(UTC) >= next_at
    return UsernameCooldownResponse(can_change=can, next_change_at=next_at if not can else None)


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: UUID,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return UserResponse.model_validate(user)


@router.get("/me/settings", response_model=UserSettingsResponse)
async def get_settings(current_user: User = Depends(get_current_user)):
    return _settings_response(current_user)


@router.patch("/me/settings", response_model=UserSettingsResponse)
async def update_settings(
    data: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.notify_sound_enabled is not None:
        current_user.notify_sound_enabled = data.notify_sound_enabled
    if data.notify_toast_enabled is not None:
        current_user.notify_toast_enabled = data.notify_toast_enabled
    if data.notify_desktop_enabled is not None:
        current_user.notify_desktop_enabled = data.notify_desktop_enabled
    if data.notify_call_sound_enabled is not None:
        current_user.notify_call_sound_enabled = data.notify_call_sound_enabled
    await db.commit()
    await db.refresh(current_user)
    return _settings_response(current_user)


@router.patch("/me", response_model=UserResponse)
async def update_profile(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = await update_user(db, current_user, data)
    return UserResponse.model_validate(user)


@router.patch("/me/username", response_model=UserResponse)
async def update_username(
    data: UsernameChangeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = await change_username(db, current_user, data.username)
    return UserResponse.model_validate(user)


@router.post("/me/avatar", response_model=UserResponse)
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    avatar_url = await save_avatar(file)
    user = await update_user(db, current_user, UserUpdate(avatar_url=avatar_url))
    return UserResponse.model_validate(user)
