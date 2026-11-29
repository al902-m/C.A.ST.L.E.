"""Cloudflare Radar — internet outage annotations (GEO / RISK infrastructure signal)."""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

OUTAGES_URL = "https://api.cloudflare.com/client/v4/radar/annotations/outages"

# Rough ISO-3166-1 alpha-2 centroids for map placement (open heuristic)
_ISO_CENTROIDS: dict[str, tuple[float, float]] = {
    "AF": (33.9, 67.7),
    "AU": (-25.3, 133.8),
    "BD": (23.7, 90.4),
    "BR": (-14.2, -51.9),
    "CA": (56.1, -106.3),
    "CD": (-4.0, 21.8),
    "CN": (35.9, 104.2),
    "CO": (4.6, -74.3),
    "CU": (21.5, -78.0),
    "DE": (51.2, 10.4),
    "EG": (26.8, 30.8),
    "ES": (40.5, -3.7),
    "ET": (9.1, 40.5),
    "FR": (46.2, 2.2),
    "GB": (55.4, -3.4),
    "ID": (-0.8, 113.9),
    "IN": (20.6, 78.9),
    "IQ": (33.2, 43.7),
    "IR": (32.4, 53.7),
    "IT": (41.9, 12.6),
    "JP": (36.2, 138.3),
    "KE": (-0.0, 37.9),
    "KR": (35.9, 127.8),
    "LB": (33.9, 35.9),
    "LY": (26.3, 17.2),
    "MM": (21.9, 95.9),
    "MX": (23.6, -102.5),
    "NG": (9.1, 8.7),
    "PK": (30.4, 69.3),
    "PL": (51.9, 19.1),
    "PS": (31.9, 35.2),
    "QA": (25.3, 51.2),
    "RU": (61.5, 105.3),
    "SA": (23.9, 45.1),
    "SD": (12.9, 30.2),
    "SO": (5.2, 46.2),
    "SS": (6.9, 31.3),
    "SY": (34.8, 38.9),
    "TR": (38.9, 35.2),
    "UA": (48.4, 31.2),
    "US": (37.1, -95.7),
    "VE": (6.4, -66.6),
    "VN": (14.1, 108.3),
    "YE": (15.6, 48.5),
    "ZA": (-30.6, 22.9),
}


def _loc_centroid(code: str | None) -> tuple[float | None, float | None]:
    if not code:
        return None, None
    return _ISO_CENTROIDS.get(code.upper(), (None, None))


async def fetch_outages(settings: Settings, *, limit: int = 30) -> ProviderResult:
    token = (settings.cloudflare_api_token or "").strip()
    if not token:
        return ProviderResult(
            data={"events": []},
            provider="cf_radar",
            mode="UNAVAILABLE",
            detail="CLOUDFLARE_API_TOKEN missing — create Radar Read token at dash.cloudflare.com",
        )

    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    params = {"limit": limit, "dateRange": "7d", "format": "json"}
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(OUTAGES_URL, headers=headers, params=params)
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"events": []},
            provider="cf_radar",
            mode="UNAVAILABLE",
            detail=f"Cloudflare Radar {type(exc).__name__}",
        )

    if resp.status_code >= 400:
        return ProviderResult(
            data={"events": []},
            provider="cf_radar",
            mode="UNAVAILABLE",
            detail=f"Cloudflare Radar HTTP {resp.status_code}",
        )

    try:
        body = resp.json()
    except Exception:  # noqa: BLE001
        return ProviderResult(
            data={"events": []},
            provider="cf_radar",
            mode="UNAVAILABLE",
            detail="Cloudflare Radar invalid JSON",
        )

    if not body.get("success", True):
        errs = body.get("errors") or []
        return ProviderResult(
            data={"events": []},
            provider="cf_radar",
            mode="UNAVAILABLE",
            detail=f"Cloudflare Radar API error · {errs[:1]}",
        )

    annotations = ((body.get("result") or {}).get("annotations")) or []
    events: list[dict[str, Any]] = []
    for ann in annotations[:limit]:
        if not isinstance(ann, dict):
            continue
        locs = ann.get("locations") or []
        loc_code = locs[0] if locs else None
        loc_name = None
        details = ann.get("locationsDetails") or []
        if isinstance(details, list) and details:
            detail0 = details[0] if isinstance(details[0], dict) else {}
            if not loc_code:
                loc_code = detail0.get("code")
            loc_name = detail0.get("name")
        lat, lon = _loc_centroid(str(loc_code) if loc_code else None)
        outage = ann.get("outage") or {}
        cause = outage.get("outageCause") if isinstance(outage, dict) else None
        otype = outage.get("outageType") if isinstance(outage, dict) else None
        desc = ann.get("description") or ann.get("scope") or "Internet outage"
        region = loc_name or loc_code or "GLOBAL"
        title = f"{region} · {desc}"[:140]
        sev = "ELEVATED" if otype in ("NATIONWIDE", "REGIONAL") else "WATCH"
        if cause in ("MILITARY_ACTION", "GOVERNMENT_DIRECTED", "CYBERATTACK", "BLOCKING"):
            sev = "ALERT"
        asns = ann.get("asns") or []
        events.append(
            {
                "id": f"cf-{ann.get('id') or title}",
                "category": ["GEOPOLITICAL"],
                "title": title,
                "severity": sev,
                "lat": lat,
                "lon": lon,
                "started_at": ann.get("startDate"),
                "ended_at": ann.get("endDate"),
                "source": "cf_radar",
                "url": ann.get("linkedUrl") or "https://radar.cloudflare.com/",
                "summary": (
                    f"outageType={otype or '—'} · cause={cause or 'UNKNOWN'} · "
                    "infrastructure signal (not event attribution)"
                ),
                "outage_cause": cause,
                "outage_type": otype,
                "location_code": loc_code,
                "location_name": loc_name,
                "scope": ann.get("scope"),
                "asns": asns[:8] if isinstance(asns, list) else [],
            }
        )

    return ProviderResult(
        data={"events": events},
        provider="cf_radar",
        mode="LIVE" if events else "DELAYED",
        detail=f"Cloudflare Radar outages · {len(events)} · 7d",
    )
