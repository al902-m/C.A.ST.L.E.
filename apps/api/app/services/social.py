"""Phase 11 — SOC: public headline / discussion proxies (free & open only)."""

from __future__ import annotations

import asyncio
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import finnhub, public_rss
from app.providers.base import meta_dict
from app.providers.base import ProviderResult
from app.providers.concurrency import limited

# Honest static status for vectors we intentionally do not call.
_X_STATUS = {
    "id": "x",
    "label": "X / paid social",
    "available": False,
    "mode": "UNAVAILABLE",
    "detail": "Not used — Phase 11 is free/keyless only (no X API, no paid social)",
    "item_count": 0,
}
_REDDIT_STATUS = {
    "id": "reddit",
    "label": "Reddit",
    "available": False,
    "mode": "UNAVAILABLE",
    "detail": "Not used — Reddit ToS requires OAuth app credentials (not configured)",
    "item_count": 0,
}


def _finnhub_to_soc_items(news_payload: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in news_payload.get("items") or []:
        out.append(
            {
                "id": f"fh-{row.get('id')}",
                "headline": row.get("headline") or "",
                "source": row.get("source"),
                "url": row.get("url"),
                "published_at": row.get("published_at"),
                "summary": row.get("summary"),
                "vector": "finnhub",
            }
        )
    return out


def _dedupe(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for it in items:
        key = (it.get("url") or it.get("headline") or "").strip().lower()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(it)
    return out


async def get_social(
    settings: Settings,
    cache: SQLiteTTLCache,
    ticker: str | None,
    query: str | None = None,
) -> dict[str, Any]:
    """Aggregate free public headline proxies for SOC pane."""
    sym = (ticker or "").strip().upper() or None
    q = (query or "").strip() or sym or "markets"
    cache_key = f"soc:{(sym or 'MARKET')}:{q.upper()}"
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

    items: list[dict[str, Any]] = []
    vectors: list[dict[str, Any]] = []
    providers_used: list[str] = []
    modes: list[str] = []

    async def _fh() -> ProviderResult | None:
        if not settings.finnhub_configured:
            return None
        return await finnhub.fetch_news(settings, sym)

    async def _rss() -> ProviderResult:
        rss = await public_rss.fetch_keyword_rss(q)
        rss_items = list((rss.data or {}).get("items") or [])
        if rss.mode == "UNAVAILABLE" or not rss_items:
            bbc = await public_rss.fetch_bbc_business()
            if bbc.mode != "UNAVAILABLE" and (bbc.data or {}).get("items"):
                return bbc
        return rss

    # Parallel free upstreams — concurrency capped via CASTLE_FETCH_CONCURRENCY
    fh, rss = await asyncio.gather(limited(_fh()), limited(_rss()))

    fh_items: list[dict[str, Any]] = []
    if fh is None:
        vectors.append(
            {
                "id": "finnhub",
                "label": "Finnhub news",
                "available": False,
                "mode": "UNAVAILABLE",
                "detail": "FINNHUB_API_KEY not set — using public RSS when available",
                "item_count": 0,
            }
        )
        modes.append("UNAVAILABLE")
    elif fh.mode != "UNAVAILABLE" and fh.data:
        fh_items = _finnhub_to_soc_items(fh.data)
        items.extend(fh_items)
        providers_used.append("finnhub")
        modes.append(fh.mode)
        vectors.append(
            {
                "id": "finnhub",
                "label": "Finnhub news",
                "available": True,
                "mode": fh.mode,
                "detail": fh.detail or "Finnhub company/market news",
                "item_count": len(fh_items),
            }
        )
    else:
        vectors.append(
            {
                "id": "finnhub",
                "label": "Finnhub news",
                "available": False,
                "mode": "UNAVAILABLE",
                "detail": fh.detail or "Finnhub news unavailable",
                "item_count": 0,
            }
        )
        modes.append("UNAVAILABLE")

    rss_items = list((rss.data or {}).get("items") or [])
    if rss.mode != "UNAVAILABLE" and rss_items:
        items.extend(rss_items)
        providers_used.append(rss.provider)
        modes.append(rss.mode)
        vectors.append(
            {
                "id": "rss",
                "label": "Public RSS",
                "available": True,
                "mode": rss.mode,
                "detail": rss.detail or "Keyless public RSS",
                "item_count": len(rss_items),
            }
        )
    else:
        vectors.append(
            {
                "id": "rss",
                "label": "Public RSS",
                "available": False,
                "mode": "UNAVAILABLE",
                "detail": rss.detail or "Public RSS unavailable",
                "item_count": 0,
            }
        )
        modes.append("UNAVAILABLE")

    # 3) Intentionally unused vectors — honest badges
    vectors.append(dict(_REDDIT_STATUS))
    vectors.append(dict(_X_STATUS))

    items = _dedupe(items)[:50]
    any_live = any(v["available"] for v in vectors if v["id"] in ("finnhub", "rss"))
    if not any_live:
        mode = "UNAVAILABLE"
        provider = "soc"
        detail = "All free SOC vectors unavailable — check FINNHUB_API_KEY or network/RSS"
    elif "UNAVAILABLE" in modes and any(m != "UNAVAILABLE" for m in modes):
        mode = "DELAYED"
        provider = "+".join(providers_used) or "soc"
        detail = "SOC partial — some vectors unavailable (see badges)"
    else:
        mode = "LIVE" if "LIVE" in modes else (modes[0] if modes else "DELAYED")
        provider = "+".join(providers_used) or "soc"
        detail = f"SOC free proxies · {len(items)} headlines"

    payload: dict[str, Any] = {
        "ticker": sym,
        "query": q,
        "items": items,
        "vectors": vectors,
    }
    fetched_at = cache.set(cache_key, payload, settings.ttl_social, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode=mode,  # type: ignore[arg-type]
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_social,
        detail=detail,
    )
    return out
