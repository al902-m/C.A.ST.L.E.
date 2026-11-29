from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import screener as screener_svc

router = APIRouter(prefix="/v1", tags=["screener"])


@router.get("/screener")
async def screener(
    sector: str | None = Query(None, max_length=64),
    industry: str | None = Query(None, max_length=64),
    exchange: str | None = Query(None, max_length=32),
    min_market_cap: float | None = Query(None, ge=0),
    max_market_cap: float | None = Query(None, ge=0),
    min_pe: float | None = Query(None),
    max_pe: float | None = Query(None),
    min_price: float | None = Query(None, ge=0),
    max_price: float | None = Query(None, ge=0),
    limit: int = Query(50, ge=1, le=100),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    """EQS — equity screener over FMP free fields + cached fundamentals."""
    return await screener_svc.run_screener(
        settings,
        cache,
        sector=sector,
        industry=industry,
        exchange=exchange,
        min_market_cap=min_market_cap,
        max_market_cap=max_market_cap,
        min_pe=min_pe,
        max_pe=max_pe,
        min_price=min_price,
        max_price=max_price,
        limit=limit,
    )
