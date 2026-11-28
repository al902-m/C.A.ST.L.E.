from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import alpaca, finnhub, stub
from app.providers.base import meta_dict


async def get_quote(settings: Settings, cache: SQLiteTTLCache, ticker: str) -> dict[str, Any]:
    key = f"quote:{ticker.upper()}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or payload.get("meta", {}).get("provider", "cache"),
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit",
        )
        return payload

    result = await alpaca.fetch_quote(settings, ticker)
    if result is None or result.mode == "UNAVAILABLE" or not result.data or result.data.get("last") is None:
        result = await finnhub.fetch_quote(settings, ticker)
    elif result.data.get("change_pct") is None or result.data.get("volume") is None:
        # Alpaca IEX latest quote often omits change/volume — blend Finnhub fields
        enrich = await finnhub.fetch_quote(settings, ticker)
        if enrich and enrich.mode != "UNAVAILABLE" and enrich.data:
            for field in ("change", "change_pct", "volume", "last"):
                if result.data.get(field) is None and enrich.data.get(field) is not None:
                    result.data[field] = enrich.data[field]
            result.detail = (result.detail or "") + " + Finnhub chg/vol"
            result.provider = f"{result.provider}+finnhub"

    if result is None or result.mode == "UNAVAILABLE" or not result.data:
        result = stub.stub_quote(ticker)

    fetched_at = cache.set(key, result.data, settings.ttl_quote, provider=result.provider)
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_quote,
        detail=result.detail,
    )
    return out
