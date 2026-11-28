from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

BASE = "https://api.twelvedata.com"

_RANGE_INTERVAL = {
    "1D": ("5min", 78),
    "1W": ("1h", 120),
    "1M": ("1day", 30),
    "1Y": ("1day", 260),
    "5Y": ("1week", 260),
}


def _iso_from_td(ts: str | None) -> str | None:
    if not ts:
        return None
    try:
        # Twelve Data returns "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DD"
        if " " in ts:
            dt = datetime.strptime(ts, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        else:
            dt = datetime.strptime(ts, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except Exception:
        return ts


async def fetch_bars(settings: Settings, ticker: str, range_key: str) -> ProviderResult | None:
    if not settings.twelvedata_configured:
        return None
    symbol = ticker.upper()
    interval, outputsize = _RANGE_INTERVAL.get(range_key, _RANGE_INTERVAL["1M"])
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            f"{BASE}/time_series",
            params={
                "symbol": symbol,
                "interval": interval,
                "outputsize": outputsize,
                "apikey": settings.twelvedata_api_key,
                "order": "ASC",
            },
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="twelvedata",
                mode="UNAVAILABLE",
                detail=f"Twelve Data bars HTTP {resp.status_code}",
            )
        body = resp.json()
        if body.get("status") == "error" or not body.get("values"):
            return ProviderResult(
                data={},
                provider="twelvedata",
                mode="UNAVAILABLE",
                detail=str(body.get("message") or "Twelve Data empty bars"),
            )
        bars: list[dict[str, Any]] = []
        for row in body["values"]:
            bars.append(
                {
                    "t": _iso_from_td(row.get("datetime")),
                    "o": float(row["open"]) if row.get("open") is not None else None,
                    "h": float(row["high"]) if row.get("high") is not None else None,
                    "l": float(row["low"]) if row.get("low") is not None else None,
                    "c": float(row["close"]) if row.get("close") is not None else None,
                    "v": float(row.get("volume") or 0),
                }
            )
        # Drop incomplete rows
        bars = [b for b in bars if b["o"] is not None and b["c"] is not None]
        return ProviderResult(
            data={"ticker": symbol, "range": range_key, "bars": bars},
            provider="twelvedata",
            mode="DELAYED",
            detail=f"Twelve Data time_series ({interval})",
        )
