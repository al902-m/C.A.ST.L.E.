from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.mnemonics import RISK_CATEGORIES
from app.services import risk as risk_svc

router = APIRouter(prefix="/v1", tags=["risk"])


@router.get("/risk")
async def risk(
    categories: str | None = Query(
        None,
        description="Comma-separated: NATURAL,GEOPOLITICAL,MARITIME,WEATHER",
    ),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    cats = None
    if categories:
        cats = [c.strip().upper() for c in categories.split(",") if c.strip()]
        cats = [c for c in cats if c in RISK_CATEGORIES] or None
    return await risk_svc.get_risk(settings, cache, cats)
