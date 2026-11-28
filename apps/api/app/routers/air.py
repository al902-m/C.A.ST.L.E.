from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import air as air_svc

router = APIRouter(prefix="/v1", tags=["air"])


@router.get("/air")
async def air(
    bbox: str | None = Query(
        None,
        description="minLat,minLon,maxLat,maxLon or ALL",
    ),
    cargo: bool = Query(True, description="Filter to cargo callsign prefixes"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await air_svc.get_air(settings, cache, bbox_raw=bbox, cargo_only=cargo)
