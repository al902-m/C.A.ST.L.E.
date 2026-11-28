from __future__ import annotations

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

BASE = "https://api.stlouisfed.org/fred"


async def fetch_series(settings: Settings, series_id: str) -> ProviderResult | None:
    if not settings.fred_configured:
        return None
    sid = series_id.upper()
    async with httpx.AsyncClient(timeout=25.0) as client:
        meta_resp = await client.get(
            f"{BASE}/series",
            params={"series_id": sid, "api_key": settings.fred_api_key, "file_type": "json"},
        )
        obs_resp = await client.get(
            f"{BASE}/series/observations",
            params={
                "series_id": sid,
                "api_key": settings.fred_api_key,
                "file_type": "json",
                "sort_order": "desc",
                "limit": 120,
            },
        )
        if meta_resp.status_code >= 400 or obs_resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="fred",
                mode="UNAVAILABLE",
                detail=f"FRED HTTP meta={meta_resp.status_code} obs={obs_resp.status_code}",
            )
        series_list = (meta_resp.json().get("seriess") or [])
        info = series_list[0] if series_list else {}
        observations = obs_resp.json().get("observations") or []
        points = []
        for row in reversed(observations):
            val = row.get("value")
            points.append(
                {
                    "date": row.get("date"),
                    "value": None if val in (None, ".") else float(val),
                }
            )
        return ProviderResult(
            data={
                "series_id": sid,
                "title": info.get("title"),
                "units": info.get("units"),
                "frequency": info.get("frequency"),
                "points": points,
            },
            provider="fred",
            mode="LIVE",
            detail="FRED series observations",
        )


# Common Treasury / curve series helper
YIELD_CURVE_SERIES = {
    "DGS1MO": "1M",
    "DGS3MO": "3M",
    "DGS6MO": "6M",
    "DGS1": "1Y",
    "DGS2": "2Y",
    "DGS5": "5Y",
    "DGS10": "10Y",
    "DGS30": "30Y",
}


async def fetch_yield_curve(settings: Settings) -> ProviderResult | None:
    if not settings.fred_configured:
        return None
    points = []
    detail_parts = []
    for sid, label in YIELD_CURVE_SERIES.items():
        result = await fetch_series(settings, sid)
        if result is None or result.mode == "UNAVAILABLE" or not result.data.get("points"):
            detail_parts.append(f"{sid}:miss")
            continue
        last = next((p for p in reversed(result.data["points"]) if p.get("value") is not None), None)
        if last:
            points.append({"tenor": label, "series_id": sid, "date": last["date"], "value": last["value"]})
    return ProviderResult(
        data={"curve": "UST", "points": points},
        provider="fred",
        mode="LIVE" if points else "UNAVAILABLE",
        detail="FRED Treasury yield curve snapshot; " + ",".join(detail_parts) if detail_parts else "FRED yield curve",
    )
