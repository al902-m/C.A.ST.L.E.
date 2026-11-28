from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import edgar, fmp, stub
from app.providers.base import meta_dict
from app.services.budget import FmpBudget


async def get_fundamentals(
    settings: Settings, cache: SQLiteTTLCache, ticker: str
) -> dict[str, Any]:
    key = f"fundamentals:{ticker.upper()}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit",
        )
        return payload

    budget = FmpBudget(cache, settings)
    result = None
    if settings.fmp_configured and budget.can_call():
        result = await fmp.fetch_fundamentals(settings, ticker)
        if result and result.mode != "UNAVAILABLE" and result.data:
            budget.record(1)
    if result is None or result.mode == "UNAVAILABLE" or not result.data:
        # EDGAR fallback (or if FMP budget exhausted)
        result = await edgar.fetch_fundamentals(settings, ticker)
        if (
            settings.fmp_configured
            and not budget.can_call()
            and result
            and result.mode != "UNAVAILABLE"
        ):
            result.detail = (result.detail or "") + f" | FMP budget exhausted ({budget.used}/{settings.fmp_daily_budget})"
    if result is None or result.mode == "UNAVAILABLE" or not result.data:
        result = stub.stub_fundamentals(ticker)

    fetched_at = cache.set(
        key, result.data, settings.ttl_fundamentals, provider=result.provider
    )
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_fundamentals,
        detail=result.detail,
    )
    return out
