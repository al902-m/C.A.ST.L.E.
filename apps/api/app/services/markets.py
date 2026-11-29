"""EXCH / IDX / FX — free delayed market coverage (Stooq + Frankfurter)."""

from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import frankfurter, stooq
from app.providers.base import meta_dict

TTL = 300  # 5m — delayed desk board

# Country / region equity indices (Stooq symbols)
INDICES: list[dict[str, str]] = [
    {"id": "^SPX", "label": "S&P 500", "country": "US", "region": "Americas"},
    {"id": "^DJI", "label": "Dow Jones", "country": "US", "region": "Americas"},
    {"id": "^NDQ", "label": "Nasdaq 100", "country": "US", "region": "Americas"},
    {"id": "^RUT", "label": "Russell 2000", "country": "US", "region": "Americas"},
    {"id": "^TSX", "label": "S&P/TSX", "country": "CA", "region": "Americas"},
    {"id": "^BVSP", "label": "Bovespa", "country": "BR", "region": "Americas"},
    {"id": "^MXX", "label": "IPC Mexico", "country": "MX", "region": "Americas"},
    {"id": "^FTSE", "label": "FTSE 100", "country": "GB", "region": "EMEA"},
    {"id": "^GDAXI", "label": "DAX", "country": "DE", "region": "EMEA"},
    {"id": "^FCHI", "label": "CAC 40", "country": "FR", "region": "EMEA"},
    {"id": "^STOXX50E", "label": "Euro Stoxx 50", "country": "EU", "region": "EMEA"},
    {"id": "^AEX", "label": "AEX", "country": "NL", "region": "EMEA"},
    {"id": "^SSMI", "label": "SMI", "country": "CH", "region": "EMEA"},
    {"id": "^IBEX", "label": "IBEX 35", "country": "ES", "region": "EMEA"},
    {"id": "^N225", "label": "Nikkei 225", "country": "JP", "region": "APAC"},
    {"id": "^HSI", "label": "Hang Seng", "country": "HK", "region": "APAC"},
    {"id": "^SSEC", "label": "Shanghai Composite", "country": "CN", "region": "APAC"},
    {"id": "^KS11", "label": "KOSPI", "country": "KR", "region": "APAC"},
    {"id": "^BSESN", "label": "Sensex", "country": "IN", "region": "APAC"},
    {"id": "^AORD", "label": "ASX All Ordinaries", "country": "AU", "region": "APAC"},
]

# Exchange desks — linked to a representative index (institutional board, not venue feed)
EXCHANGES: list[dict[str, str]] = [
    {"code": "NYSE", "name": "New York Stock Exchange", "country": "US", "index": "^SPX", "tz": "America/New_York"},
    {"code": "NASDAQ", "name": "Nasdaq Stock Market", "country": "US", "index": "^NDQ", "tz": "America/New_York"},
    {"code": "TSX", "name": "Toronto Stock Exchange", "country": "CA", "index": "^TSX", "tz": "America/Toronto"},
    {"code": "B3", "name": "B3 Brasil", "country": "BR", "index": "^BVSP", "tz": "America/Sao_Paulo"},
    {"code": "BMV", "name": "Bolsa Mexicana", "country": "MX", "index": "^MXX", "tz": "America/Mexico_City"},
    {"code": "LSE", "name": "London Stock Exchange", "country": "GB", "index": "^FTSE", "tz": "Europe/London"},
    {"code": "XETRA", "name": "Deutsche Börse Xetra", "country": "DE", "index": "^GDAXI", "tz": "Europe/Berlin"},
    {"code": "EPA", "name": "Euronext Paris", "country": "FR", "index": "^FCHI", "tz": "Europe/Paris"},
    {"code": "SIX", "name": "SIX Swiss Exchange", "country": "CH", "index": "^SSMI", "tz": "Europe/Zurich"},
    {"code": "BME", "name": "Bolsas y Mercados Españoles", "country": "ES", "index": "^IBEX", "tz": "Europe/Madrid"},
    {"code": "TSE", "name": "Tokyo Stock Exchange", "country": "JP", "index": "^N225", "tz": "Asia/Tokyo"},
    {"code": "HKEX", "name": "Hong Kong Exchange", "country": "HK", "index": "^HSI", "tz": "Asia/Hong_Kong"},
    {"code": "SSE", "name": "Shanghai Stock Exchange", "country": "CN", "index": "^SSEC", "tz": "Asia/Shanghai"},
    {"code": "KRX", "name": "Korea Exchange", "country": "KR", "index": "^KS11", "tz": "Asia/Seoul"},
    {"code": "BSE", "name": "BSE India", "country": "IN", "index": "^BSESN", "tz": "Asia/Kolkata"},
    {"code": "ASX", "name": "Australian Securities Exchange", "country": "AU", "index": "^AORD", "tz": "Australia/Sydney"},
]

