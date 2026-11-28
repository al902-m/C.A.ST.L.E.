from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import threat as threat_svc

router = APIRouter(prefix="/v1", tags=["threat"])


@router.get("/threat")
async def threat(
    context: str | None = Query(
        None,
        description="equity | natural | maritime | geopolitical | weather",
    ),
    ticker: str | None = Query(None),
    subject: str | None = Query(None, description="Event/keyword subject when not equity"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await threat_svc.get_threat(
        settings,
        cache,
        context=context,
        ticker=ticker,
        subject=subject,
    )
