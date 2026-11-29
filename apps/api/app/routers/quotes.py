from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import quotes as quotes_svc
from app.validation import TickerPath, normalize_ticker

router = APIRouter(prefix="/v1", tags=["quotes"])


@router.get("/quotes/{ticker}")
async def quote(
    ticker: TickerPath,
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await quotes_svc.get_quote(settings, cache, normalize_ticker(ticker))
