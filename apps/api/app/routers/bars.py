from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import bars as bars_svc
from app.validation import TickerPath, normalize_ticker

router = APIRouter(prefix="/v1", tags=["bars"])


@router.get("/bars/{ticker}")
async def bars(
    ticker: TickerPath,
    range: str = Query("1M", alias="range", pattern="^(1D|1W|1M|1Y|5Y)$"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await bars_svc.get_bars(settings, cache, normalize_ticker(ticker), range)
