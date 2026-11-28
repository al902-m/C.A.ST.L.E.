from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from app.providers.base import ProviderResult, utcnow_iso


def stub_quote(ticker: str) -> ProviderResult:
    # Deterministic pseudo-quote so UI/API smoke is stable without keys.
    seed = sum(ord(c) for c in ticker.upper())
    last = 100 + (seed % 400) + (seed % 97) / 100
    change = ((seed % 21) - 10) / 10
    change_pct = round((change / last) * 100, 4)
    return ProviderResult(
        data={
            "ticker": ticker.upper(),
            "last": round(last, 2),
            "bid": round(last - 0.01, 2),
            "ask": round(last + 0.01, 2),
            "change": round(change, 2),
            "change_pct": change_pct,
            "volume": 1_000_000 + seed * 1000,
            "as_of": utcnow_iso(),
        },
        provider="stub",
        mode="STUB",
        detail="No market-data API keys configured; returning stub quote",
    )


def stub_bars(ticker: str, range_key: str) -> ProviderResult:
    now = datetime.now(timezone.utc)
    counts = {"1D": 78, "1W": 35, "1M": 22, "1Y": 52, "5Y": 60}
    n = counts.get(range_key, 22)
    seed = sum(ord(c) for c in ticker.upper())
    price = 100 + (seed % 50)
    bars: list[dict[str, Any]] = []
    for i in range(n):
        if range_key == "1D":
            t = now - timedelta(minutes=5 * (n - i))
        elif range_key in {"1W", "1M"}:
            t = now - timedelta(days=(n - i))
        else:
            t = now - timedelta(weeks=(n - i))
        o = price
        c = price + ((i % 5) - 2) * 0.4
        h = max(o, c) + 0.5
        l = min(o, c) - 0.5
        bars.append(
            {
                "t": t.isoformat(),
                "o": round(o, 2),
                "h": round(h, 2),
                "l": round(l, 2),
                "c": round(c, 2),
                "v": 10000 + i * 100,
            }
        )
        price = c
    return ProviderResult(
        data={"ticker": ticker.upper(), "range": range_key, "bars": bars},
        provider="stub",
        mode="STUB",
        detail="No bars provider keys configured; returning stub OHLCV",
    )


def stub_fundamentals(ticker: str) -> ProviderResult:
    name = f"{ticker.upper()} Holdings (stub)"
    return ProviderResult(
        data={
            "ticker": ticker.upper(),
            "name": name,
            "sector": "Technology",
            "industry": "Software",
            "description": (
                f"Stub DES/FA payload for {ticker.upper()}. "
                "Configure FMP_API_KEY or rely on SEC EDGAR for live fundamentals."
            ),
            "market_cap": 1_000_000_000,
            "pe": 25.0,
            "eps": 4.0,
            "revenue_ttm": 10_000_000_000,
            "employees": 10000,
            "website": None,
            "exchange": "NASDAQ",
        },
        provider="stub",
        mode="STUB",
        detail="Fundamentals stub — FMP/EDGAR unavailable or unconfigured",
    )


def stub_news(ticker: str | None) -> ProviderResult:
    label = ticker.upper() if ticker else "MARKET"
    return ProviderResult(
        data={
            "ticker": ticker.upper() if ticker else None,
            "items": [
                {
                    "id": f"stub-{label}-1",
                    "headline": f"[STUB] Sample headline for {label}",
                    "source": "castle-stub",
                    "url": None,
                    "published_at": utcnow_iso(),
                    "summary": "Configure FINNHUB_API_KEY for live news.",
                }
            ],
        },
        provider="stub",
        mode="STUB",
        detail="News stub — Finnhub key missing",
    )


def stub_macro(series_id: str) -> ProviderResult:
    now = datetime.now(timezone.utc).date()
    points = []
    value = 100.0
    for i in range(24):
        points.append(
            {
                "date": (now - timedelta(days=30 * (23 - i))).isoformat(),
                "value": round(value + i * 0.3, 3),
            }
        )
    return ProviderResult(
        data={
            "series_id": series_id.upper(),
            "title": f"{series_id.upper()} (stub)",
            "units": "Index",
            "frequency": "Monthly",
            "points": points,
        },
        provider="stub",
        mode="STUB",
        detail="Macro stub — set FRED_API_KEY for live series (BoC Valet used for CAD rates when applicable)",
    )
