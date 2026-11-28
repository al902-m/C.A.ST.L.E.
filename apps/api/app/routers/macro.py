from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import macro as macro_svc

router = APIRouter(prefix="/v1", tags=["macro"])


@router.get("/macro/series/{series_id}")
async def macro_series(
    series_id: str,
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await macro_svc.get_series(settings, cache, series_id)


@router.get("/macro/yield-curve")
async def yield_curve(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await macro_svc.get_yield_curve(settings, cache)
