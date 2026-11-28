from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import aware as aware_svc

router = APIRouter(prefix="/v1", tags=["aware"])


@router.get("/aware")
async def aware(
    ticker: str | None = Query(None),
    q: str | None = Query(None),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await aware_svc.get_aware(settings, cache, ticker, q)
