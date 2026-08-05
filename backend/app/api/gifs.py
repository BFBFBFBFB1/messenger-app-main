"""Поиск GIF через Giphy API (https://developers.giphy.com/docs/api/)."""

import httpx
from fastapi import APIRouter, Depends, Query

from app.config import settings
from app.core.deps import get_current_user
from app.models.user import User

router = APIRouter(prefix="/gifs", tags=["gifs"])

GIPHY_SEARCH_URL = "https://api.giphy.com/v1/gifs/search"


@router.get("/search")
async def search_gifs(
    q: str = Query(min_length=1, max_length=50),
    limit: int = Query(default=20, le=30),
    _: User = Depends(get_current_user),
):
    if not settings.giphy_api_key:
        return {
            "configured": False,
            "results": [],
            "message": "GIPHY_API_KEY не задан в .env",
        }

    params = {
        "api_key": settings.giphy_api_key,
        "q": q,
        "limit": limit,
        "lang": "ru",
        "rating": "pg-13",
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(GIPHY_SEARCH_URL, params=params)
        response.raise_for_status()
        data = response.json()

    results = []
    for item in data.get("data", []):
        images = item.get("images", {})
        gif_url = (
            images.get("downsized", {}).get("url")
            or images.get("original", {}).get("url")
        )
        preview = (
            images.get("fixed_width_downsampled", {}).get("url")
            or images.get("preview_gif", {}).get("url")
            or images.get("fixed_width", {}).get("url")
            or gif_url
        )
        if not gif_url:
            continue
        results.append(
            {
                "id": item.get("id"),
                "title": item.get("title") or "GIF",
                "url": gif_url,
                "preview_url": preview,
            }
        )

    return {"configured": True, "results": results}
