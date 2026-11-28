from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import alpaca, finnhub, stub, twelvedata
from app.providers.base import ProviderResult, meta_dict

VALID_RANGES = {"1D", "1W", "1M", "1Y", "5Y"}


def _empty_or_bad(result: ProviderResult | None) -> bool:
    if result is None:
        return True
    if result.mode == "UNAVAILABLE":
        return True
    bars = (result.data or {}).get("bars")
    return not bars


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
        # Re-fetch if a prior empty/stub was cached when live keys exist
        cached_bars = payload.get("bars") or []
        cached_provider = hit.get("provider") or ""
        if cached_bars and cached_provider != "stub":
            payload["meta"] = meta_dict(
                provider=cached_provider or "cache",
                mode="CACHE",
                cached=True,
                fetched_at=hit["fetched_at"],
                ttl_seconds=hit["ttl_seconds"],
                detail="SQLite TTL cache hit",
            )
            return payload
        # Fall through to live providers when cache is empty or stub

    ttl = settings.ttl_bars_intraday if range_key in {"1D", "1W"} else settings.ttl_bars_daily

    result = await alpaca.fetch_bars(settings, ticker, range_key)
    detail_chain: list[str] = []
    if _empty_or_bad(result):
        if result is not None:
            detail_chain.append(f"alpaca:{result.detail or result.mode}")
        result = await finnhub.fetch_bars(settings, ticker, range_key)
    if _empty_or_bad(result):
        if result is not None:
            detail_chain.append(f"finnhub:{result.detail or result.mode}")
        result = await twelvedata.fetch_bars(settings, ticker, range_key)
    if _empty_or_bad(result):
        if result is not None:
            detail_chain.append(f"twelvedata:{result.detail or result.mode}")
        result = stub.stub_bars(ticker, range_key)
        if detail_chain:
            result.detail = (
                (result.detail or "stub bars")
                + " | fallback after empty: "
                + " → ".join(detail_chain)
            )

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
