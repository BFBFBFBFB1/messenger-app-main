import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class CallAvailability(str, enum.Enum):
    EVERYONE = "everyone"
    CONTACTS = "contacts"
    NOBODY = "nobody"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    call_availability: Mapped[str] = mapped_column(
        String(20), nullable=False, default=CallAvailability.EVERYONE.value
    )
    do_not_disturb_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    stars_balance: Mapped[int] = mapped_column(default=0, nullable=False)
    notify_sound_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    notify_toast_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    notify_desktop_enabled: Mapped[bool] = mapped_column(default=False, nullable=False)
    notify_call_sound_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    username_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    username_change_count: Mapped[int] = mapped_column(default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("(CURRENT_TIMESTAMP)"), nullable=False
    )
