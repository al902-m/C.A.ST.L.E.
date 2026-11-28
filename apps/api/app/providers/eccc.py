from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

# MSC GeoMet / citypage is complex; use open Datamart citypage XML via weather.gc.ca
# Lightweight optional overlay: forecast group for a nearby site code when provided.
CITYPAGE = "https://weather.gc.ca/rss/city/{site_code}_e.xml"


async def fetch_city_alerts(site_code: str = "ns-19") -> ProviderResult | None:
    """Optional ECCC RSS alerts (Halifax ns-19 default). Keyless."""
    url = CITYPAGE.format(site_code=site_code)
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        try:
            resp = await client.get(url, headers={"Accept": "application/rss+xml, application/xml, text/xml"})
            if resp.status_code >= 400:
                return ProviderResult(
                    data={"alerts": []},
                    provider="eccc",
                    mode="UNAVAILABLE",
                    detail=f"ECCC citypage HTTP {resp.status_code}",
                )
            text = resp.text
            alerts = []
            # Very light parse: look for warning/watch/advisory in <title>
            import re

            titles = re.findall(r"<title>(.*?)</title>", text, flags=re.I | re.S)
            for t in titles[1:6]:  # skip channel title
                clean = re.sub(r"<[^>]+>", "", t).strip()
                low = clean.lower()
                if any(k in low for k in ("warning", "watch", "advisory", "alert")):
                    alerts.append({"event": clean, "headline": clean, "ends": None})
            return ProviderResult(
                data={"alerts": alerts, "location_label": "ECCC citypage"},
                provider="eccc",
                mode="LIVE",
                detail=f"ECCC RSS · {len(alerts)} alerts",
            )
        except httpx.HTTPError as exc:
            return ProviderResult(
                data={"alerts": []},
                provider="eccc",
                mode="UNAVAILABLE",
                detail=f"ECCC error: {exc.__class__.__name__}",
            )
