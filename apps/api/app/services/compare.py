from __future__ import annotations

import re
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import fmp, stub
from app.providers.base import meta_dict
from app.services import fundamentals as fundamentals_svc
from app.services import quotes as quotes_svc
from app.services.budget import FmpBudget

_US_SIMPLE = re.compile(r"^[A-Z]{1,5}(?:\.[A-Z])?$")


def _cached_fundamentals(cache: SQLiteTTLCache, ticker: str) -> dict[str, Any] | None:
    hit = cache.get(f"fundamentals:{ticker.upper()}")
    if not hit:
        return None
    return dict(hit["payload"])


def _normalize_peers(subject: str, peers: list[str]) -> list[str]:
    """Drop exotic exchange suffixes when the subject looks like a US equity."""
    subject_u = subject.upper()
    subject_simple = bool(re.fullmatch(r"[A-Z]{1,5}", subject_u))
    out: list[str] = []
    for raw in peers:
        p = str(raw).upper().strip()
        if not p or p == subject_u:
            continue
        if subject_simple and not _US_SIMPLE.match(p):
            continue
        out.append(p)
    return list(dict.fromkeys(out))


def _industry_peers_from_cache(cache: SQLiteTTLCache, ticker: str, industry: str | None) -> list[str]:
    if not industry:
        return []
    peers: list[str] = []
    for entry in cache.scan_prefix("fundamentals:"):
        payload = entry.get("payload") or {}
        t = (payload.get("ticker") or "").upper()
        if not t or t == ticker.upper():
            continue
        if (payload.get("industry") or "").lower() == industry.lower():
            peers.append(t)
    return _normalize_peers(ticker, peers)[:8]


async def get_compare(
    settings: Settings,
    cache: SQLiteTTLCache,
    ticker: str,
    *,
    max_peers: int = 5,
) -> dict[str, Any]:
    symbol = ticker.upper()
    budget = FmpBudget(cache, settings)
    peers_key = f"peers:{symbol}"
    peers: list[str] = []
    provider = "cache"
    mode = "CACHE"
    detail = "COMP peers from cache"

    hit = cache.get(peers_key)
    if hit and isinstance(hit["payload"], dict):
        peers = _normalize_peers(
            symbol, [str(p).upper() for p in (hit["payload"].get("peers") or []) if p]
        )
        provider = hit.get("provider") or "cache"
        mode = "CACHE"
        detail = "SQLite peer-list cache hit"
        peers_fetched_at = hit["fetched_at"]
    else:
        peers_fetched_at = None
        # Curated mega-cap map first — FMP free stock-peers often returns OTC ADRs
        stub_result = stub.stub_peers(symbol)
        curated = list(stub_result.data.get("peers") or [])
        if stub.has_curated_peers(symbol) and curated:
            peers = curated
            provider = "stub"
            mode = "STUB"
            detail = "Curated COMP peer map (FMP free peers often OTC/ADR junk)"
            peers_fetched_at = cache.set(
                peers_key,
                {"peers": peers},
                settings.ttl_peers,
                provider="stub",
            )
        elif settings.fmp_configured and budget.can_call():
            result = await fmp.fetch_peers(settings, symbol)
            if result and result.mode != "UNAVAILABLE" and result.data.get("peers"):
                cleaned = _normalize_peers(symbol, list(result.data["peers"]))
                if cleaned:
                    budget.record(1)
                    peers = cleaned
                    provider = "fmp"
                    mode = "LIVE"
                    detail = (result.detail or "FMP stock-peers") + f" kept={len(cleaned)}"
                    peers_fetched_at = cache.set(
                        peers_key,
                        {"peers": peers},
                        settings.ttl_peers,
                        provider="fmp",
                    )
                else:
                    detail = "FMP peers discarded (non-US junk for US subject)"
        if not peers:
            # Industry neighbors from warmed FA/DES cache (free)
            subject_cached = _cached_fundamentals(cache, symbol)
            industry = (subject_cached or {}).get("industry")
            peers = _industry_peers_from_cache(cache, symbol, industry)
            if peers:
                provider = "cache"
                mode = "CACHE"
                detail = "Industry peers from fundamentals cache"
                peers_fetched_at = cache.set(
                    peers_key,
                    {"peers": peers},
                    settings.ttl_peers,
                    provider="cache",
                )
        if not peers:
            peers = curated or list(stub.stub_peers(symbol).data["peers"])
            provider = "stub"
            mode = "STUB"
            detail = stub_result.detail or "stub peers"
            peers_fetched_at = cache.set(
                peers_key,
                {"peers": peers},
                settings.ttl_peers,
                provider="stub",
            )

    peers = [p for p in dict.fromkeys(peers) if p != symbol][: max(1, min(int(max_peers), 8))]

    # Subject: full fundamentals path (cache-first, may spend budget).
    # Peers: cache-only fundamentals — never N× FMP profile pulls for COMP.
    subject_fund = await fundamentals_svc.get_fundamentals(settings, cache, symbol)
    subject_quote = await quotes_svc.get_quote(settings, cache, symbol)

    rows: list[dict[str, Any]] = []

    def build_row(
        t: str,
        *,
        fund: dict[str, Any] | None,
        quote: dict[str, Any] | None,
        is_subject: bool,
    ) -> dict[str, Any]:
        ratios = (fund or {}).get("ratios") or {}
        return {
            "ticker": t,
            "name": (fund or {}).get("name"),
            "sector": (fund or {}).get("sector"),
            "industry": (fund or {}).get("industry"),
            "last": (quote or {}).get("last"),
            "change_pct": (quote or {}).get("change_pct"),
            "market_cap": (fund or {}).get("market_cap"),
            "pe": ratios.get("pe")
            if ratios.get("pe") is not None
            else (fund or {}).get("pe"),
            "eps": ratios.get("eps")
            if ratios.get("eps") is not None
            else (fund or {}).get("eps"),
            "revenue_ttm": (fund or {}).get("revenue_ttm"),
            "beta": ratios.get("beta"),
            "profit_margin": ratios.get("profit_margin"),
            "is_subject": is_subject,
        }

    rows.append(
        build_row(symbol, fund=subject_fund, quote=subject_quote, is_subject=True)
    )

    for peer in peers:
        fund = _cached_fundamentals(cache, peer)
        quote = await quotes_svc.get_quote(settings, cache, peer)
        rows.append(build_row(peer, fund=fund, quote=quote, is_subject=False))

    body = {
        "ticker": symbol,
        "peers": peers,
        "rows": rows,
    }
    return {
        **body,
        "meta": meta_dict(
            provider=provider,
            mode=mode,
            cached=mode == "CACHE",
            fetched_at=peers_fetched_at,
            ttl_seconds=settings.ttl_peers,
            detail=detail,
        ),
        "fmp_budget_remaining": budget.remaining,
    }
