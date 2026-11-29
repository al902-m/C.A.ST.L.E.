"""OB / BOOK — trade tape + thin book / venue activity from free feeds (not OMS)."""

from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import alpaca, okx_book, stooq
from app.providers.base import join_providers, meta_dict, utcnow_iso
from app.services import bars as bars_svc
from app.services import quotes as quotes_svc
from app.services.markets import EXCHANGES, INDICES

TTL_TICKER = 20
TTL_VENUE = 120

# When Stooq index CSV is down, map venue index → liquid ETF / proxy for volume.
_INDEX_FALLBACKS: dict[str, str] = {
    "^SPX": "SPY",
    "^DJI": "DIA",
    "^NDQ": "QQQ",
    "^RUT": "IWM",
    "^TSX": "EWC",
    "^FTSE": "EWU",
    "^GDAXI": "EWG",
    "^FCHI": "EWQ",
    "^N225": "EWJ",
    "^HSI": "EWH",
    "^AORD": "EWA",
    "^BVSP": "EWZ",
    "^MXX": "EWW",
    "^SSMI": "EWL",
    "^IBEX": "EWP",
    "^STOXX50E": "FEZ",
    "^AEX": "EWN",
    "^SSEC": "ASHR",
    "^KS11": "EWY",
    "^BSESN": "INDA",
}

# Liquid proxies per venue — volume/liquidity screen, not a full constituent tape.
_VENUE_PROXIES: dict[str, list[str]] = {
    "NYSE": ["JPM", "XOM", "JNJ", "WMT", "V", "PG", "MA", "HD"],
    "NASDAQ": ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA", "AVGO"],
    "TSX": ["RY.TO", "TD.TO", "SHOP.TO", "ENB.TO", "CNQ.TO"],
    "LSE": ["SHEL.L", "AZN.L", "HSBA.L", "BP.L", "ULVR.L"],
    "XETRA": ["SAP.DE", "SIE.DE", "ALV.DE", "DTE.DE", "BMW.DE"],
    "EPA": ["MC.PA", "OR.PA", "TTE.PA", "SAN.PA", "AIR.PA"],
    "TSE": ["7203.T", "6758.T", "9984.T", "8306.T", "6861.T"],
    "HKEX": ["0700.HK", "9988.HK", "0005.HK", "0941.HK", "1299.HK"],
    "ASX": ["BHP.AX", "CBA.AX", "CSL.AX", "NAB.AX", "WBC.AX"],
    "B3": ["PETR4.SA", "VALE3.SA", "ITUB4.SA", "BBDC4.SA"],
    "KRX": ["005930.KS", "000660.KS", "035420.KS"],
    "BSE": ["RELIANCE.NS", "TCS.NS", "INFY.NS", "HDFCBANK.NS"],
    "SIX": ["NESN.SW", "ROG.SW", "NOVN.SW", "UBSG.SW"],
    "BME": ["ITX.MC", "SAN.MC", "TEF.MC"],
    "BMV": ["AMXL.MX", "WALMEX.MX", "GFNORTEO.MX"],
    "SSE": ["600519.SS", "601318.SS", "600036.SS"],
}

_DEPTH_UNAVAILABLE = (
    "L2 depth unavailable on free equity tier — NBBO / last prints / volume bars only"
)


def _exchange_by_code(code: str) -> dict[str, str] | None:
    c = code.strip().upper()
    for e in EXCHANGES:
        if e["code"] == c:
            return e
    return None


def _index_label(index_id: str) -> str:
    for row in INDICES:
        if row["id"].upper() == index_id.upper() or row["id"].upper().lstrip("^") == index_id.upper().lstrip("^"):
            return row["label"]
    return index_id


def _spread(bid: float | None, ask: float | None) -> tuple[float | None, float | None]:
    if bid is None or ask is None or bid <= 0 or ask <= 0:
        return None, None
    spread = ask - bid
    mid = (ask + bid) / 2.0
    bps = (spread / mid) * 10_000.0 if mid else None
    return spread, bps


def _levels_from_nbbo(
    bid: float | None,
    ask: float | None,
    *,
    bid_sz: float | None = None,
    ask_sz: float | None = None,
) -> list[dict[str, Any]]:
    levels: list[dict[str, Any]] = []
    if bid is not None and bid > 0:
        levels.append({"price": bid, "size": bid_sz, "side": "bid"})
    if ask is not None and ask > 0:
        levels.append({"price": ask, "size": ask_sz, "side": "ask"})
    return levels