# Stooq FX pairs (basequote lowercase on wire)
FX_PAIRS = [
    "eurusd",
    "gbpusd",
    "usdjpy",
    "usdchf",
    "audusd",
    "usdcad",
    "nzdusd",
    "eurjpy",
    "eurgbp",
    "gbpjpy",
    "eurchf",
    "audjpy",
]


def _quote_map(quotes: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for q in quotes:
        sym = str(q.get("symbol") or "").upper()
        if sym:
            out[sym] = q
            # Stooq sometimes returns without ^
            if sym.startswith("^"):
                out[sym[1:]] = q
    return out


async def get_indices(
    settings: Settings,
    cache: SQLiteTTLCache,
    *,
    region: str | None = None,
) -> dict[str, Any]:
    reg = (region or "").strip().upper() or None
    cache_key = f"markets:idx:{reg or 'ALL'}"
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

    catalog = [i for i in INDICES if not reg or i["region"].upper() == reg or i["country"].upper() == reg]
    if not catalog:
        catalog = list(INDICES)
    result = await stooq.fetch_quotes([i["id"] for i in catalog])
    qmap = _quote_map(list((result.data or {}).get("quotes") or []))
    rows = []
    for i in catalog:
        q = qmap.get(i["id"].upper()) or {}
        rows.append(
            {
                **i,
                "last": q.get("last"),
                "change": q.get("change"),
                "change_pct": q.get("change_pct"),
                "open": q.get("open"),
                "high": q.get("high"),
                "low": q.get("low"),
                "as_of": q.get("as_of"),
            }
        )
    body = {"region": reg, "indices": rows}
    provider = result.provider
    fetched_at = cache.set(cache_key, body, settings.ttl_markets, provider=provider)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL,
        detail=result.detail,
    )
    return out


async def get_exchanges(
    settings: Settings,
    cache: SQLiteTTLCache,
) -> dict[str, Any]:
    cache_key = "markets:exch"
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

    idx_syms = sorted({e["index"] for e in EXCHANGES})
    result = await stooq.fetch_quotes(idx_syms)
    qmap = _quote_map(list((result.data or {}).get("quotes") or []))
    rows = []
    for e in EXCHANGES:
        q = qmap.get(e["index"].upper()) or {}
        rows.append(
            {
                **e,
                "index_label": next((i["label"] for i in INDICES if i["id"] == e["index"]), e["index"]),
                "last": q.get("last"),
                "change": q.get("change"),
                "change_pct": q.get("change_pct"),
                "as_of": q.get("as_of"),
            }
        )
    body = {"exchanges": rows}
    fetched_at = cache.set(cache_key, body, TTL, provider=result.provider)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=result.provider,
        mode=result.mode,
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL,
        detail=result.detail or "Exchange board · linked country indices (Stooq delayed)",
    )
    return out


async def get_forex(
    settings: Settings,
    cache: SQLiteTTLCache,
    *,
    base: str | None = None,
) -> dict[str, Any]:
    base_ccy = (base or "USD").upper()
    cache_key = f"markets:fx:{base_ccy}"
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

    # Prefer Stooq liquid pairs; Frankfurter for ECB reference matrix
    stooq_r = await stooq.fetch_quotes(FX_PAIRS)
    frank_r = await frankfurter.fetch_latest(base_ccy)

    pairs: list[dict[str, Any]] = []
    for q in (stooq_r.data or {}).get("quotes") or []:
        sym = str(q.get("symbol") or "").upper()
        if len(sym) >= 6:
            pairs.append(
                {
                    "pair": sym,
                    "base": sym[:3],
                    "quote": sym[3:6],
                    "rate": q.get("last"),
                    "change": q.get("change"),
                    "change_pct": q.get("change_pct"),
                    "source": "stooq",
                    "as_of": q.get("as_of"),
                }
            )

    ecb_pairs = list((frank_r.data or {}).get("pairs") or [])
    providers = "+".join(
        p for p in [stooq_r.provider if pairs else None, frank_r.provider if ecb_pairs else None] if p
    ) or "frankfurter"
    body = {
        "base": base_ccy,
        "pairs": pairs,
        "ecb_reference": {
            "date": (frank_r.data or {}).get("date"),
            "pairs": ecb_pairs,
        },
    }
    mode = "DELAYED" if pairs or ecb_pairs else "UNAVAILABLE"
    fetched_at = cache.set(cache_key, body, TTL, provider=providers)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=providers,
        mode=mode,  # type: ignore[arg-type]
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL,
        detail=f"Stooq FX tape + Frankfurter ECB ref · base={base_ccy}",
    )
    return out
