from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from app.config import Settings
from app.providers.base import ProviderResult, utcnow_iso

DATA_URL = "https://data.alpaca.markets"
_ALPACA_HOST = "data.alpaca.markets"
_SYMBOL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.^_/=-]{0,23}$")


def _headers(settings: Settings) -> dict[str, str]:
    return {
        "APCA-API-KEY-ID": settings.alpaca_api_key,
        "APCA-API-SECRET-KEY": settings.alpaca_api_secret,
    }


def _stock_url(symbol: str, *path_parts: str) -> str:
    """Build an Alpaca data URL; reject symbols that could alter host/path."""
    sym = (symbol or "").strip().upper()
    if not _SYMBOL_RE.fullmatch(sym):
        raise ValueError("invalid Alpaca symbol")
    encoded = quote(sym, safe=".")
    suffix = "/".join(path_parts)
    url = f"{DATA_URL}/v2/stocks/{encoded}/{suffix}"
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != _ALPACA_HOST:
        raise ValueError("refusing non-Alpaca data URL")
    return url


async def fetch_quote(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    try:
        url = _stock_url(symbol, "quotes", "latest")
    except ValueError as exc:
        return ProviderResult(
            data={},
            provider="alpaca",
            mode="UNAVAILABLE",
            detail=f"Alpaca quote refused: {exc}",
        )
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(
            url,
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
    try:
        url = _stock_url(symbol, "bars")
    except ValueError as exc:
        return ProviderResult(
            data={},
            provider="alpaca",
            mode="UNAVAILABLE",
            detail=f"Alpaca bars refused: {exc}",
        )
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            url,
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


async def fetch_trades(
    settings: Settings,
    ticker: str,
    *,
    limit: int = 40,
) -> ProviderResult | None:
    """Recent IEX trade prints — free feed; not full tape / SIP."""
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=2)
    try:
        url = _stock_url(symbol, "trades")
    except ValueError as exc:
        return ProviderResult(
            data={"trades": []},
            provider="alpaca",
            mode="UNAVAILABLE",
            detail=f"Alpaca trades refused: {exc}",
        )
    async with httpx.AsyncClient(timeout=25.0) as client:
        resp = await client.get(
            url,
            headers=_headers(settings),
            params={
                "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "limit": min(max(limit, 1), 100),
                "feed": "iex",
                "sort": "desc",
            },
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={"trades": []},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca trades HTTP {resp.status_code}: {resp.text[:200]}",
            )
        raw = resp.json().get("trades") or []
        trades: list[dict[str, Any]] = []
        for t in raw:
            price = t.get("p")
            if price is None:
                continue
            conds = t.get("c")
            if isinstance(conds, list):
                cond_s = ",".join(str(c) for c in conds) if conds else None
            else:
                cond_s = str(conds) if conds else None
            trades.append(
                {
                    "t": t.get("t") or utcnow_iso(),
                    "price": float(price),
                    "size": float(t["s"]) if t.get("s") is not None else None,
                    "exchange": t.get("x"),
                    "conditions": cond_s,
                }
            )
        return ProviderResult(
            data={"ticker": symbol, "trades": trades},
            provider="alpaca",
            mode="LIVE" if trades else "UNAVAILABLE",
            detail=(
                f"Alpaca IEX trades n={len(trades)}"
                if trades
                else f"Alpaca IEX trades empty for {symbol}"
            ),
        )


async def fetch_latest_trade(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.alpaca_configured:
        return None
    symbol = ticker.upper()
    try:
        url = _stock_url(symbol, "trades", "latest")
    except ValueError as exc:
        return ProviderResult(
            data={},
            provider="alpaca",
            mode="UNAVAILABLE",
            detail=f"Alpaca latest trade refused: {exc}",
        )
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            url,
            headers=_headers(settings),
            params={"feed": "iex"},
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca latest trade HTTP {resp.status_code}",
            )
        body = resp.json().get("trade") or {}
        price = body.get("p")
        if price is None:
            return ProviderResult(
                data={},
                provider="alpaca",
                mode="UNAVAILABLE",
                detail=f"Alpaca latest trade missing for {symbol}",
            )
        return ProviderResult(
            data={
                "t": body.get("t") or utcnow_iso(),
                "price": float(price),
                "size": float(body["s"]) if body.get("s") is not None else None,
                "exchange": body.get("x"),
            },
            provider="alpaca",
            mode="LIVE",
            detail="Alpaca IEX latest trade",
        )