async def get_ticker_book(
    settings: Settings,
    cache: SQLiteTTLCache,
    ticker: str,
) -> dict[str, Any]:
    symbol = ticker.strip().upper()
    cache_key = f"ob:ticker:{symbol}"
    hit = cache.get(cache_key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit",
        )
        return payload

    providers: list[str] = []
    detail_bits: list[str] = []
    levels: list[dict[str, Any]] = []
    trades: list[dict[str, Any]] = []
    depth_available = False
    depth_note: str | None = _DEPTH_UNAVAILABLE
    last: float | None = None
    bid: float | None = None
    ask: float | None = None
    volume: float | None = None
    bid_sz: float | None = None
    ask_sz: float | None = None

    # Crypto path — real public L2 on OKX
    crypto_book = await okx_book.fetch_book(symbol, depth=12)
    if crypto_book and crypto_book.mode != "UNAVAILABLE" and crypto_book.data.get("levels"):
        levels = list(crypto_book.data["levels"])
        depth_available = True
        depth_note = None
        providers.append("okx")
        detail_bits.append(crypto_book.detail or "OKX L2")
        tick = await okx_book.fetch_ticker(symbol)
        if tick and tick.mode != "UNAVAILABLE" and tick.data:
            last = tick.data.get("last")
            bid = tick.data.get("bid")
            ask = tick.data.get("ask")
            volume = tick.data.get("volume")
            bid_sz = tick.data.get("bid_sz")
            ask_sz = tick.data.get("ask_sz")
            detail_bits.append(tick.detail or "OKX ticker")
        crypto_trades = await okx_book.fetch_trades(symbol, limit=40)
        if crypto_trades and crypto_trades.mode != "UNAVAILABLE":
            trades = list(crypto_trades.data.get("trades") or [])
            detail_bits.append(crypto_trades.detail or "OKX trades")
    else:
        # Equity path — Alpaca IEX quote + trades; Finnhub/Stooq enrich
        quote = await quotes_svc.get_quote(settings, cache, symbol)
        q_meta = quote.get("meta") or {}
        providers.append(str(q_meta.get("provider") or "quote"))
        last = quote.get("last")
        bid = quote.get("bid")
        ask = quote.get("ask")
        volume = quote.get("volume")
        levels = _levels_from_nbbo(bid, ask)
        if q_meta.get("detail"):
            detail_bits.append(str(q_meta["detail"]))

        trade_res = await alpaca.fetch_trades(settings, symbol, limit=40)
        if trade_res and trade_res.mode != "UNAVAILABLE":
            trades = list(trade_res.data.get("trades") or [])
            providers.append("alpaca")
            detail_bits.append(trade_res.detail or "Alpaca trades")
        elif trade_res is None or trade_res.mode == "UNAVAILABLE":
            latest = await alpaca.fetch_latest_trade(settings, symbol)
            if latest and latest.mode != "UNAVAILABLE" and latest.data.get("price") is not None:
                trades = [
                    {
                        "t": latest.data.get("t") or utcnow_iso(),
                        "price": latest.data["price"],
                        "size": latest.data.get("size"),
                        "exchange": latest.data.get("exchange"),
                        "conditions": None,
                    }
                ]
                providers.append("alpaca")
                detail_bits.append(latest.detail or "Alpaca latest trade")
                if last is None:
                    last = latest.data["price"]

        # Stooq volume fallback for equities when quote volume missing
        if volume is None:
            st = await stooq.fetch_quotes([symbol.lower()])
            if st.mode != "UNAVAILABLE" and st.data.get("quotes"):
                q0 = st.data["quotes"][0]
                volume = q0.get("volume")
                if last is None:
                    last = q0.get("last")
                providers.append("stooq")
                detail_bits.append(st.detail or "Stooq volume")

    # Volume bars from existing bars service (1D) — skip for crypto OKX path
    volume_bars: list[dict[str, Any]] = []
    if not depth_available or "okx" not in providers:
        try:
            bars_payload = await bars_svc.get_bars(settings, cache, symbol, "1D")
            for b in bars_payload.get("bars") or []:
                v = b.get("v")
                if v is None:
                    continue
                volume_bars.append({"t": b.get("t"), "v": float(v), "c": b.get("c")})
            b_meta = bars_payload.get("meta") or {}
            if b_meta.get("provider"):
                providers.append(str(b_meta["provider"]))
            if volume is None and volume_bars:
                volume = float(sum(x["v"] for x in volume_bars))
        except Exception:
            pass

    # If crypto book left bid/ask empty, derive from top of book
    if bid is None or ask is None:
        bids = [lv for lv in levels if lv.get("side") == "bid"]
        asks = [lv for lv in levels if lv.get("side") == "ask"]
        if bid is None and bids:
            bid = float(bids[0]["price"])
            bid_sz = bids[0].get("size")
        if ask is None and asks:
            ask = float(asks[0]["price"])
            ask_sz = asks[0].get("size")
    if not levels:
        levels = _levels_from_nbbo(bid, ask, bid_sz=bid_sz, ask_sz=ask_sz)

    spread, spread_bps = _spread(bid, ask)
    provider = join_providers(*providers) or "stub"
    mode = "LIVE" if (trades or levels or last is not None) else "UNAVAILABLE"
    detail = " · ".join(d for d in detail_bits if d) or "OB ticker board"

    payload: dict[str, Any] = {
        "scope": "ticker",
        "ticker": symbol,
        "last": last,
        "bid": bid,
        "ask": ask,
        "spread": spread,
        "spread_bps": spread_bps,
        "volume": volume,
        "depth_available": depth_available,
        "depth_note": depth_note,
        "levels": levels,
        "trades": trades,
        "volume_bars": volume_bars[-48:],
    }
    fetched_at = cache.set(cache_key, payload, TTL_TICKER, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode=mode if not depth_available and mode == "LIVE" else mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL_TICKER,
        detail=detail,
    )
    # Prefer DELAYED when only Stooq/Finnhub path and no live prints
    if mode == "LIVE" and "alpaca" not in provider and "okx" not in provider:
        out["meta"]["mode"] = "DELAYED"
    return out


