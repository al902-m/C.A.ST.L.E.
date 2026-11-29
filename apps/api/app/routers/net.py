from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import net as net_svc

router = APIRouter(prefix="/v1", tags=["net"])


@router.get("/net")
async def net(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """NET / OUTAGE / RADAR — Cloudflare Radar internet outage desk."""
    return await net_svc.get_net(settings, cache)
