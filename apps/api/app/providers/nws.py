from __future__ import annotations

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

POINTS = "https://api.weather.gov/points/{lat},{lon}"


async def fetch_alerts(settings: Settings, lat: float, lon: float) -> ProviderResult | None:
    """Optional NWS alerts overlay (keyless; User-Agent required)."""
    headers = {"User-Agent": settings.sec_user_agent or "C.A.S.T.L.E. Personal", "Accept": "application/geo+json"}
    async with httpx.AsyncClient(timeout=12.0, headers=headers, follow_redirects=True) as client:
        try:
            pts = await client.get(POINTS.format(lat=round(lat, 4), lon=round(lon, 4)))
            if pts.status_code >= 400:
                return ProviderResult(
                    data={"alerts": []},
                    provider="nws",
                    mode="UNAVAILABLE",
                    detail=f"NWS points HTTP {pts.status_code}",
                )
            props = (pts.json().get("properties") or {})
            county = props.get("county")
            alerts_url = None
            if county:
                # Use active alerts for point
                alerts_url = f"https://api.weather.gov/alerts/active?point={lat},{lon}"
            else:
                alerts_url = f"https://api.weather.gov/alerts/active?point={lat},{lon}"
            al = await client.get(alerts_url)
            if al.status_code >= 400:
                return ProviderResult(
                    data={"alerts": [], "location_label": props.get("relativeLocation", {}).get("properties", {}).get("city")},
                    provider="nws",
                    mode="UNAVAILABLE",
                    detail=f"NWS alerts HTTP {al.status_code}",
                )
            features = al.json().get("features") or []
            alerts = []
            for f in features[:12]:
                p = f.get("properties") or {}
                alerts.append(
                    {
                        "event": p.get("event") or "Alert",
                        "headline": p.get("headline"),
                        "ends": p.get("ends") or p.get("expires"),
                    }
                )
            rel = ((props.get("relativeLocation") or {}).get("properties") or {})
            label = ", ".join(x for x in [rel.get("city"), rel.get("state")] if x) or None
            return ProviderResult(
                data={"alerts": alerts, "location_label": label},
                provider="nws",
                mode="LIVE",
                detail=f"NWS active alerts · {len(alerts)}",
            )
        except httpx.HTTPError as exc:
            return ProviderResult(
                data={"alerts": []},
                provider="nws",
                mode="UNAVAILABLE",
                detail=f"NWS error: {exc.__class__.__name__}",
            )