async def get_exchange_book(
    settings: Settings,
    cache: SQLiteTTLCache,
    code: str,
) -> dict[str, Any]:
    exch = _exchange_by_code(code)
    if not exch:
        return {
            "scope": "exchange",
            "code": code.strip().upper(),
            "name": code.strip().upper(),
            "country": "",
            "index": "",
            "index_label": "",
            "index_last": None,
            "index_change_pct": None,
            "index_volume": None,
            "trade_count_proxy": 0,
            "volume_proxy": None,
            "constituents": [],
            "depth_note": "Unknown venue code — try OB NYSE / OB NASDAQ / OB EXCH",
            "meta": meta_dict(
                provider="none",
                mode="UNAVAILABLE",
                cached=False,
                fetched_at=utcnow_iso(),
                ttl_seconds=None,
                detail=f"Unknown exchange code {code!r}",
            ),
        }

    cache_key = f"ob:exch:{exch['code']}"
    hit = cache.get(cache_key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit",
        )
        return payload

    providers: list[str] = []
    index_sym = exch["index"]
    index_last = None
    index_chg = None
    index_vol = None

    st = await stooq.fetch_quotes([index_sym.lower()])
    if st.mode != "UNAVAILABLE" and st.data.get("quotes"):
        q0 = st.data["quotes"][0]
        index_last = q0.get("last")
        index_chg = q0.get("change_pct")
        index_vol = q0.get("volume")
        providers.append("stooq")

    proxies = _VENUE_PROXIES.get(exch["code"], [])
    # Prefer US liquid names for Alpaca; skip dotted international when no Alpaca path
    us_like = [t for t in proxies if "." not in t]
    sample = us_like[:6] if us_like else proxies[:4]
    constituents: list[dict[str, Any]] = []
    volume_proxy = 0.0
    have_vol = False

    for t in sample:
        try:
            q = await quotes_svc.get_quote(settings, cache, t)
        except Exception:
            continue
        vol = q.get("volume")
        if vol is None:
            try:
                bars_payload = await bars_svc.get_bars(settings, cache, t, "1D")
                vs = [float(b.get("v") or 0) for b in (bars_payload.get("bars") or [])]
                vol = sum(vs) if vs else None
                bprov = (bars_payload.get("meta") or {}).get("provider")
                if bprov:
                    providers.append(str(bprov))
            except Exception:
                vol = None
        if vol is not None:
            volume_proxy += float(vol)
            have_vol = True
        constituents.append(
            {
                "ticker": t,
                "last": q.get("last"),
                "change_pct": q.get("change_pct"),
                "volume": vol,
            }
        )
        qprov = (q.get("meta") or {}).get("provider")
        if qprov:
            providers.append(str(qprov))

    trade_count_proxy = sum(1 for c in constituents if c.get("last") is not None)
    provider = join_providers(*providers) or "stooq"
    payload: dict[str, Any] = {
        "scope": "exchange",
        "code": exch["code"],
        "name": exch["name"],
        "country": exch["country"],
        "index": index_sym,
        "index_label": _index_label(index_sym),
        "index_last": index_last,
        "index_change_pct": index_chg,
        "index_volume": index_vol,
        "trade_count_proxy": trade_count_proxy,
        "volume_proxy": volume_proxy if have_vol else None,
        "constituents": constituents,
        "depth_note": (
            "Venue aggregate from free delayed index + liquid proxies — "
            "not a consolidated exchange feed; no order entry"
        ),
    }
    fetched_at = cache.set(cache_key, payload, TTL_VENUE, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode="DELAYED",
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL_VENUE,
        detail=f"OB venue {exch['code']} · proxies={len(constituents)}",
    )
    return out


