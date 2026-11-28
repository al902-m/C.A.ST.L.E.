from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import finnhub, stub
from app.providers.base import meta_dict


async def get_news(
    settings: Settings, cache: SQLiteTTLCache, ticker: str | None
) -> dict[str, Any]:
    key = f"news:{(ticker or 'MARKET').upper()}"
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

    result = await finnhub.fetch_news(settings, ticker)
    if result is None or result.mode == "UNAVAILABLE":
        result = stub.stub_news(ticker)

    fetched_at = cache.set(key, result.data, settings.ttl_news, provider=result.provider)
    out = dict(result.data)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_news,
        detail=result.detail,
    )
    return out
