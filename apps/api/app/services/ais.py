from __future__ import annotations

import asyncio
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import aisstream, open_waters
from app.providers.base import ProviderResult, meta_dict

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


def _vessel_count(result: ProviderResult | None) -> int:
    if result is None:
        return 0
    return len((result.data or {}).get("vessels") or [])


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

    # Soft stale hit — serve immediately so AIS pane never waits on cold WS
    stale = cache.get_stale(key, max_stale_seconds=600)
    if stale and stale.get("expired"):
        payload = dict(stale["payload"])
        payload["meta"] = meta_dict(
            provider=stale.get("provider") or "cache",
            mode="DELAYED",
            cached=True,
            fetched_at=stale["fetched_at"],
            ttl_seconds=stale["ttl_seconds"],
            detail="Stale AIS cache while upstream refresh pending",
        )
        # Fire-and-forget refresh so next open is warm (best-effort)
        asyncio.create_task(_refresh_ais(settings, cache, bbox, key))
        return payload

    result = await _fetch_ais(settings, bbox)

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


async def _refresh_ais(
    settings: Settings,
    cache: SQLiteTTLCache,
    bbox: tuple[float, float, float, float],
    key: str,
) -> None:
    try:
        result = await _fetch_ais(settings, bbox)
        payload = {
            "bbox": list(bbox),
            "vessels": result.data.get("vessels") or [],
        }
        cache.set(key, payload, settings.ttl_ais, provider=result.provider)
    except Exception:  # noqa: BLE001 — background refresh must never raise into the loop
        return


async def _fetch_ais(
    settings: Settings,
    bbox: tuple[float, float, float, float],
) -> ProviderResult:
    """Race aisstream WS (budgeted) with Open Waters HTTP — never stall ~30s."""
    if not settings.aisstream_configured:
        return await open_waters.fetch_vessels(bbox)

    ais_task = asyncio.create_task(
        aisstream.fetch_vessels_snapshot(
            settings, bbox, listen_seconds=3.0, open_timeout=8.0
        )
    )
    ow_task = asyncio.create_task(open_waters.fetch_vessels(bbox))

    done, pending = await asyncio.wait(
        {ais_task, ow_task},
        return_when=asyncio.FIRST_COMPLETED,
        timeout=10.0,
    )

    ais_res: ProviderResult | None = None
    ow_res: ProviderResult | None = None

    for task in done:
        try:
            val = task.result()
        except Exception as exc:  # noqa: BLE001
            if task is ais_task:
                ais_res = ProviderResult(
                    data={"vessels": [], "bbox": list(bbox)},
                    provider="aisstream",
                    mode="UNAVAILABLE",
                    detail=f"aisstream failed ({exc.__class__.__name__})",
                )
            else:
                ow_res = ProviderResult(
                    data={"vessels": [], "bbox": list(bbox)},
                    provider="open_waters",
                    mode="UNAVAILABLE",
                    detail=f"Open Waters failed ({exc.__class__.__name__})",
                )
            continue
        if task is ais_task:
            ais_res = val
        else:
            ow_res = val

    # Give the slower sibling a short grace if the winner was empty/unavailable
    winner = None
    if ais_res is not None and ais_res.mode != "UNAVAILABLE" and _vessel_count(ais_res) > 0:
        winner = ais_res
    elif ow_res is not None and ow_res.mode != "UNAVAILABLE" and _vessel_count(ow_res) > 0:
        winner = ow_res

    if winner is None and pending:
        try:
            done2, still = await asyncio.wait(pending, timeout=4.0)
            for task in still:
                task.cancel()
            for task in done2:
                try:
                    val = task.result()
                except Exception:  # noqa: BLE001
                    continue
                if task is ais_task:
                    ais_res = val
                else:
                    ow_res = val
        except Exception:  # noqa: BLE001
            for task in pending:
                task.cancel()
    else:
        for task in pending:
            task.cancel()

    # Prefer aisstream when it produced vessels; else Open Waters; else best effort
    if ais_res is not None and ais_res.mode != "UNAVAILABLE" and _vessel_count(ais_res) > 0:
        return ais_res
    if ow_res is not None and ow_res.mode != "UNAVAILABLE":
        if ais_res is not None and ais_res.mode == "UNAVAILABLE":
            ow_res.detail = f"{ais_res.detail}; fallback {ow_res.detail}"
        return ow_res
    if ais_res is not None:
        return ais_res
    return ProviderResult(
        data={"vessels": [], "bbox": list(bbox)},
        provider="ais",
        mode="UNAVAILABLE",
        detail="AIS upstreams timed out",
    )
