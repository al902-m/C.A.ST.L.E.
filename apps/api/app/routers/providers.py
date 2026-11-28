from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services.providers_status import build_provider_status

router = APIRouter(prefix="/v1", tags=["providers"])


@router.get("/provider-status")
async def provider_status(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return build_provider_status(settings, cache)
