from __future__ import annotations

from datetime import datetime, timedelta, timezone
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
        bid_raw = q.get("bp")
        ask_raw = q.get("ap")
        # IEX often returns 0 on one side after hours — ignore non-positive quotes
        bid = float(bid_raw) if bid_raw is not None and float(bid_raw) > 0 else None
        ask = float(ask_raw) if ask_raw is not None and float(ask_raw) > 0 else None
        last = None
        if bid is not None and ask is not None:
            last = (bid + ask) / 2
        elif ask is not None:
            last = ask
        elif bid is not None:
            last = bid
        return ProviderResult(
            data={
                "ticker": symbol,
                "last": last,
                "bid": bid,
                "ask": ask,
                "change": None,
                "change_pct": None,
                "volume": None,
                "as_of": q.get("t") or utcnow_iso(),
            },
            provider="alpaca",
            mode="LIVE" if last is not None else "UNAVAILABLE",
            detail=(
                "Alpaca IEX latest quote"
                if last is not None
                else "Alpaca IEX quote missing positive bid/ask"
            ),
        )


def _bar_window(range_key: str) -> dict[str, Any]:
    """timeframe + lookback window — Alpaca requires start/end or bars come back empty."""
    mapping = {
        "1D": {"timeframe": "5Min", "days": 2, "limit": 78},
        "1W": {"timeframe": "1Hour", "days": 8, "limit": 120},
        "1M": {"timeframe": "1Day", "days": 40, "limit": 35},
        "1Y": {"timeframe": "1Day", "days": 400, "limit": 260},
        "5Y": {"timeframe": "1Week", "days": 5 * 365 + 14, "limit": 280},
    }
    return mapping.get(range_key, mapping["1M"])


async def fetch_bars(settings: Settings, ticker: str, range_key: str) -> ProviderResult | None:
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    params = _bar_window(range_key)
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=params["days"])
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            f"{DATA_URL}/v2/stocks/{symbol}/bars",
            headers=_headers(settings),
            params={
                "timeframe": params["timeframe"],
                "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "limit": params["limit"],
                "feed": "iex",
                "adjustment": "raw",
            },
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca bars HTTP {resp.status_code}: {resp.text[:200]}",
            )
        bars_raw = resp.json().get("bars") or []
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
        mode = "LIVE" if bars else "UNAVAILABLE"
        return ProviderResult(
            data={"ticker": symbol, "range": range_key, "bars": bars},
            provider="alpaca",
            mode=mode,
            detail=(
                f"Alpaca IEX bars ({params['timeframe']}, n={len(bars)})"
                if bars
                else f"Alpaca IEX bars empty for {symbol} {range_key}"
            ),
        )
