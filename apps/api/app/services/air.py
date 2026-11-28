from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import airplanes_live, opensky
from app.providers.base import meta_dict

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

    result = await opensky.fetch_states(bbox, cargo_only=cargo_only)
    if result.mode == "UNAVAILABLE" or not (result.data.get("aircraft") or []):
        fallback = await airplanes_live.fetch_states(bbox, cargo_only=cargo_only)
        if fallback.mode != "UNAVAILABLE":
            detail = f"{result.detail}; fallback {fallback.detail}"
            result = fallback
            result.detail = detail
        elif result.mode == "UNAVAILABLE":
            # keep opensky unavailable detail; append fallback miss
            result.detail = f"{result.detail}; {fallback.detail}"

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
