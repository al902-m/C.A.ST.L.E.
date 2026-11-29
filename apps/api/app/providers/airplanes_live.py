from __future__ import annotations

import httpx

from app.providers.air_meta import enrich_aircraft
from app.providers.base import ProviderResult
from app.providers.opensky import CARGO_PREFIXES, _is_cargo

# ADS-B Exchange v2 compatible endpoints (keyless). airplanes.live may 403
# anonymous hosts; adsb.lol is a compatible personal-use fallback.
ENDPOINTS = (
    "https://api.airplanes.live/v2/point/{lat}/{lon}/{radius}",
    "https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{radius}",
)
UA = "C.A.S.T.L.E./0.5 (personal workstation)"


def _bbox_center_radius(
    bbox: tuple[float, float, float, float] | None,
) -> tuple[float, float, int]:
    if bbox is None:
        return 40.7, -74.0, 150
    lamin, lomin, lamax, lomax = bbox
    lat = (lamin + lamax) / 2
    lon = (lomin + lomax) / 2
    # rough nm radius from bbox span (1 deg lat ≈ 60 nm)
    span = max(abs(lamax - lamin), abs(lomax - lomin)) * 60
    radius = max(25, min(250, int(span / 2) + 20))
    return lat, lon, radius


async def fetch_states(
    bbox: tuple[float, float, float, float] | None = None,
    *,
    cargo_only: bool = False,
    limit: int = 100,
) -> ProviderResult:
    lat, lon, radius = _bbox_center_radius(bbox)
    empty = {
        "aircraft": [],
        "bbox": list(bbox) if bbox else None,
        "filter": "cargo" if cargo_only else "all",
    }
    last_detail = "no endpoint"
    async with httpx.AsyncClient(timeout=6.0, headers={"User-Agent": UA}, follow_redirects=True) as client:
        for template in ENDPOINTS:
            url = template.format(lat=round(lat, 4), lon=round(lon, 4), radius=radius)
            provider = "airplanes_live" if "airplanes.live" in url else "adsb_lol"
            try:
                resp = await client.get(url)
            except httpx.HTTPError as exc:
                last_detail = f"{provider} {exc.__class__.__name__}"
                continue
            if resp.status_code >= 400:
                last_detail = f"{provider} HTTP {resp.status_code}"
                continue
            body = resp.json()
            rows = body.get("ac") or []
            aircraft = []
            for row in rows:
                if not isinstance(row, dict):
                    continue
                callsign = (row.get("flight") or "").strip() or None
                cargo = _is_cargo(callsign)
                if cargo_only and not cargo:
                    continue
                alt = row.get("alt_baro")
                if alt == "ground":
                    alt_m = 0.0
                    on_ground = True
                elif isinstance(alt, (int, float)):
                    alt_m = float(alt) * 0.3048
                    on_ground = False
                else:
                    alt_m = None
                    on_ground = None
                gs_kt = row.get("gs")
                vel = float(gs_kt) * 0.514444 if isinstance(gs_kt, (int, float)) else None
                ac_type = row.get("t") or row.get("type") or row.get("desc")
                if isinstance(ac_type, str):
                    ac_type = ac_type.strip() or None
                else:
                    ac_type = None
                aircraft.append(
                    enrich_aircraft(
                        {
                            "icao24": str(row.get("hex") or ""),
                            "callsign": callsign,
                            "origin_country": row.get("ownOp") or row.get("r"),
                            "lat": row.get("lat"),
                            "lon": row.get("lon"),
                            "altitude_m": alt_m,
                            "velocity_ms": vel,
                            "heading": row.get("track"),
                            "on_ground": on_ground,
                            "cargo": cargo,
                            "aircraft_type": ac_type,
                        }
                    )
                )
                if len(aircraft) >= limit:
                    break
            return ProviderResult(
                data={
                    "aircraft": aircraft,
                    "bbox": list(bbox) if bbox else None,
                    "filter": "cargo" if cargo_only else "all",
                },
                provider=provider,
                mode="LIVE",
                detail=f"{provider} ADS-B · {len(aircraft)}" + (" cargo filter" if cargo_only else ""),
            )
    return ProviderResult(
        data=empty,
        provider="airplanes_live",
        mode="UNAVAILABLE",
        detail=last_detail,
    )


# re-export for callers that want prefix list
__all__ = ["fetch_states", "CARGO_PREFIXES"]
