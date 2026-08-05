from fastapi import HTTPException, Request, status

from app.core.rate_limit import auth_limiter


def check_auth_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    if not auth_limiter.allow(f"auth:{ip}"):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Слишком много попыток. Подождите минуту.",
        )
