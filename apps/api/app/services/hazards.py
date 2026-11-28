from __future__ import annotations

import asyncio
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import eonet, gdacs, usgs
from app.providers.base import meta_dict


async def get_hazards(settings: Settings, cache: SQLiteTTLCache) -> dict[str, Any]:
    key = "haz:combined:v1"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (haz namespace)",
        )
        return payload

    gathered = await asyncio.gather(
        usgs.fetch_quakes(),
        eonet.fetch_events(),
        gdacs.fetch_events(),
        return_exceptions=True,
    )

    events: list[dict[str, Any]] = []
    providers: list[str] = []
    details: list[str] = []
    for name, result in zip(("usgs", "eonet", "gdacs"), gathered):
        if isinstance(result, BaseException):
            details.append(f"{name} error: {type(result).__name__}")
            continue
        if result.mode == "UNAVAILABLE":
            details.append(result.detail or result.provider)
            continue
        providers.append(result.provider)
        events.extend(result.data.get("events") or [])
        if result.detail:
            details.append(result.detail)

    # Sort newest-ish first when timestamps present
    def _sort_key(ev: dict[str, Any]) -> str:
        return ev.get("occurred_at") or ""

    events.sort(key=_sort_key, reverse=True)
    events = events[:80]

    provider = "+".join(providers) if providers else "hazards"
    mode = "LIVE" if providers else "UNAVAILABLE"
    payload = {"events": events}
    fetched_at = cache.set(key, payload, settings.ttl_hazards, provider=provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=provider,
            mode=mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=settings.ttl_hazards,
            detail="; ".join(details) if details else None,
        ),
    }
