from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import hazards as hazards_svc

router = APIRouter(prefix="/v1", tags=["hazards"])


@router.get("/hazards")
async def hazards(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await hazards_svc.get_hazards(settings, cache)
