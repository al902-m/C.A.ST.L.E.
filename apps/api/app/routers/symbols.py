from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import symbols as symbols_svc

router = APIRouter(prefix="/v1", tags=["symbols"])


@router.get("/symbols/search")
async def symbols_search(
    q: str = Query("", description="Ticker or company name fragment"),
    limit: int = Query(12, ge=1, le=40),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """CMD autocomplete — ticker ↔ company across global exchanges (free providers)."""
    return await symbols_svc.search_symbols(settings, cache, q, limit=limit)
