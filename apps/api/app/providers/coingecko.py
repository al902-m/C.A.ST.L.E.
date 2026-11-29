from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

SIMPLE = "https://api.coingecko.com/api/v3/simple/price"
MARKETS = "https://api.coingecko.com/api/v3/coins/markets"

DEFAULT_IDS = ("bitcoin", "ethereum", "solana", "ripple", "cardano", "dogecoin")


async def fetch_spot(ids: list[str] | None = None) -> ProviderResult:
    """Optional crypto spot via CoinGecko (not Hyperliquid / proprietary terminal feeds)."""
    coin_ids = [i.strip().lower() for i in (ids or list(DEFAULT_IDS)) if i.strip()]
    if not coin_ids:
        coin_ids = list(DEFAULT_IDS)

    async with httpx.AsyncClient(timeout=20.0) as client:
        # Prefer markets for name/symbol/market cap; fall back to simple/price
        resp = await client.get(
            MARKETS,
            params={
                "vs_currency": "usd",
                "ids": ",".join(coin_ids),
                "order": "market_cap_desc",
                "per_page": len(coin_ids),
                "page": 1,
                "sparkline": "false",
                "price_change_percentage": "24h",
            },
        )
        if resp.status_code == 429:
            return ProviderResult(
                data={"quotes": []},
                provider="coingecko",
                mode="UNAVAILABLE",
                detail="CoinGecko rate limited (429)",
            )
        if resp.status_code < 400:
            rows = resp.json() if isinstance(resp.json(), list) else []
            quotes = []
            for row in rows:
                quotes.append(
                    {
                        "id": row.get("id"),
                        "symbol": (row.get("symbol") or "").upper(),
                        "name": row.get("name") or row.get("id"),
                        "price_usd": row.get("current_price"),
                        "change_24h_pct": row.get("price_change_percentage_24h"),
                        "market_cap_usd": row.get("market_cap"),
                    }
                )
            return ProviderResult(
                data={"quotes": quotes},
                provider="coingecko",
                mode="LIVE",
                detail=f"CoinGecko spot · {len(quotes)} coins",
            )

        # Fallback simple endpoint
        simple = await client.get(
            SIMPLE,
            params={
                "ids": ",".join(coin_ids),
                "vs_currencies": "usd",
                "include_24hr_change": "true",
            },
        )
        if simple.status_code >= 400:
            return ProviderResult(
                data={"quotes": []},
                provider="coingecko",
                mode="UNAVAILABLE",
                detail=f"CoinGecko HTTP {resp.status_code}/{simple.status_code}",
            )
        body = simple.json()
        quotes = []
        for cid in coin_ids:
            row = body.get(cid) or {}
            quotes.append(
                {
                    "id": cid,
                    "symbol": cid[:4].upper(),
                    "name": cid.replace("-", " ").title(),
                    "price_usd": row.get("usd"),
                    "change_24h_pct": row.get("usd_24h_change"),
                    "market_cap_usd": None,
                }
            )
        return ProviderResult(
            data={"quotes": quotes},
            provider="coingecko",
            mode="LIVE",
            detail=f"CoinGecko simple price · {len(quotes)}",
        )
