"""OKX public spot ticker fallback (keyless) — not Hyperliquid / proprietary terminal feeds."""

from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

# CoinGecko id → OKX instId
_ID_TO_INST: dict[str, str] = {
    "bitcoin": "BTC-USDT",
    "ethereum": "ETH-USDT",
    "solana": "SOL-USDT",
    "ripple": "XRP-USDT",
    "cardano": "ADA-USDT",
    "dogecoin": "DOGE-USDT",
}

TICKERS = "https://www.okx.com/api/v5/market/tickers"


async def fetch_spot(ids: list[str] | None = None) -> ProviderResult:
    wanted = ids or list(_ID_TO_INST.keys())
    inst_map = {i: _ID_TO_INST[i] for i in wanted if i in _ID_TO_INST}
    if not inst_map:
        return ProviderResult(
            data={"quotes": []},
            provider="okx",
            mode="UNAVAILABLE",
            detail="OKX: no mapped spot symbols for requested ids",
        )

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(TICKERS, params={"instType": "SPOT"})
        if resp.status_code >= 400:
            return ProviderResult(
                data={"quotes": []},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX HTTP {resp.status_code}",
            )
        try:
            body = resp.json()
        except Exception:
            body = {}
        rows = body.get("data") or []
        by_inst = {r.get("instId"): r for r in rows if isinstance(r, dict)}
        quotes = []
        for coin_id, inst in inst_map.items():
            row = by_inst.get(inst)
            if not row:
                continue
            last = row.get("last")
            open24 = row.get("open24h")
            change = None
            try:
                if last is not None and open24 not in (None, "", "0"):
                    change = (float(last) - float(open24)) / float(open24) * 100.0
            except (TypeError, ValueError, ZeroDivisionError):
                change = None
            sym = inst.split("-")[0]
            quotes.append(
                {
                    "id": coin_id,
                    "symbol": sym,
                    "name": sym,
                    "price_usd": float(last) if last is not None else None,
                    "change_24h_pct": change,
                    "market_cap_usd": None,
                }
            )
        return ProviderResult(
            data={"quotes": quotes},
            provider="okx",
            mode="LIVE" if quotes else "UNAVAILABLE",
            detail=f"OKX public spot · {len(quotes)} tickers (USDT≈USD; not perps)",
        )
