from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import fundamentals as fundamentals_svc

router = APIRouter(prefix="/v1", tags=["fundamentals"])


@router.get("/fundamentals/{ticker}")
async def fundamentals(
    ticker: str,
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await fundamentals_svc.get_fundamentals(settings, cache, ticker)
