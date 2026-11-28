from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import alpaca, stub
from app.providers.base import meta_dict

VALID_RANGES = {"1D", "1W", "1M", "1Y", "5Y"}


async def get_bars(
    settings: Settings, cache: SQLiteTTLCache, ticker: str, range_key: str
) -> dict[str, Any]:
    range_key = range_key.upper()
    if range_key not in VALID_RANGES:
        range_key = "1M"
    key = f"bars:{ticker.upper()}:{range_key}"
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

    ttl = settings.ttl_bars_intraday if range_key in {"1D", "1W"} else settings.ttl_bars_daily
    result = await alpaca.fetch_bars(settings, ticker, range_key)
    if result is None or result.mode == "UNAVAILABLE" or not result.data.get("bars"):
        result = stub.stub_bars(ticker, range_key)

    fetched_at = cache.set(key, result.data, ttl, provider=result.provider)
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=ttl,
        detail=result.detail,
    )
    return out
