from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

BASE = "https://eonet.gsfc.nasa.gov/api/v3/events"


async def fetch_events(limit: int = 40, days: int = 14) -> ProviderResult:
    # Cap cold HAZ gather — sluggish desk UX is a defect
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(BASE, params={"limit": limit, "days": days, "status": "open"})
        if resp.status_code >= 400:
            return ProviderResult(
                data={"events": []},
                provider="eonet",
                mode="UNAVAILABLE",
                detail=f"NASA EONET HTTP {resp.status_code}",
            )
        raw = resp.json().get("events") or []
        events = []
        for ev in raw[:limit]:
            cats = ev.get("categories") or []
            cat = cats[0].get("title") if cats else "event"
            geos = ev.get("geometry") or []
            lat = lon = occurred = None
            if geos:
                g = geos[-1]
                coords = g.get("coordinates") or [None, None]
                # EONET geometry: Point [lon, lat] or Polygon
                if isinstance(coords[0], (int, float)):
                    lon, lat = coords[0], coords[1] if len(coords) > 1 else None
                elif isinstance(coords[0], list) and coords[0]:
                    # take first ring point
                    pt = coords[0][0] if isinstance(coords[0][0], list) else coords[0]
                    if isinstance(pt, list) and len(pt) >= 2:
                        lon, lat = pt[0], pt[1]
                occurred = g.get("date")
            sources = ev.get("sources") or []
            url = sources[0].get("url") if sources else None
            events.append(
                {
                    "id": str(ev.get("id") or ""),
                    "source": "eonet",
                    "category": str(cat).lower().replace(" ", "_"),
                    "title": ev.get("title") or "EONET event",
                    "severity": None,
                    "lat": lat,
                    "lon": lon,
                    "occurred_at": occurred,
                    "url": url,
                    "summary": ev.get("description"),
                }
            )
        return ProviderResult(
            data={"events": events},
            provider="eonet",
            mode="LIVE",
            detail=f"NASA EONET open events · {len(events)}",
        )
