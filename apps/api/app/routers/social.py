from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import social as social_svc

router = APIRouter(prefix="/v1", tags=["social"])


@router.get("/social")
async def social(
    ticker: str | None = Query(None),
    q: str | None = Query(None, description="Keyword override for RSS proxy"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await social_svc.get_social(settings, cache, ticker, q)
