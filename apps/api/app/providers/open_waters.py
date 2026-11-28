from __future__ import annotations

from datetime import datetime, timezone

import httpx

from app.providers.base import ProviderResult

VESSELS = "https://ais.openwaters.io/v1/vessels"
UA = "C.A.S.T.L.E./0.5 (personal workstation; contact@example.com)"


def _bbox_param(bbox: tuple[float, float, float, float]) -> str:
    min_lat, min_lon, max_lat, max_lon = bbox
    return f"{min_lat},{min_lon},{max_lat},{max_lon}"


async def fetch_vessels(bbox: tuple[float, float, float, float], limit: int = 80) -> ProviderResult:
    """Keyless Open Waters AIS vessel snapshot (plan §11 fallback)."""
    headers = {"User-Agent": UA, "Accept": "application/geo+json, application/json"}
    async with httpx.AsyncClient(timeout=25.0, headers=headers, follow_redirects=True) as client:
        resp = await client.get(
            VESSELS,
            params={"bbox": _bbox_param(bbox), "max_age": "30m"},
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={"vessels": [], "bbox": list(bbox)},
                provider="open_waters",
                mode="UNAVAILABLE",
                detail=f"Open Waters HTTP {resp.status_code}",
            )
        body = resp.json()
        features = body.get("features") or []
        vessels = []
        for feat in features[:limit]:
            props = feat.get("properties") or {}
            geom = feat.get("geometry") or {}
            coords = geom.get("coordinates") or [None, None]
            lon = coords[0] if len(coords) > 0 else None
            lat = coords[1] if len(coords) > 1 else None
            seen = props.get("seen")
            if isinstance(seen, (int, float)):
                seen_at = datetime.fromtimestamp(seen, tz=timezone.utc).isoformat()
            else:
                seen_at = seen if isinstance(seen, str) else None
            mmsi = props.get("mmsi") or feat.get("id") or ""
            vessels.append(
                {
                    "mmsi": str(mmsi),
                    "name": props.get("name"),
                    "lat": lat,
                    "lon": lon,
                    "sog": props.get("sog"),
                    "cog": props.get("cog"),
                    "heading": props.get("heading"),
                    "ship_type": str(props.get("type")) if props.get("type") is not None else None,
                    "seen_at": seen_at,
                }
            )
        return ProviderResult(
            data={"vessels": vessels, "bbox": list(bbox)},
            provider="open_waters",
            mode="LIVE",
            detail=f"Open Waters AIS snapshot · {len(vessels)} vessels (keyless)",
        )
