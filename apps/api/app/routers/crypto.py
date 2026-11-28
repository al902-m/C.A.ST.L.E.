from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.deps import get_cache, settings_dep
from app.services import crypto as crypto_svc

router = APIRouter(prefix="/v1", tags=["crypto"])


@router.get("/crypto")
async def crypto(
    ids: str | None = Query(None, description="Comma-separated CoinGecko ids"),
    settings: Settings = Depends(settings_dep),
    cache: SQLiteTTLCache = Depends(get_cache),
) -> dict:
    return await crypto_svc.get_crypto(settings, cache, ids)
