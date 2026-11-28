from __future__ import annotations

import asyncio
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import airplanes_live, opensky
from app.providers.base import ProviderResult, meta_dict
from app.providers.concurrency import limited

# Default: Northeast corridor / NYC FIR slice
DEFAULT_BBOX = (38.5, -77.5, 42.5, -71.0)


def parse_bbox(raw: str | None) -> tuple[float, float, float, float] | None:
    if not raw:
        return DEFAULT_BBOX
    if raw.strip().upper() in {"ALL", "WORLD", "*"}:
        return None
    parts = [p.strip() for p in raw.split(",")]
    if len(parts) != 4:
        return DEFAULT_BBOX
    try:
        return tuple(float(p) for p in parts)  # type: ignore[return-value]
    except ValueError:
        return DEFAULT_BBOX


def _ac_count(result: ProviderResult | None) -> int:
    if result is None:
        return 0
    return len((result.data or {}).get("aircraft") or [])


async def get_air(
    settings: Settings,
    cache: SQLiteTTLCache,
    *,
    bbox_raw: str | None = None,
    cargo_only: bool = True,
) -> dict[str, Any]:
    bbox = parse_bbox(bbox_raw)
    filt = "cargo" if cargo_only else "all"
    bbox_key = "world" if bbox is None else f"{bbox[0]:.2f}:{bbox[1]:.2f}:{bbox[2]:.2f}:{bbox[3]:.2f}"
    key = f"air:{filt}:{bbox_key}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (air namespace)",
        )
        return payload

    # Soft stale — keep AIR pane instant across short TTL misses
    stale = cache.get_stale(key, max_stale_seconds=180)
    if stale and stale.get("expired"):
        payload = dict(stale["payload"])
        payload["meta"] = meta_dict(
            provider=stale.get("provider") or "cache",
            mode="DELAYED",
            cached=True,
            fetched_at=stale["fetched_at"],
            ttl_seconds=stale["ttl_seconds"],
            detail="Stale AIR cache while upstream refresh pending",
        )
        asyncio.create_task(_refresh_air(settings, cache, bbox, cargo_only, key, filt))
        return payload

    result = await _fetch_air(bbox, cargo_only)

    payload = {
        "bbox": list(bbox) if bbox else None,
        "filter": filt,
        "aircraft": result.data.get("aircraft") or [],
    }
    # Avoid caching hard misses so transient OpenSky timeouts can recover via fallback
    ttl = settings.ttl_air if result.mode != "UNAVAILABLE" else 5
    fetched_at = cache.set(key, payload, ttl, provider=result.provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=result.provider,
            mode=result.mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=ttl,
            detail=result.detail,
        ),
    }


async def _refresh_air(
    settings: Settings,
    cache: SQLiteTTLCache,
    bbox: tuple[float, float, float, float] | None,
    cargo_only: bool,
    key: str,
    filt: str,
) -> None:
    try:
        result = await _fetch_air(bbox, cargo_only)
        payload = {
            "bbox": list(bbox) if bbox else None,
            "filter": filt,
            "aircraft": result.data.get("aircraft") or [],
        }
        ttl = settings.ttl_air if result.mode != "UNAVAILABLE" else 5
        cache.set(key, payload, ttl, provider=result.provider)
    except Exception:  # noqa: BLE001
        return


async def _fetch_air(
    bbox: tuple[float, float, float, float] | None,
    cargo_only: bool,
) -> ProviderResult:
    """Race OpenSky + airplanes.live — don't wait out OpenSky ConnectTimeout when fallback is ready."""
    empty = {
        "aircraft": [],
        "bbox": list(bbox) if bbox else None,
        "filter": "cargo" if cargo_only else "all",
    }
    # Phase 12: concurrency-gated upstreams (Intel Efficiency)
    os_task = asyncio.create_task(limited(opensky.fetch_states(bbox, cargo_only=cargo_only)))
    al_task = asyncio.create_task(limited(airplanes_live.fetch_states(bbox, cargo_only=cargo_only)))

    done, pending = await asyncio.wait(
        {os_task, al_task},
        return_when=asyncio.FIRST_COMPLETED,
        timeout=8.0,
    )

    os_res: ProviderResult | None = None
    al_res: ProviderResult | None = None

    def _absorb(task: asyncio.Task, label: str) -> ProviderResult | None:
        try:
            return task.result()
        except Exception as exc:  # noqa: BLE001
            return ProviderResult(
                data=dict(empty),
                provider=label,
                mode="UNAVAILABLE",
                detail=f"{label} error: {exc.__class__.__name__}",
            )

    for task in done:
        if task is os_task:
            os_res = _absorb(task, "opensky")
        else:
            al_res = _absorb(task, "adsb_lol")

    winner = None
    if os_res is not None and os_res.mode != "UNAVAILABLE" and _ac_count(os_res) > 0:
        winner = os_res
    elif al_res is not None and al_res.mode != "UNAVAILABLE" and _ac_count(al_res) > 0:
        winner = al_res

    if winner is None and pending:
        try:
            done2, still = await asyncio.wait(pending, timeout=3.0)
            for task in still:
                task.cancel()
            for task in done2:
                if task is os_task:
                    os_res = _absorb(task, "opensky")
                else:
                    al_res = _absorb(task, "adsb_lol")
        except Exception:  # noqa: BLE001
            for task in pending:
                task.cancel()
    else:
        for task in pending:
            task.cancel()

    if os_res is not None and os_res.mode != "UNAVAILABLE" and _ac_count(os_res) > 0:
        return os_res
    if al_res is not None and al_res.mode != "UNAVAILABLE" and _ac_count(al_res) > 0:
        if os_res is not None:
            al_res.detail = f"{os_res.detail}; fallback {al_res.detail}"
        return al_res
    if os_res is not None and os_res.mode != "UNAVAILABLE":
        return os_res
    if al_res is not None:
        if os_res is not None:
            al_res.detail = f"{os_res.detail}; {al_res.detail}"
        return al_res
    return ProviderResult(
        data=dict(empty),
        provider="air",
        mode="UNAVAILABLE",
        detail="AIR upstreams unavailable",
    )
