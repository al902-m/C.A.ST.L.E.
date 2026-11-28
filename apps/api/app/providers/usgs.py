from __future__ import annotations

from datetime import datetime, timezone

import httpx

from app.providers.base import ProviderResult

FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson"


async def fetch_quakes(limit: int = 40) -> ProviderResult:
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(FEED)
        if resp.status_code >= 400:
            return ProviderResult(
                data={"events": []},
                provider="usgs",
                mode="UNAVAILABLE",
                detail=f"USGS HTTP {resp.status_code}",
            )
        features = (resp.json().get("features") or [])[:limit]
        events = []
        for feat in features:
            props = feat.get("properties") or {}
            geom = feat.get("geometry") or {}
            coords = geom.get("coordinates") or [None, None]
            lon = coords[0] if len(coords) > 0 else None
            lat = coords[1] if len(coords) > 1 else None
            ts = props.get("time")
            occurred = None
            if isinstance(ts, (int, float)):
                occurred = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).isoformat()
            mag = props.get("mag")
            events.append(
                {
                    "id": str(feat.get("id") or props.get("code") or props.get("ids") or ""),
                    "source": "usgs",
                    "category": "earthquake",
                    "title": props.get("title") or props.get("place") or "Earthquake",
                    "severity": f"M{mag}" if mag is not None else None,
                    "lat": lat,
                    "lon": lon,
                    "occurred_at": occurred,
                    "url": props.get("url"),
                    "summary": props.get("place"),
                }
            )
        return ProviderResult(
            data={"events": events},
            provider="usgs",
            mode="LIVE",
            detail=f"USGS M2.5+ day feed · {len(events)} events",
        )
