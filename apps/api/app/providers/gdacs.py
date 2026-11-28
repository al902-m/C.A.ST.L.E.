from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

# GDACS public JSON list (keyless)
URL = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"


async def fetch_events(limit: int = 40) -> ProviderResult:
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(
                URL,
                params={
                    "eventlist": "EQ,TC,FL,VO,WF,DR",
                    "fromamount": 0,
                    "toamount": max(limit, 20),
                },
            )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"events": []},
            provider="gdacs",
            mode="UNAVAILABLE",
            detail=f"GDACS {type(exc).__name__}",
        )

    if resp.status_code >= 400:
        return ProviderResult(
            data={"events": []},
            provider="gdacs",
            mode="UNAVAILABLE",
            detail=f"GDACS HTTP {resp.status_code}",
        )

    try:
        body = resp.json()
    except Exception:
        return ProviderResult(
            data={"events": []},
            provider="gdacs",
            mode="UNAVAILABLE",
            detail="GDACS invalid JSON",
        )

    features = body.get("features") or body.get("events") or []
    if isinstance(body, list):
        features = body
    events = []
    for feat in features[:limit]:
        if isinstance(feat, dict) and "properties" in feat:
            props = feat.get("properties") or {}
            geom = feat.get("geometry") or {}
            coords = geom.get("coordinates") or [None, None]
            lon = coords[0] if len(coords) > 0 else props.get("longitude")
            lat = coords[1] if len(coords) > 1 else props.get("latitude")
            event_type = props.get("eventtype") or props.get("hazard") or "alert"
            events.append(
                {
                    "id": str(props.get("eventid") or props.get("eventid_no") or feat.get("id") or ""),
                    "source": "gdacs",
                    "category": str(event_type).lower(),
                    "title": props.get("name") or props.get("htmldescription") or "GDACS event",
                    "severity": props.get("alertlevel") or props.get("severity"),
                    "lat": lat,
                    "lon": lon,
                    "occurred_at": props.get("fromdate") or props.get("todate"),
                    "url": props.get("url") or props.get("link"),
                    "summary": props.get("description") or props.get("htmldescription"),
                }
            )
        elif isinstance(feat, dict):
            events.append(
                {
                    "id": str(feat.get("eventid") or feat.get("id") or ""),
                    "source": "gdacs",
                    "category": str(feat.get("eventtype") or "alert").lower(),
                    "title": feat.get("name") or feat.get("title") or "GDACS event",
                    "severity": feat.get("alertlevel"),
                    "lat": feat.get("latitude") or feat.get("lat"),
                    "lon": feat.get("longitude") or feat.get("lon"),
                    "occurred_at": feat.get("fromdate"),
                    "url": feat.get("url"),
                    "summary": feat.get("description"),
                }
            )
    return ProviderResult(
        data={"events": events},
        provider="gdacs",
        mode="LIVE" if events else "UNAVAILABLE",
        detail=f"GDACS event list · {len(events)}",
    )
