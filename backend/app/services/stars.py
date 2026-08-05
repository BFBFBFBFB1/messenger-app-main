import uuid
from datetime import datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.stars import StarTransaction, StarTransactionType
from app.models.user import User

SIGNUP_BONUS_STARS = 100


async def get_balance(db: AsyncSession, user_id: UUID) -> int:
    user = await db.get(User, user_id)
    return user.stars_balance if user else 0


async def credit_stars(
    db: AsyncSession,
    user: User,
    amount: int,
    tx_type: str,
    reference_id: str | None = None,
    description: str | None = None,
) -> StarTransaction:
    if amount <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Amount must be positive")
    user.stars_balance += amount
    tx = StarTransaction(
        id=uuid.uuid4(),
        user_id=user.id,
        amount=amount,
        type=tx_type,
        reference_id=reference_id,
        description=description,
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    await db.refresh(user)
    return tx


async def debit_stars(
    db: AsyncSession,
    user: User,
    amount: int,
    tx_type: str,
    reference_id: str | None = None,
    description: str | None = None,
) -> StarTransaction:
    if amount <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Amount must be positive")
    if user.stars_balance < amount:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient Stars balance")
    user.stars_balance -= amount
    tx = StarTransaction(
        id=uuid.uuid4(),
        user_id=user.id,
        amount=-amount,
        type=tx_type,
        reference_id=reference_id,
        description=description,
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)
    await db.refresh(user)
    return tx


async def grant_signup_bonus(db: AsyncSession, user: User) -> None:
    await credit_stars(
        db,
        user,
        SIGNUP_BONUS_STARS,
        StarTransactionType.SIGNUP_BONUS.value,
        description="Welcome bonus",
    )


async def list_transactions(db: AsyncSession, user_id: UUID, limit: int = 20) -> list[StarTransaction]:
    result = await db.execute(
        select(StarTransaction)
        .where(StarTransaction.user_id == user_id)
        .order_by(StarTransaction.created_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())
