from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import ACCESS_COOKIE, REFRESH_COOKIE, get_current_user
from app.core.rate_limit_deps import check_auth_rate_limit
from app.core.security import create_access_token, create_refresh_token, verify_token
from app.models.user import User
from app.schemas.user import AuthResponse, UserLogin, UserRegister, UserResponse
from app.services.auth import authenticate_user, get_user_by_id, register_user

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_OPTS = {
    "httponly": True,
    "samesite": "lax",
    "secure": False,
}


def _set_auth_cookies(response: Response, user_id) -> tuple[str, str]:
    access = create_access_token(user_id)
    refresh = create_refresh_token(user_id)
    response.set_cookie(ACCESS_COOKIE, access, max_age=60 * 60, path="/", **COOKIE_OPTS)
    response.set_cookie(REFRESH_COOKIE, refresh, max_age=7 * 24 * 3600, path="/", **COOKIE_OPTS)
    return access, refresh


def _auth_response(user: User, message: str, tokens: tuple[str, str]) -> AuthResponse:
    access, refresh = tokens
    return AuthResponse(
        user=UserResponse.model_validate(user),
        message=message,
        access_token=access,
        refresh_token=refresh,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    data: UserRegister,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _: None = Depends(check_auth_rate_limit),
):
    user = await register_user(db, data)
    tokens = _set_auth_cookies(response, user.id)
    return _auth_response(user, "Registered successfully", tokens)


@router.post("/login", response_model=AuthResponse)
async def login(
    data: UserLogin,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _: None = Depends(check_auth_rate_limit),
):
    user = await authenticate_user(db, data.email, data.password)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    tokens = _set_auth_cookies(response, user.id)
    return _auth_response(user, "Logged in", tokens)


@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie(ACCESS_COOKIE)
    response.delete_cookie(REFRESH_COOKIE)
    return {"message": "Logged out"}


@router.post("/refresh", response_model=AuthResponse)
async def refresh(
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="No refresh token")

    user_id = verify_token(refresh_token, "refresh")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    tokens = _set_auth_cookies(response, user.id)
    return _auth_response(user, "Token refreshed", tokens)


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.get("/ws-token")
async def ws_token(current_user: User = Depends(get_current_user)):
    """Short-lived token for WebSocket (cookies may not pass through WS proxy)."""
    return {"token": create_access_token(current_user.id)}
