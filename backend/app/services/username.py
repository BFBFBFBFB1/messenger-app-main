import re
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.username_catalog import PremiumUsernameCatalog, UsernameCatalogStatus
from app.models.user import User

USERNAME_PATTERN = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]{2,31}$")
RESERVED_USERNAMES = frozenset(
    {
        "admin",
        "support",
        "api",
        "help",
        "root",
        "system",
        "messenger",
        "telegram",
        "stars",
        "username",
    }
)
USERNAME_CHANGE_COOLDOWN_DAYS = 30


def validate_username_format(username: str) -> None:
    if not USERNAME_PATTERN.match(username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username: 3–32 chars, letter first, only letters, digits, underscore",
        )
    if username.lower() in RESERVED_USERNAMES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Username is reserved")


async def check_username_available(
    db: AsyncSession,
    username: str,
    current_user_id: UUID | None = None,
) -> dict:
    validate_username_format(username)
    lower = username.lower()

    existing = await db.execute(select(User).where(User.username == username))
    user_with_name = existing.scalar_one_or_none()
    if user_with_name and user_with_name.id != current_user_id:
        return {"available": False, "reason": "taken"}

    catalog = await db.execute(
        select(PremiumUsernameCatalog).where(
            PremiumUsernameCatalog.username == username,
            PremiumUsernameCatalog.status == UsernameCatalogStatus.AVAILABLE.value,
        )
    )
    if catalog.scalar_one_or_none():
        return {"available": False, "reason": "premium_only", "message": "Available in username shop for Stars"}

    return {"available": True}


async def change_username(db: AsyncSession, user: User, new_username: str) -> User:
    validate_username_format(new_username)

    if user.username == new_username:
        return user

    if user.username_changed_at:
        cooldown_end = user.username_changed_at + timedelta(days=USERNAME_CHANGE_COOLDOWN_DAYS)
        if datetime.now(UTC) < cooldown_end:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Username can be changed after {cooldown_end.isoformat()}",
            )

    check = await check_username_available(db, new_username, user.id)
    if not check.get("available"):
        reason = check.get("reason", "taken")
        if reason == "premium_only":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This username is premium — purchase in the shop",
            )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already taken")

    user.username = new_username
    user.username_changed_at = datetime.now(UTC)
    user.username_change_count += 1
    await db.commit()
    await db.refresh(user)
    return user


async def list_catalog(db: AsyncSession, limit: int = 50) -> list[PremiumUsernameCatalog]:
    result = await db.execute(
        select(PremiumUsernameCatalog)
        .where(PremiumUsernameCatalog.status == UsernameCatalogStatus.AVAILABLE.value)
        .order_by(PremiumUsernameCatalog.price_stars.asc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def purchase_premium_username(
    db: AsyncSession,
    user: User,
    catalog_id: UUID,
) -> User:
    from app.models.stars import StarTransactionType
    from app.services.stars import debit_stars

    entry = await db.get(PremiumUsernameCatalog, catalog_id)
    if not entry or entry.status != UsernameCatalogStatus.AVAILABLE.value:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Username not available")

    existing = await db.execute(select(User).where(User.username == entry.username))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already taken")

    await debit_stars(
        db,
        user,
        entry.price_stars,
        StarTransactionType.PURCHASE_USERNAME.value,
        reference_id=str(entry.id),
        description=f"Username @{entry.username}",
    )

    entry.status = UsernameCatalogStatus.SOLD.value
    entry.purchased_by = user.id
    entry.purchased_at = datetime.now(UTC)
    user.username = entry.username
    user.username_changed_at = datetime.now(UTC)
    user.username_change_count += 1
    await db.commit()
    await db.refresh(user)
    return user


async def seed_catalog_if_empty(db: AsyncSession) -> None:
    result = await db.execute(select(PremiumUsernameCatalog).limit(1))
    if result.scalar_one_or_none():
        return
    samples = [
        ("neo", 500, "rare"),
        ("ace", 300, "rare"),
        ("star_gazer", 150, "standard"),
        ("cool_dev", 100, "standard"),
        ("pixel_hero", 80, "standard"),
    ]
    for name, price, tier in samples:
        db.add(
            PremiumUsernameCatalog(
                username=name,
                price_stars=price,
                tier=tier,
                status=UsernameCatalogStatus.AVAILABLE.value,
            )
        )
    await db.commit()
