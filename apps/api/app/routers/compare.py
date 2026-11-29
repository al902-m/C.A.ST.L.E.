from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import compare as compare_svc
from app.validation import TickerPath, normalize_ticker

router = APIRouter(prefix="/v1", tags=["compare"])


@router.get("/compare/{ticker}")
async def compare(
    ticker: TickerPath,
    max_peers: int = Query(5, ge=1, le=8),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """COMP — peer/comparison table (cache-first; peers list ≤1 FMP call)."""
    return await compare_svc.get_compare(
        settings, cache, normalize_ticker(ticker), max_peers=max_peers
    )
