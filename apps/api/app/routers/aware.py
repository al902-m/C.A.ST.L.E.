from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import aware as aware_svc
from app.validation import OptionalSearchQuery, TickerQuery, optional_ticker

router = APIRouter(prefix="/v1", tags=["aware"])


@router.get("/aware")
async def aware(
    ticker: TickerQuery = None,
    q: OptionalSearchQuery = None,
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await aware_svc.get_aware(settings, cache, optional_ticker(ticker), q)
