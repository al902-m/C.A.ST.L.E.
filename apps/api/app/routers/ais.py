from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import ais as ais_svc

router = APIRouter(prefix="/v1", tags=["ais"])


@router.get("/ais")
async def ais(
    bbox: str | None = Query(
        None,
        description="minLat,minLon,maxLat,maxLon — defaults to NY Harbor",
    ),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await ais_svc.get_ais(settings, cache, bbox)
