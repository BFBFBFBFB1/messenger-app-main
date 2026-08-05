from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# .env: backend/.env или корень проекта/.env
_BACKEND_DIR = Path(__file__).resolve().parent.parent
_ROOT_DIR = _BACKEND_DIR.parent
_ENV_FILES = tuple(
    p for p in (_BACKEND_DIR / ".env", _ROOT_DIR / ".env") if p.is_file()
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ENV_FILES or ".env",
        extra="ignore",
    )

    app_name: str = "Messenger"
    debug: bool = False

    # Локально без Docker: SQLite. Для Postgres см. .env.example
    database_url: str = "sqlite+aiosqlite:///./dev.db"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret_key: str = "change-me-in-production-use-openssl-rand-hex-32"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    minio_endpoint: str = "localhost:9000"
    minio_access_key: str = "minioadmin"
    minio_secret_key: str = "minioadmin"
    minio_bucket: str = "messenger"
    minio_secure: bool = False

    # Giphy API для поиска GIF (https://developers.giphy.com/dashboard/)
    giphy_api_key: str = ""

    # WebRTC ICE servers
    stun_urls: list[str] = ["stun:stun.l.google.com:19302"]
    turn_url: str = ""
    turn_username: str = ""
    turn_credential: str = ""
    call_ring_timeout_sec: int = 45

    # Stripe (optional — phase 5 payments)
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_currency: str = "usd"
    stripe_success_url: str = "http://localhost:5173/profile?payment=success"
    stripe_cancel_url: str = "http://localhost:5173/profile?payment=cancel"


settings = Settings()
