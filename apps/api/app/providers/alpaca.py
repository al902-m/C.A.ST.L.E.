from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult, utcnow_iso

DATA_URL = "https://data.alpaca.markets"


def _headers(settings: Settings) -> dict[str, str]:
    return {
        "APCA-API-KEY-ID": settings.alpaca_api_key,
        "APCA-API-SECRET-KEY": settings.alpaca_api_secret,
    }


async def fetch_quote(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(
            f"{DATA_URL}/v2/stocks/{symbol}/quotes/latest",
            headers=_headers(settings),
            params={"feed": "iex"},
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca quote HTTP {resp.status_code}: {resp.text[:200]}",
            )
        body = resp.json()
        q = body.get("quote") or {}
        bid = q.get("bp")
        ask = q.get("ap")
        last = None
        if bid is not None and ask is not None:
            last = (float(bid) + float(ask)) / 2
        elif ask is not None:
            last = float(ask)
        elif bid is not None:
            last = float(bid)
        return ProviderResult(
            data={
                "ticker": symbol,
                "last": last,
                "bid": float(bid) if bid is not None else None,
                "ask": float(ask) if ask is not None else None,
                "change": None,
                "change_pct": None,
                "volume": None,
                "as_of": q.get("t") or utcnow_iso(),
            },
            provider="alpaca",
            mode="LIVE",
            detail="Alpaca IEX latest quote",
        )


def _bar_params(range_key: str) -> dict[str, Any]:
    # timeframe + lookback for Alpaca stock bars
    mapping = {
        "1D": {"timeframe": "5Min", "limit": 78},
        "1W": {"timeframe": "1Hour", "limit": 120},
        "1M": {"timeframe": "1Day", "limit": 30},
        "1Y": {"timeframe": "1Day", "limit": 260},
        "5Y": {"timeframe": "1Week", "limit": 260},
    }
    return mapping.get(range_key, mapping["1M"])


async def fetch_bars(settings: Settings, ticker: str, range_key: str) -> ProviderResult | None:
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    params = _bar_params(range_key)
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            f"{DATA_URL}/v2/stocks/{symbol}/bars",
            headers=_headers(settings),
            params={"timeframe": params["timeframe"], "limit": params["limit"], "feed": "iex", "adjustment": "raw"},
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca bars HTTP {resp.status_code}: {resp.text[:200]}",
            )
        bars_raw = (resp.json().get("bars") or [])
        bars = [
            {
                "t": b.get("t"),
                "o": b.get("o"),
                "h": b.get("h"),
                "l": b.get("l"),
                "c": b.get("c"),
                "v": b.get("v") or 0,
            }
            for b in bars_raw
        ]
        return ProviderResult(
            data={"ticker": symbol, "range": range_key, "bars": bars},
            provider="alpaca",
            mode="LIVE",
            detail=f"Alpaca IEX bars ({params['timeframe']})",
        )
