from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

FORECAST = "https://api.open-meteo.com/v1/forecast"

# WMO weather interpretation codes (subset)
_WX_LABELS = {
    0: "Clear",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    80: "Rain showers",
    95: "Thunderstorm",
}


def weather_label(code: int | None) -> str | None:
    if code is None:
        return None
    return _WX_LABELS.get(int(code), f"Code {code}")


async def fetch_forecast(lat: float, lon: float) -> ProviderResult:
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        "hourly": "temperature_2m,precipitation,weather_code",
        "forecast_days": 2,
        "timezone": "auto",
        "wind_speed_unit": "kmh",
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(FORECAST, params=params)
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="open_meteo",
                mode="UNAVAILABLE",
                detail=f"Open-Meteo HTTP {resp.status_code}",
            )
        body = resp.json()
        cur = body.get("current") or {}
        code = cur.get("weather_code")
        hourly = body.get("hourly") or {}
        times = hourly.get("time") or []
        temps = hourly.get("temperature_2m") or []
        precip = hourly.get("precipitation") or []
        codes = hourly.get("weather_code") or []
        hours = []
        for i, t in enumerate(times[:48]):
            hours.append(
                {
                    "time": t,
                    "temperature_c": temps[i] if i < len(temps) else None,
                    "precipitation_mm": precip[i] if i < len(precip) else None,
                    "weather_code": codes[i] if i < len(codes) else None,
                }
            )
        return ProviderResult(
            data={
                "lat": body.get("latitude", lat),
                "lon": body.get("longitude", lon),
                "location_label": None,
                "current": {
                    "temperature_c": cur.get("temperature_2m"),
                    "wind_speed_kmh": cur.get("wind_speed_10m"),
                    "weather_code": code,
                    "weather_label": weather_label(code),
                    "humidity_pct": cur.get("relative_humidity_2m"),
                    "observed_at": cur.get("time"),
                },
                "hourly": hours,
                "alerts": [],
            },
            provider="open_meteo",
            mode="LIVE",
            detail="Open-Meteo forecast (keyless)",
        )
