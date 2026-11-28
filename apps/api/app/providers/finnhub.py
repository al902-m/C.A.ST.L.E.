from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult, utcnow_iso

BASE = "https://finnhub.io/api/v1"

# Finnhub candle resolution + lookback days
_RANGE_CANDLE = {
    "1D": ("5", 2),
    "1W": ("60", 10),
    "1M": ("D", 40),
    "1Y": ("D", 400),
    "5Y": ("W", 400 * 7),
}


async def fetch_quote(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.finnhub_configured:
        return None
    symbol = ticker.upper()
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(
            f"{BASE}/quote",
            params={"symbol": symbol, "token": settings.finnhub_api_key},
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="finnhub",
                mode="UNAVAILABLE",
                detail=f"Finnhub quote HTTP {resp.status_code}",
            )
        q = resp.json()
        return ProviderResult(
            data={
                "ticker": symbol,
                "last": q.get("c"),
                "bid": None,
                "ask": None,
                "change": q.get("d"),
                "change_pct": q.get("dp"),
                "volume": None,
                "as_of": utcnow_iso(),
            },
            provider="finnhub",
            mode="DELAYED",
            detail="Finnhub quote fallback",
        )


async def fetch_bars(settings: Settings, ticker: str, range_key: str) -> ProviderResult | None:
    """OHLCV candles — used when Alpaca returns empty/unavailable bars."""
    if not settings.finnhub_configured:
        return None
    symbol = ticker.upper()
    resolution, lookback_days = _RANGE_CANDLE.get(range_key, _RANGE_CANDLE["1M"])
    now = datetime.now(timezone.utc)
    to_ts = int(now.timestamp())
    from_ts = int((now - timedelta(days=lookback_days)).timestamp())
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            f"{BASE}/stock/candle",
            params={
                "symbol": symbol,
                "resolution": resolution,
                "from": from_ts,
                "to": to_ts,
                "token": settings.finnhub_api_key,
            },
        )
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="finnhub",
                mode="UNAVAILABLE",
                detail=f"Finnhub candle HTTP {resp.status_code}",
            )
        body = resp.json()
        if body.get("s") != "ok" or not body.get("t"):
            return ProviderResult(
                data={},
                provider="finnhub",
                mode="UNAVAILABLE",
                detail=f"Finnhub candle status={body.get('s')!r}",
            )
        bars: list[dict[str, Any]] = []
        times = body.get("t") or []
        for i, ts in enumerate(times):
            bars.append(
                {
                    "t": datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat(),
                    "o": float(body["o"][i]),
                    "h": float(body["h"][i]),
                    "l": float(body["l"][i]),
                    "c": float(body["c"][i]),
                    "v": float((body.get("v") or [0] * len(times))[i] or 0),
                }
            )
        return ProviderResult(
            data={"ticker": symbol, "range": range_key, "bars": bars},
            provider="finnhub",
            mode="DELAYED",
            detail=f"Finnhub candles (resolution={resolution})",
        )


async def fetch_news(settings: Settings, ticker: str | None) -> ProviderResult | None:
    if not settings.finnhub_configured:
        return None
    async with httpx.AsyncClient(timeout=20.0) as client:
        sentiment_map: dict[str, float] = {}
        if ticker:
            end = datetime.now(timezone.utc).date()
            start = end - timedelta(days=7)
            resp = await client.get(
                f"{BASE}/company-news",
                params={
                    "symbol": ticker.upper(),
                    "from": start.isoformat(),
                    "to": end.isoformat(),
                    "token": settings.finnhub_api_key,
                },
            )
            # news-sentiment is often paid-tier (403 on free); degrade quietly
            try:
                sent_resp = await client.get(
                    f"{BASE}/news-sentiment",
                    params={"symbol": ticker.upper(), "token": settings.finnhub_api_key},
                )
                if sent_resp.status_code < 400:
                    sent_body = sent_resp.json()
                    buzz = sent_body.get("sentiment") or {}
                    company = buzz.get("companyNewsScore")
                    if company is not None:
                        sentiment_map["_company"] = float(company)
            except Exception:
                pass
        else:
            resp = await client.get(
                f"{BASE}/news",
                params={"category": "general", "token": settings.finnhub_api_key},
            )
        if resp.status_code >= 400:
            return ProviderResult(
                data={"ticker": ticker.upper() if ticker else None, "items": []},
                provider="finnhub",
                mode="UNAVAILABLE",
                detail=f"Finnhub news HTTP {resp.status_code}",
            )
        raw: list[dict[str, Any]] = resp.json() if isinstance(resp.json(), list) else []
        company_score = sentiment_map.get("_company")
        items = []
        for i, row in enumerate(raw[:40]):
            # Per-article sentiment rare on free tier; fall back to company score
            article_sent = row.get("sentiment")
            if article_sent is None and company_score is not None:
                article_sent = company_score
            elif isinstance(article_sent, dict):
                article_sent = article_sent.get("score") or article_sent.get("compound")
            items.append(
                {
                    "id": str(row.get("id") or f"fh-{i}"),
                    "headline": row.get("headline") or row.get("title") or "",
                    "source": row.get("source"),
                    "url": row.get("url"),
                    "published_at": (
                        datetime_from_unix(row.get("datetime"))
                        if row.get("datetime")
                        else None
                    ),
                    "summary": row.get("summary"),
                    "sentiment": float(article_sent) if article_sent is not None else None,
                }
            )
        return ProviderResult(
            data={
                "ticker": ticker.upper() if ticker else None,
                "items": items,
                "sentiment": company_score,
            },
            provider="finnhub",
            mode="LIVE",
            detail="Finnhub news"
            + (f" · company sentiment={company_score:.3f}" if company_score is not None else ""),
        )


def datetime_from_unix(ts: Any) -> str | None:
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
    except Exception:
        return None
