from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import weather as weather_svc

router = APIRouter(prefix="/v1", tags=["weather"])


@router.get("/weather")
async def weather(
    lat: float | None = Query(None),
    lon: float | None = Query(None),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await weather_svc.get_weather(settings, cache, lat, lon)
