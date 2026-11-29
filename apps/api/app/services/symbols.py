"""Keyless ticker ↔ company name search (SEC company_tickers.json).

Used by CMD palette autocomplete — no API secrets required.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers.base import meta_dict

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
TTL_SECONDS = 86400  # 24h — SEC mapping is stable


def _score(ticker: str, name: str, q: str) -> int:
    t = ticker.upper()
    n = name.upper()
    if t == q:
        return 1000
    if t.startswith(q):
        return 800 - len(t)
    if n.startswith(q):
        return 600
    for w in n.replace(",", " ").replace(".", " ").split():
        if w.startswith(q):
            return 500
    if q in t:
        return 300
    if q in n:
        return 200
    return 0


async def _load_universe(settings: Settings, cache: SQLiteTTLCache) -> list[dict[str, str]]:
    hit = cache.get("symbols:sec:universe")
    if hit and isinstance(hit.get("payload"), dict):
        rows = hit["payload"].get("rows")
        if isinstance(rows, list) and rows:
            return rows

    headers = {"User-Agent": settings.sec_user_agent, "Accept": "application/json"}
    rows: list[dict[str, str]] = []
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(TICKERS_URL, headers=headers)
            if resp.status_code < 400:
                mapping = resp.json()
                if isinstance(mapping, dict):
                    for row in mapping.values():
                        ticker = str(row.get("ticker") or "").upper().strip()
                        name = str(row.get("title") or "").strip()
                        if ticker and name:
                            rows.append({"ticker": ticker, "name": name, "exchange": "SEC"})
    except Exception:
        rows = []

    cache.set(
        "symbols:sec:universe",
        {"rows": rows},
        TTL_SECONDS,
        provider="edgar",
    )
    return rows


async def search_symbols(
    settings: Settings,
    cache: SQLiteTTLCache,
    q: str,
    *,
    limit: int = 12,
) -> dict[str, Any]:
    query = (q or "").strip().upper()
    if len(query) < 1:
        return {
            "query": q or "",
            "results": [],
            "meta": meta_dict(
                provider="edgar",
                mode="LIVE",
                cached=False,
                fetched_at=None,
                ttl_seconds=TTL_SECONDS,
                detail="Empty query",
            ),
        }

    cache_key = f"symbols:search:{query}:{limit}"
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

    universe = await _load_universe(settings, cache)
    ranked: list[tuple[int, dict[str, str]]] = []
    for row in universe:
        s = _score(row["ticker"], row["name"], query)
        if s > 0:
            ranked.append((s, row))
    ranked.sort(key=lambda x: (-x[0], x[1]["ticker"]))
    results = [
        {"ticker": r["ticker"], "name": r["name"], "exchange": r.get("exchange")}
        for _, r in ranked[:limit]
    ]

    body = {"query": query, "results": results}
    provider = "edgar" if universe else "stub"
    fetched_at = cache.set(cache_key, body, 3600, provider=provider)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=provider,
        mode="LIVE" if universe else "UNAVAILABLE",
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=3600,
        detail=f"{len(results)} hits · SEC company_tickers",
    )
    return out
