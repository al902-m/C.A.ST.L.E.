from __future__ import annotations

import asyncio
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import eonet, firms, gdacs, usgs
from app.providers.base import meta_dict
from app.providers.concurrency import limited

# Desk budget for cold HAZ — don't stall on a single slow free feed
_HAZ_BUDGET_S = 8.0


async def get_hazards(settings: Settings, cache: SQLiteTTLCache) -> dict[str, Any]:
    key = "haz:combined:v2"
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

    # Soft stale while slow free feeds refresh
    stale = cache.get_stale(key, max_stale_seconds=1800)
    if stale and stale.get("expired"):
        payload = dict(stale["payload"])
        payload["meta"] = meta_dict(
            provider=stale.get("provider") or "cache",
            mode="DELAYED",
            cached=True,
            fetched_at=stale["fetched_at"],
            ttl_seconds=stale["ttl_seconds"],
            detail="Stale HAZ cache while upstream refresh pending",
        )
        asyncio.create_task(_refresh_hazards(settings, cache, key))
        return payload

    return await _fetch_and_store(settings, cache, key)


async def _refresh_hazards(settings: Settings, cache: SQLiteTTLCache, key: str) -> None:
    try:
        await _fetch_and_store(settings, cache, key)
    except Exception:  # noqa: BLE001
        return


async def _fetch_and_store(
    settings: Settings, cache: SQLiteTTLCache, key: str
) -> dict[str, Any]:
    # Phase 12: CASTLE_FETCH_CONCURRENCY gates parallel upstreams (Intel Efficiency)
    # FIRMS optional — UNAVAILABLE when MAP_KEY missing (does not break HAZ)
    tasks = {
        asyncio.create_task(limited(usgs.fetch_quakes()), name="usgs"): "usgs",
        asyncio.create_task(limited(eonet.fetch_events()), name="eonet"): "eonet",
        asyncio.create_task(limited(gdacs.fetch_events()), name="gdacs"): "gdacs",
        asyncio.create_task(limited(firms.fetch_fires(settings)), name="firms"): "firms",
    }
    done, pending = await asyncio.wait(set(tasks), timeout=_HAZ_BUDGET_S)
    for task in pending:
        task.cancel()

    events: list[dict[str, Any]] = []
    providers: list[str] = []
    details: list[str] = []
    finished_names: set[str] = set()

    for task in done:
        name = tasks[task]
        finished_names.add(name)
        try:
            result = task.result()
        except Exception as exc:  # noqa: BLE001
            details.append(f"{name} error: {type(exc).__name__}")
            continue
        if result.mode == "UNAVAILABLE":
            details.append(result.detail or result.provider)
            continue
        providers.append(result.provider)
        events.extend(result.data.get("events") or [])
        if result.detail:
            details.append(result.detail)

    for name in ("usgs", "eonet", "gdacs", "firms"):
        if name not in finished_names:
            details.append(f"{name} budget-skip ({_HAZ_BUDGET_S:.0f}s)")

    def _sort_key(ev: dict[str, Any]) -> str:
        return ev.get("occurred_at") or ""

    events.sort(key=_sort_key, reverse=True)
    events = events[:100]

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
