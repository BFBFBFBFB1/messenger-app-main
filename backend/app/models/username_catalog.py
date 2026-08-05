import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class UsernameTier(str, enum.Enum):
    STANDARD = "standard"
    RARE = "rare"


class UsernameCatalogStatus(str, enum.Enum):
    AVAILABLE = "available"
    SOLD = "sold"


class PremiumUsernameCatalog(Base):
    __tablename__ = "premium_username_catalog"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    price_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    tier: Mapped[str] = mapped_column(String(20), nullable=False, default=UsernameTier.STANDARD.value)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default=UsernameCatalogStatus.AVAILABLE.value)
    purchased_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    purchased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("(CURRENT_TIMESTAMP)"), nullable=False
    )
