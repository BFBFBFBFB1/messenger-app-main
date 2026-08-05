from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.settings import PremiumUsernameItem, PurchaseUsernameRequest
from app.schemas.user import UserResponse
from app.services.username import list_catalog, purchase_premium_username

router = APIRouter(prefix="/username", tags=["username"])


@router.get("/catalog", response_model=list[PremiumUsernameItem])
async def catalog(
    limit: int = Query(default=50, le=100),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    items = await list_catalog(db, limit)
    return [PremiumUsernameItem.model_validate(i) for i in items]


@router.post("/purchase", response_model=UserResponse)
async def purchase_username(
    data: PurchaseUsernameRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = await purchase_premium_username(db, current_user, data.catalog_id)
    return UserResponse.model_validate(user)
