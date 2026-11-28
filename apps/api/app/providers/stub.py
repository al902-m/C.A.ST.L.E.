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
            "cik": None,
            "ratios": {
                "pe": 25.0,
                "eps": 4.0,
                "beta": 1.1,
                "dividend_yield": 0.5,
                "price_to_book": 8.0,
                "roe": 0.22,
                "roa": 0.12,
                "debt_to_equity": 0.8,
                "current_ratio": 1.4,
                "profit_margin": 0.18,
            },
            "statements": [
                {
                    "period": str(2020 + i),
                    "revenue": 8_000_000_000 + i * 500_000_000,
                    "gross_profit": 3_500_000_000 + i * 200_000_000,
                    "operating_income": 2_000_000_000 + i * 150_000_000,
                    "net_income": 1_500_000_000 + i * 100_000_000,
                    "eps": 3.0 + i * 0.25,
                }
                for i in range(5)
            ],
            "filings": [
                {
                    "form": "10-K",
                    "filed_at": "2025-11-01",
                    "url": "https://www.sec.gov/",
                    "title": "10-K",
                }
            ],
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
                    "sentiment": 0.1,
                }
            ],
            "sentiment": 0.1,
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


# Demo universe for EQS when FMP budget/key unavailable (no network).
_STUB_SCREENER: list[dict[str, Any]] = [
    {
        "ticker": "AAPL",
        "name": "Apple Inc.",
        "sector": "Technology",
        "industry": "Consumer Electronics",
        "exchange": "NASDAQ",
        "market_cap": 3_200_000_000_000,
        "price": 190.0,
        "pe": 30.0,
        "beta": 1.2,
        "volume": 50_000_000,
        "source": "stub",
    },
    {
        "ticker": "MSFT",
        "name": "Microsoft Corporation",
        "sector": "Technology",
        "industry": "Software—Infrastructure",
        "exchange": "NASDAQ",
        "market_cap": 2_900_000_000_000,
        "price": 420.0,
        "pe": 35.0,
        "beta": 0.9,
        "volume": 25_000_000,
        "source": "stub",
    },
    {
        "ticker": "NVDA",
        "name": "NVIDIA Corporation",
        "sector": "Technology",
        "industry": "Semiconductors",
        "exchange": "NASDAQ",
        "market_cap": 2_500_000_000_000,
        "price": 900.0,
        "pe": 65.0,
        "beta": 1.7,
        "volume": 40_000_000,
        "source": "stub",
    },
    {
        "ticker": "GOOGL",
        "name": "Alphabet Inc.",
        "sector": "Communication Services",
        "industry": "Internet Content & Information",
        "exchange": "NASDAQ",
        "market_cap": 2_000_000_000_000,
        "price": 165.0,
        "pe": 24.0,
        "beta": 1.05,
        "volume": 20_000_000,
        "source": "stub",
    },
    {
        "ticker": "AMZN",
        "name": "Amazon.com Inc.",
        "sector": "Consumer Cyclical",
        "industry": "Internet Retail",
        "exchange": "NASDAQ",
        "market_cap": 1_900_000_000_000,
        "price": 185.0,
        "pe": 45.0,
        "beta": 1.15,
        "volume": 35_000_000,
        "source": "stub",
    },
    {
        "ticker": "JPM",
        "name": "JPMorgan Chase & Co.",
        "sector": "Financial Services",
        "industry": "Banks—Diversified",
        "exchange": "NYSE",
        "market_cap": 550_000_000_000,
        "price": 195.0,
        "pe": 12.0,
        "beta": 1.1,
        "volume": 10_000_000,
        "source": "stub",
    },
    {
        "ticker": "XOM",
        "name": "Exxon Mobil Corporation",
        "sector": "Energy",
        "industry": "Oil & Gas Integrated",
        "exchange": "NYSE",
        "market_cap": 480_000_000_000,
        "price": 110.0,
        "pe": 13.5,
        "beta": 0.85,
        "volume": 15_000_000,
        "source": "stub",
    },
    {
        "ticker": "JNJ",
        "name": "Johnson & Johnson",
        "sector": "Healthcare",
        "industry": "Drug Manufacturers—General",
        "exchange": "NYSE",
        "market_cap": 380_000_000_000,
        "price": 155.0,
        "pe": 15.0,
        "beta": 0.55,
        "volume": 8_000_000,
        "source": "stub",
    },
    {
        "ticker": "UNH",
        "name": "UnitedHealth Group",
        "sector": "Healthcare",
        "industry": "Healthcare Plans",
        "exchange": "NYSE",
        "market_cap": 450_000_000_000,
        "price": 520.0,
        "pe": 22.0,
        "beta": 0.7,
        "volume": 4_000_000,
        "source": "stub",
    },
    {
        "ticker": "META",
        "name": "Meta Platforms Inc.",
        "sector": "Communication Services",
        "industry": "Internet Content & Information",
        "exchange": "NASDAQ",
        "market_cap": 1_300_000_000_000,
        "price": 500.0,
        "pe": 28.0,
        "beta": 1.3,
        "volume": 18_000_000,
        "source": "stub",
    },
]

_STUB_PEERS: dict[str, list[str]] = {
    "AAPL": ["MSFT", "GOOGL", "AMZN", "META", "NVDA"],
    "MSFT": ["AAPL", "GOOGL", "AMZN", "ORCL", "CRM"],
    "NVDA": ["AMD", "AVGO", "TSM", "INTC", "QCOM"],
    "GOOGL": ["META", "AAPL", "MSFT", "AMZN", "NFLX"],
    "AMZN": ["WMT", "TGT", "BABA", "SHOP", "EBAY"],
    "META": ["GOOGL", "SNAP", "PINS", "TTD", "NFLX"],
    "JPM": ["BAC", "WFC", "C", "GS", "MS"],
}


def stub_screener() -> ProviderResult:
    rows = [dict(r) for r in _STUB_SCREENER]
    return ProviderResult(
        data={"rows": rows},
        provider="stub",
        mode="STUB",
        detail="EQS stub universe — set FMP_API_KEY or use cached fundamentals",
    )


def has_curated_peers(ticker: str) -> bool:
    return ticker.upper() in _STUB_PEERS


def stub_peers(ticker: str) -> ProviderResult:
    symbol = ticker.upper()
    peers = list(_STUB_PEERS.get(symbol) or ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA"])
    peers = [p for p in peers if p != symbol][:6]
    return ProviderResult(
        data={"peers": peers},
        provider="stub",
        mode="STUB",
        detail="COMP stub peers — FMP peers unavailable or unconfigured",
    )
