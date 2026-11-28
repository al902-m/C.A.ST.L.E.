from __future__ import annotations

from datetime import datetime, timezone

import httpx

from app.providers.base import ProviderResult

STATES = "https://opensky-network.org/api/states/all"

# Common cargo / freighter callsign prefixes (ICAO airline designators)
CARGO_PREFIXES = (
    "FDX",  # FedEx
    "UPS",  # UPS
    "GTI",  # Atlas Air
    "CLX",  # Cargolux
    "CAO",  # Air China Cargo
    "CKK",  # China Cargo
    "ABR",  # Air Contractors / ASL
    "BOX",  # Aerologic
    "GEC",  # Lufthansa Cargo
    "DHX",  # DHL Aero Expreso / related
    "DHL",
    "PAC",  # Polar Air Cargo
    "MPH",  # Martinair Cargo
    "NCA",  # Nippon Cargo
    "CKS",  # Kalitta
    "SOO",  # Southern Air
    "ICV",  # Cargolux Italia
    "HHN",  # Hahn Air / cargo ops
    "QTR",  # Qatar (often freighters with QTR)
)


def _is_cargo(callsign: str | None) -> bool:
    if not callsign:
        return False
    cs = callsign.strip().upper()
    return any(cs.startswith(p) for p in CARGO_PREFIXES)


async def fetch_states(
    bbox: tuple[float, float, float, float] | None = None,
    *,
    cargo_only: bool = False,
    limit: int = 100,
) -> ProviderResult:
    params: dict = {}
    if bbox:
        lamin, lomin, lamax, lomax = bbox
        params = {"lamin": lamin, "lomin": lomin, "lamax": lamax, "lomax": lomax}
    empty = {
        "aircraft": [],
        "bbox": list(bbox) if bbox else None,
        "filter": "cargo" if cargo_only else "all",
    }
    try:
        # Short timeout — AIR races airplanes.live; don't block the desk
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(STATES, params=params or None)
            if resp.status_code == 429:
                return ProviderResult(
                    data=empty,
                    provider="opensky",
                    mode="UNAVAILABLE",
                    detail="OpenSky rate limited (429)",
                )
            if resp.status_code >= 400:
                return ProviderResult(
                    data=empty,
                    provider="opensky",
                    mode="UNAVAILABLE",
                    detail=f"OpenSky HTTP {resp.status_code}",
                )
            body = resp.json()
            states = body.get("states") or []
            ts = body.get("time")
            as_of = (
                datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()
                if isinstance(ts, (int, float))
                else None
            )
            aircraft = []
            for row in states:
                # OpenSky state vector indices:
                # 0 icao24, 1 callsign, 2 origin_country, 5 lon, 6 lat, 7 baro_altitude,
                # 8 on_ground, 9 velocity, 10 true_track, …
                if not isinstance(row, (list, tuple)) or len(row) < 8:
                    continue
                callsign = (row[1] or "").strip() or None
                cargo = _is_cargo(callsign)
                if cargo_only and not cargo:
                    continue
                aircraft.append(
                    {
                        "icao24": str(row[0]),
                        "callsign": callsign,
                        "origin_country": row[2],
                        "lon": row[5],
                        "lat": row[6],
                        "altitude_m": row[7],
                        "on_ground": row[8] if len(row) > 8 else None,
                        "velocity_ms": row[9] if len(row) > 9 else None,
                        "heading": row[10] if len(row) > 10 else None,
                        "cargo": cargo,
                    }
                )
                if len(aircraft) >= limit:
                    break
            return ProviderResult(
                data={
                    "aircraft": aircraft,
                    "bbox": list(bbox) if bbox else None,
                    "filter": "cargo" if cargo_only else "all",
                    "as_of": as_of,
                },
                provider="opensky",
                mode="LIVE",
                detail=f"OpenSky states · {len(aircraft)}" + (" cargo filter" if cargo_only else ""),
            )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data=empty,
            provider="opensky",
            mode="UNAVAILABLE",
            detail=f"OpenSky {exc.__class__.__name__}",
        )
