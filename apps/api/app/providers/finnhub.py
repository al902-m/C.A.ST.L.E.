from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult, utcnow_iso

BASE = "https://finnhub.io/api/v1"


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


async def fetch_news(settings: Settings, ticker: str | None) -> ProviderResult | None:
    if not settings.finnhub_configured:
        return None
    async with httpx.AsyncClient(timeout=20.0) as client:
        if ticker:
            from datetime import datetime, timedelta, timezone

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
        items = []
        for i, row in enumerate(raw[:40]):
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
                }
            )
        return ProviderResult(
            data={"ticker": ticker.upper() if ticker else None, "items": items},
            provider="finnhub",
            mode="LIVE",
            detail="Finnhub news",
        )


def datetime_from_unix(ts: Any) -> str | None:
    try:
        from datetime import datetime, timezone

        return datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
    except Exception:
        return None
