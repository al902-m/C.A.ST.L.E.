"""NET / OUTAGE / RADAR — dedicated Cloudflare Radar connectivity desk."""

from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import cloudflare_radar
from app.providers.base import meta_dict, utcnow_iso
from app.providers.concurrency import limited


def _country_rollup(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for ev in events:
        code = (ev.get("location_code") or "ZZ").upper()
        buckets[code].append(ev)
    rows: list[dict[str, Any]] = []
    for code, group in buckets.items():
        sev_rank = {"ALERT": 3, "ELEVATED": 2, "WATCH": 1}
        top = max(group, key=lambda e: sev_rank.get(str(e.get("severity") or ""), 0))
        name = top.get("location_name") or code
        causes = sorted(
            {
                str(e.get("outage_cause") or "UNKNOWN")
                for e in group
                if e.get("outage_cause")
            }
        )
        types = sorted(
            {
                str(e.get("outage_type") or "")
                for e in group
                if e.get("outage_type")
            }
        )
        rows.append(
            {
                "code": code if code != "ZZ" else None,
                "name": name if code != "ZZ" else "Unlocated / multi-region",
                "count": len(group),
                "severity": top.get("severity"),
                "causes": causes[:6],
                "outage_types": [t for t in types if t][:4],
                "lat": top.get("lat"),
                "lon": top.get("lon"),
            }
        )
    rows.sort(key=lambda r: (-int(r.get("count") or 0), str(r.get("code") or "")))
    return rows


async def get_net(settings: Settings, cache: SQLiteTTLCache) -> dict[str, Any]:
    key = "net:radar:outages:v1"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (net namespace)",
        )
        return payload

    stale = cache.get_stale(key, max_stale_seconds=3600)
    if stale and stale.get("expired"):
        payload = dict(stale["payload"])
        payload["meta"] = meta_dict(
            provider=stale.get("provider") or "cache",
            mode="DELAYED",
            cached=True,
            fetched_at=stale["fetched_at"],
            ttl_seconds=stale["ttl_seconds"],
            detail="Stale NET cache while Radar refresh pending",
        )
        asyncio.create_task(_refresh(settings, cache, key))
        return payload

    return await _fetch_and_store(settings, cache, key)


async def _refresh(settings: Settings, cache: SQLiteTTLCache, key: str) -> None:
    try:
        await _fetch_and_store(settings, cache, key)
    except Exception:  # noqa: BLE001
        return


async def _fetch_and_store(
    settings: Settings, cache: SQLiteTTLCache, key: str
) -> dict[str, Any]:
    result = await limited(cloudflare_radar.fetch_outages(settings, limit=40))
    events = list((result.data or {}).get("events") or [])
    # Normalize for NET desk (connectivity framing, not GEO conflict)
    for ev in events:
        ev.setdefault(
            "purpose",
            "Internet outage / connectivity stress · infrastructure signal",
        )
        ev.setdefault(
            "provenance",
            "open-source / delayed · Cloudflare Radar (not event attribution)",
        )

    countries = _country_rollup(events)
    ttl = getattr(settings, "ttl_net", None) or settings.ttl_cf_radar
    payload = {
        "purpose": "Connectivity · outages · cyber-adjacent infrastructure stress",
        "window": "7d",
        "events": events,
        "countries": countries,
        "configured": settings.cloudflare_radar_configured,
    }
    detail = result.detail
    if result.mode == "UNAVAILABLE" and not settings.cloudflare_radar_configured:
        detail = (
            "CLOUDFLARE_API_TOKEN / cloudflare secret missing — "
            "set Radar Read token in AppData .env or Cloud Agent Secrets"
        )
        # Do not poison the shared NET key with a long-TTL "token missing" payload —
        # first-run / wizard can add CLOUDFLARE_API_TOKEN without wiping cache.
        return {
            **payload,
            "meta": meta_dict(
                provider=result.provider,
                mode=result.mode,
                cached=False,
                fetched_at=utcnow_iso(),
                ttl_seconds=None,
                detail=detail,
            ),
        }
    fetched_at = cache.set(key, payload, ttl, provider=result.provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=result.provider,
            mode=result.mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=ttl,
            detail=detail,
        ),
    }
