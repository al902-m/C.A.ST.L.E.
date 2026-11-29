from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import ais as ais_svc
from app.validation import BboxQuery, validate_bbox

router = APIRouter(prefix="/v1", tags=["ais"])


@router.get("/ais")
async def ais(
    bbox: BboxQuery = None,
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    cleaned = validate_bbox(bbox, allow_all=False)
    return await ais_svc.get_ais(settings, cache, cleaned)
