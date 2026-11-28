from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import news as news_svc

router = APIRouter(prefix="/v1", tags=["news"])


@router.get("/news")
async def news(
    ticker: str | None = Query(None),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await news_svc.get_news(settings, cache, ticker)
