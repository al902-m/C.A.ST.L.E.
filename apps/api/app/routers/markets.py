from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import markets as markets_svc

router = APIRouter(prefix="/v1", tags=["markets"])


@router.get("/markets/exchanges")
async def exchanges(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """EXCH — major exchanges with linked country index (Stooq delayed)."""
    return await markets_svc.get_exchanges(settings, cache)


@router.get("/markets/indices")
async def indices(
    region: str | None = Query(None, description="Americas | EMEA | APAC | country code"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """IDX — country / region equity indices."""
    return await markets_svc.get_indices(settings, cache, region=region)


@router.get("/markets/forex")
async def forex(
    base: str | None = Query("USD"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """FX — Stooq majors + Frankfurter ECB reference."""
    return await markets_svc.get_forex(settings, cache, base=base)
