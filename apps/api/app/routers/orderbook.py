from __future__ import annotations

from fastapi import APIRouter, Depends, Path

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import orderbook as orderbook_svc
from app.services.markets import EXCHANGES

router = APIRouter(prefix="/v1", tags=["orderbook"])

_EXCH_CODES = {e["code"] for e in EXCHANGES}


@router.get("/book/venues")
async def book_venues(
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """OB EXCH — venue activity proxies (index volume / change)."""
    return await orderbook_svc.get_venues_summary(settings, cache)


@router.get("/book/exchange/{code}")
async def book_exchange(
    code: str = Path(..., min_length=1, max_length=16),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """OB NYSE / BOOK NASDAQ — exchange aggregate from free feeds."""
    return await orderbook_svc.get_exchange_book(settings, cache, code)


@router.get("/book/{ticker}")
async def book_ticker(
    ticker: str = Path(..., min_length=1, max_length=24),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """AAPL OB / BOOK — thin book + trade tape (free tier)."""
    upper = ticker.strip().upper()
    if upper in {"VENUES", "EXCH", "EXCHANGES"}:
        return await orderbook_svc.get_venues_summary(settings, cache)
    if upper in _EXCH_CODES:
        return await orderbook_svc.get_exchange_book(settings, cache, upper)
    return await orderbook_svc.get_ticker_book(settings, cache, ticker)