async def get_venues_summary(
    settings: Settings,
    cache: SQLiteTTLCache,
) -> dict[str, Any]:
    cache_key = "ob:venues"
    hit = cache.get(cache_key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit",
        )
        return payload

    symbols = sorted({e["index"].lower() for e in EXCHANGES})
    st = await stooq.fetch_quotes(symbols)
    by_sym: dict[str, dict[str, Any]] = {}
    for q in st.data.get("quotes") or []:
        sym = str(q.get("symbol") or "").upper()
        if sym:
            by_sym[sym] = q
            if sym.startswith("^"):
                by_sym[sym[1:]] = q

    providers: list[str] = []
    if st.mode != "UNAVAILABLE":
        providers.append("stooq")

    # Stooq often geo/blocks — fall back to liquid ETFs via quote service
    need_fallback = [
        e for e in EXCHANGES
        if not (by_sym.get(e["index"].upper()) or by_sym.get(e["index"].upper().lstrip("^")) or {}).get("last")
    ]
    fallback_cache: dict[str, dict[str, Any]] = {}
    for e in need_fallback:
        fb = _INDEX_FALLBACKS.get(e["index"].upper())
        if not fb or "." in fb:
            continue
        try:
            q = await quotes_svc.get_quote(settings, cache, fb)
        except Exception:
            continue
        if q.get("last") is None:
            continue
        fallback_cache[e["code"]] = q
        qprov = (q.get("meta") or {}).get("provider")
        if qprov:
            providers.append(str(qprov))

    venues: list[dict[str, Any]] = []
    for e in EXCHANGES:
        idx = e["index"].upper()
        q = by_sym.get(idx) or by_sym.get(idx.lstrip("^")) or {}
        last = q.get("last")
        chg = q.get("change_pct")
        vol = q.get("volume")
        if last is None and e["code"] in fallback_cache:
            fq = fallback_cache[e["code"]]
            last = fq.get("last")
            chg = fq.get("change_pct")
            vol = fq.get("volume")
        venues.append(
            {
                "code": e["code"],
                "name": e["name"],
                "country": e["country"],
                "index": e["index"],
                "index_label": _index_label(e["index"]),
                "index_last": last,
                "index_change_pct": chg,
                "index_volume": vol,
            }
        )

    used_fallback = bool(fallback_cache)
    depth_note = (
        "Exchange activity proxies via linked country indices (Stooq delayed). "
        "Drill with OB NYSE / BOOK NASDAQ. Not SIP; not OMS."
    )
    if used_fallback and st.mode == "UNAVAILABLE":
        depth_note = (
            "Stooq index feed unavailable — venue board uses liquid ETF proxies "
            "(SPY/QQQ/…). Drill OB NYSE / BOOK NASDAQ. Not SIP; not OMS."
        )

    payload: dict[str, Any] = {
        "scope": "venues",
        "venues": venues,
        "depth_note": depth_note,
    }
    provider = join_providers(*providers) or "none"
    mode = "DELAYED" if venues and any(v.get("index_last") is not None for v in venues) else "UNAVAILABLE"
    fetched_at = cache.set(cache_key, payload, TTL_VENUE, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode=mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL_VENUE,
        detail=(st.detail if st.mode != "UNAVAILABLE" else None)
        or (f"OB venues · ETF fallback n={len(fallback_cache)}" if used_fallback else "OB venues board"),
    )
    return out
