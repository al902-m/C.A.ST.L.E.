"""OKX public L2 book + trades (keyless) — crypto depth only; not equity SIP."""

from __future__ import annotations

from typing import Any

import httpx

from app.providers.base import ProviderResult, utcnow_iso

BOOKS = "https://www.okx.com/api/v5/market/books"
TRADES = "https://www.okx.com/api/v5/market/trades"
TICKER = "https://www.okx.com/api/v5/market/ticker"

# Common equity-desk crypto aliases → OKX spot instId
_CRYPTO_MAP: dict[str, str] = {
    "BTC": "BTC-USDT",
    "BTCUSD": "BTC-USDT",
    "BTC-USD": "BTC-USDT",
    "BTCUSDT": "BTC-USDT",
    "XBT": "BTC-USDT",
    "ETH": "ETH-USDT",
    "ETHUSD": "ETH-USDT",
    "ETH-USD": "ETH-USDT",
    "ETHUSDT": "ETH-USDT",
    "SOL": "SOL-USDT",
    "SOLUSD": "SOL-USDT",
    "SOL-USD": "SOL-USDT",
    "XRP": "XRP-USDT",
    "ADA": "ADA-USDT",
    "DOGE": "DOGE-USDT",
}


def resolve_inst(ticker: str) -> str | None:
    t = ticker.strip().upper().replace("/", "-")
    if t in _CRYPTO_MAP:
        return _CRYPTO_MAP[t]
    if t.endswith("-USDT") or t.endswith("-USD"):
        base = t.rsplit("-", 1)[0]
        return f"{base}-USDT"
    return None


async def fetch_book(ticker: str, *, depth: int = 10) -> ProviderResult | None:
    inst = resolve_inst(ticker)
    if not inst:
        return None
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(BOOKS, params={"instId": inst, "sz": str(min(max(depth, 1), 25))})
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX books HTTP {resp.status_code}",
            )
        rows = (resp.json() or {}).get("data") or []
        if not rows:
            return ProviderResult(
                data={},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX books empty for {inst}",
            )
        row = rows[0] if isinstance(rows[0], dict) else {}
        levels: list[dict[str, Any]] = []
        for bid in row.get("bids") or []:
            if not bid:
                continue
            try:
                levels.append(
                    {"price": float(bid[0]), "size": float(bid[1]), "side": "bid"}
                )
            except (TypeError, ValueError, IndexError):
                continue
        for ask in row.get("asks") or []:
            if not ask:
                continue
            try:
                levels.append(
                    {"price": float(ask[0]), "size": float(ask[1]), "side": "ask"}
                )
            except (TypeError, ValueError, IndexError):
                continue
        return ProviderResult(
            data={"inst": inst, "levels": levels, "ts": row.get("ts")},
            provider="okx",
            mode="LIVE" if levels else "UNAVAILABLE",
            detail=f"OKX public L2 · {inst} · {len(levels)} levels",
        )


async def fetch_trades(ticker: str, *, limit: int = 40) -> ProviderResult | None:
    inst = resolve_inst(ticker)
    if not inst:
        return None
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(TRADES, params={"instId": inst, "limit": str(min(max(limit, 1), 100))})
        if resp.status_code >= 400:
            return ProviderResult(
                data={"trades": []},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX trades HTTP {resp.status_code}",
            )
        rows = (resp.json() or {}).get("data") or []
        trades: list[dict[str, Any]] = []
        for r in rows:
            if not isinstance(r, dict):
                continue
            try:
                px = float(r["px"])
                sz = float(r["sz"]) if r.get("sz") is not None else None
            except (TypeError, ValueError, KeyError):
                continue
            ts = r.get("ts")
            if ts is not None:
                try:
                    # OKX ms epoch
                    from datetime import datetime, timezone

                    t_iso = datetime.fromtimestamp(int(ts) / 1000.0, tz=timezone.utc).isoformat()
                except (TypeError, ValueError):
                    t_iso = utcnow_iso()
            else:
                t_iso = utcnow_iso()
            trades.append(
                {
                    "t": t_iso,
                    "price": px,
                    "size": sz,
                    "exchange": "OKX",
                    "conditions": r.get("side"),
                }
            )
        return ProviderResult(
            data={"inst": inst, "trades": trades},
            provider="okx",
            mode="LIVE" if trades else "UNAVAILABLE",
            detail=f"OKX public trades · {inst} · n={len(trades)}",
        )


async def fetch_ticker(ticker: str) -> ProviderResult | None:
    inst = resolve_inst(ticker)
    if not inst:
        return None
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.get(TICKER, params={"instId": inst})
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX ticker HTTP {resp.status_code}",
            )
        rows = (resp.json() or {}).get("data") or []
        if not rows or not isinstance(rows[0], dict):
            return ProviderResult(
                data={},
                provider="okx",
                mode="UNAVAILABLE",
                detail=f"OKX ticker empty for {inst}",
            )
        row = rows[0]

        def _f(key: str) -> float | None:
            try:
                v = row.get(key)
                return float(v) if v not in (None, "") else None
            except (TypeError, ValueError):
                return None

        bid = _f("bidPx")
        ask = _f("askPx")
        last = _f("last")
        vol = _f("vol24h")
        return ProviderResult(
            data={
                "inst": inst,
                "last": last,
                "bid": bid,
                "ask": ask,
                "volume": vol,
                "bid_sz": _f("bidSz"),
                "ask_sz": _f("askSz"),
            },
            provider="okx",
            mode="LIVE" if last is not None else "UNAVAILABLE",
            detail=f"OKX public ticker · {inst}",
        )
