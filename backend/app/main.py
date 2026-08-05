from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api import auth, calls, conversations, gifs, messages, stars, upload, username_catalog, users
from app.config import settings
from app.core.database import async_session
from app.core.logging_config import setup_logging
from app.core.middleware import SecurityHeadersMiddleware
from app.services.calls import active_session_count
from app.ws.handler import handle_websocket


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging(settings.debug)
    async with async_session() as db:
        from app.services.conversations import ensure_saved_chats_for_users
        from app.services.username import seed_catalog_if_empty

        await seed_catalog_if_empty(db)
        await ensure_saved_chats_for_users(db)
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(conversations.router, prefix="/api")
app.include_router(messages.router, prefix="/api")
app.include_router(upload.router, prefix="/api")
app.include_router(gifs.router, prefix="/api")
app.include_router(calls.router, prefix="/api")
app.include_router(stars.router, prefix="/api")
app.include_router(username_catalog.router, prefix="/api")


@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(default=None),
):
    await handle_websocket(websocket, token)


@app.get("/health")
async def health():
    """Расширенный health check: БД + версия."""
    db_ok = False
    try:
        async with async_session() as db:
            await db.execute(text("SELECT 1"))
            db_ok = True
    except Exception:
        db_ok = False

    status = "ok" if db_ok else "degraded"
    return {
        "status": status,
        "phase": 6,
        "database": "ok" if db_ok else "error",
        "gif_search": "configured" if settings.giphy_api_key else "not_configured",
        "calls": {
            "active_sessions": active_session_count(),
            "turn_configured": bool(settings.turn_url),
        },
    }


@app.exception_handler(429)
async def rate_limit_handler(_request: Request, _exc: Exception):
    return JSONResponse(
        status_code=429,
        content={"detail": "Слишком много запросов. Подождите минуту."},
    )
