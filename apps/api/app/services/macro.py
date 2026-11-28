from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import boc, fred, stub
from app.providers.base import meta_dict


async def get_series(
    settings: Settings, cache: SQLiteTTLCache, series_id: str
) -> dict[str, Any]:
    sid = series_id.upper()
    key = f"macro:{sid}"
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

    result = None
    if boc.looks_like_boc(sid) and not settings.fred_configured:
        result = await boc.fetch_series(sid)
    if result is None:
        result = await fred.fetch_series(settings, sid)
    if result is None or result.mode == "UNAVAILABLE" or not result.data:
        # try BoC even if FRED failed for FX-like ids
        if boc.looks_like_boc(sid):
            boc_result = await boc.fetch_series(sid)
            if boc_result and boc_result.mode != "UNAVAILABLE":
                result = boc_result
    if result is None or result.mode == "UNAVAILABLE" or not result.data:
        result = stub.stub_macro(sid)

    fetched_at = cache.set(key, result.data, settings.ttl_macro, provider=result.provider)
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_macro,
        detail=result.detail,
    )
    return out


async def get_yield_curve(settings: Settings, cache: SQLiteTTLCache) -> dict[str, Any]:
    key = "macro:yield_curve:UST"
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

    result = await fred.fetch_yield_curve(settings)
    if result is None or result.mode == "UNAVAILABLE" or not result.data.get("points"):
        # stub curve
        from app.providers.base import ProviderResult

        result = ProviderResult(
            data={
                "curve": "UST",
                "points": [
                    {"tenor": "2Y", "series_id": "DGS2", "date": None, "value": 4.1},
                    {"tenor": "5Y", "series_id": "DGS5", "date": None, "value": 4.2},
                    {"tenor": "10Y", "series_id": "DGS10", "date": None, "value": 4.3},
                    {"tenor": "30Y", "series_id": "DGS30", "date": None, "value": 4.5},
                ],
            },
            provider="stub",
            mode="STUB",
            detail="Yield curve stub — set FRED_API_KEY",
        )

    fetched_at = cache.set(key, result.data, settings.ttl_macro, provider=result.provider)
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_macro,
        detail=result.detail,
    )
    return out
