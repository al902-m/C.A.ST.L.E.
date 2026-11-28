from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import eccc, nws, openmeteo
from app.providers.base import meta_dict

# Default: Halifax, NS (user TZ America/Halifax)
DEFAULT_LAT = 44.6488
DEFAULT_LON = -63.5752


async def get_weather(
    settings: Settings,
    cache: SQLiteTTLCache,
    lat: float | None = None,
    lon: float | None = None,
    *,
    include_nws: bool = True,
    include_eccc: bool = True,
) -> dict[str, Any]:
    lat = DEFAULT_LAT if lat is None else lat
    lon = DEFAULT_LON if lon is None else lon
    key = f"wx:{round(lat, 3)}:{round(lon, 3)}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (wx namespace)",
        )
        return payload

    primary = await openmeteo.fetch_forecast(lat, lon)
    if primary.mode == "UNAVAILABLE" or not primary.data:
        empty = {
            "lat": lat,
            "lon": lon,
            "location_label": None,
            "current": {
                "temperature_c": None,
                "wind_speed_kmh": None,
                "weather_code": None,
                "weather_label": None,
                "humidity_pct": None,
                "observed_at": None,
            },
            "hourly": [],
            "alerts": [],
        }
        fetched_at = cache.set(key, empty, settings.ttl_weather, provider="open_meteo")
        return {
            **empty,
            "meta": meta_dict(
                provider="open_meteo",
                mode="UNAVAILABLE",
                cached=False,
                fetched_at=fetched_at,
                ttl_seconds=settings.ttl_weather,
                detail=primary.detail,
            ),
        }

    data = dict(primary.data)
    alerts = list(data.get("alerts") or [])
    providers = ["open_meteo"]
    details = [primary.detail] if primary.detail else []

    if include_nws:
        nws_r = await nws.fetch_alerts(settings, lat, lon)
        if nws_r and nws_r.mode != "UNAVAILABLE":
            alerts.extend(nws_r.data.get("alerts") or [])
            if nws_r.data.get("location_label") and not data.get("location_label"):
                data["location_label"] = nws_r.data["location_label"]
            providers.append("nws")
            if nws_r.detail:
                details.append(nws_r.detail)

    if include_eccc:
        # Rough Canada bbox check
        if 41.0 <= lat <= 84.0 and -141.0 <= lon <= -52.0:
            eccc_r = await eccc.fetch_city_alerts()
            if eccc_r and eccc_r.mode != "UNAVAILABLE":
                alerts.extend(eccc_r.data.get("alerts") or [])
                providers.append("eccc")
                if eccc_r.detail:
                    details.append(eccc_r.detail)

    data["alerts"] = alerts
    provider = "+".join(providers)
    fetched_at = cache.set(key, data, settings.ttl_weather, provider=provider)
    return {
        **data,
        "meta": meta_dict(
            provider=provider,
            mode="LIVE",
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=settings.ttl_weather,
            detail="; ".join(d for d in details if d) or None,
        ),
    }
