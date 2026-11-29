from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import finnhub, public_rss, stub
from app.providers.base import meta_dict


async def get_news(
    settings: Settings, cache: SQLiteTTLCache, ticker: str | None
) -> dict[str, Any]:
    """Ticker-scoped company news when ticker set; market feed only when ticker is None."""
    sym = (ticker or "").strip().upper() or None
    key = f"news:{(sym or 'MARKET')}"
    hit = cache.get(key)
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

    result = await finnhub.fetch_news(settings, sym)
    providers: list[str] = []
    items: list[dict[str, Any]] = []
    sentiment = None
    detail_bits: list[str] = []

    if result is not None and result.mode != "UNAVAILABLE":
        providers.append(result.provider)
        items = list((result.data or {}).get("items") or [])
        sentiment = (result.data or {}).get("sentiment")
        if result.detail:
            detail_bits.append(result.detail)

    # Keyless Google News RSS — strengthens ticker scope when Finnhub empty/missing
    if sym:
        rss = await public_rss.fetch_keyword_rss(f"{sym} stock OR shares OR earnings")
        if rss and rss.mode != "UNAVAILABLE":
            providers.append(rss.provider)
            seen = {str(i.get("headline") or "").lower() for i in items}
            for row in (rss.data or {}).get("items") or []:
                hl = str(row.get("headline") or "")
                if hl.lower() in seen:
                    continue
                items.append(
                    {
                        "id": row.get("id"),
                        "headline": hl,
                        "source": row.get("source") or "gnews-rss",
                        "url": row.get("url"),
                        "published_at": row.get("published_at"),
                        "summary": row.get("summary"),
                        "sentiment": None,
                    }
                )
                seen.add(hl.lower())
            if rss.detail:
                detail_bits.append(rss.detail)

    if not items:
        stub_r = stub.stub_news(sym)
        providers.append(stub_r.provider)
        items = list((stub_r.data or {}).get("items") or [])
        sentiment = (stub_r.data or {}).get("sentiment")
        if stub_r.detail:
            detail_bits.append(stub_r.detail)
        mode = "STUB"
    else:
        mode = "DELAYED" if sym else "LIVE"

    body = {
        "ticker": sym,
        "scope": "ticker" if sym else "market",
        "sentiment": sentiment,
        "items": items[:60],
    }
    provider = "+".join(dict.fromkeys(providers)) or "news"
    fetched_at = cache.set(key, body, settings.ttl_news, provider=provider)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=provider,
        mode=mode,  # type: ignore[arg-type]
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_news,
        detail="; ".join(detail_bits) or (
            f"Company NEWS · {sym}" if sym else "Market NEWS"
        ),
    )
    return out
