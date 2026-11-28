from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import aisstream, open_waters
from app.providers.base import meta_dict

# Default bbox: New York Harbor approaches (dense traffic for demos)
DEFAULT_BBOX = (40.40, -74.30, 40.90, -73.70)


def parse_bbox(raw: str | None) -> tuple[float, float, float, float]:
    if not raw:
        return DEFAULT_BBOX
    parts = [p.strip() for p in raw.split(",")]
    if len(parts) != 4:
        return DEFAULT_BBOX
    try:
        vals = tuple(float(p) for p in parts)
    except ValueError:
        return DEFAULT_BBOX
    return vals  # type: ignore[return-value]


async def get_ais(
    settings: Settings,
    cache: SQLiteTTLCache,
    bbox_raw: str | None = None,
) -> dict[str, Any]:
    bbox = parse_bbox(bbox_raw)
    # Cache key must NOT include any secret; only bbox + which path
    path = "aisstream" if settings.aisstream_configured else "open_waters"
    key = f"ais:{path}:{bbox[0]:.3f}:{bbox[1]:.3f}:{bbox[2]:.3f}:{bbox[3]:.3f}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (ais namespace)",
        )
        return payload

    result = None
    if settings.aisstream_configured:
        result = await aisstream.fetch_vessels_snapshot(settings, bbox)
        # Fall through to Open Waters only when aisstream is unavailable — never expose key.
        # Keep provider=aisstream on a successful (even empty) WS snapshot so the
        # primary path is observable when AISSTREAM_API_KEY is SET.
        if result is None or result.mode == "UNAVAILABLE":
            fallback = await open_waters.fetch_vessels(bbox)
            detail = (
                f"{result.detail}; fallback {fallback.detail}"
                if result is not None
                else f"aisstream unavailable; fallback {fallback.detail}"
            )
            result = fallback
            result.detail = detail
    else:
        result = await open_waters.fetch_vessels(bbox)

    payload = {
        "bbox": list(bbox),
        "vessels": result.data.get("vessels") or [],
    }
    fetched_at = cache.set(key, payload, settings.ttl_ais, provider=result.provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=result.provider,
            mode=result.mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=settings.ttl_ais,
            detail=result.detail,
        ),
    }
