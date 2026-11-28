from __future__ import annotations

import hashlib
import json
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import fmp, stub
from app.providers.base import meta_dict
from app.services.budget import FmpBudget


def _norm_filters(
    *,
    sector: str | None,
    industry: str | None,
    exchange: str | None,
    min_market_cap: float | None,
    max_market_cap: float | None,
    min_pe: float | None,
    max_pe: float | None,
    min_price: float | None,
    max_price: float | None,
    limit: int,
) -> dict[str, Any]:
    return {
        "sector": sector.strip() if sector else None,
        "industry": industry.strip() if industry else None,
        "exchange": exchange.strip().upper() if exchange else None,
        "min_market_cap": min_market_cap,
        "max_market_cap": max_market_cap,
        "min_pe": min_pe,
        "max_pe": max_pe,
        "min_price": min_price,
        "max_price": max_price,
        "limit": max(1, min(int(limit), 100)),
    }


def _cache_key(filters: dict[str, Any]) -> str:
    blob = json.dumps(filters, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(blob.encode()).hexdigest()[:16]
    return f"screener:{digest}"


def _match_row(row: dict[str, Any], filters: dict[str, Any]) -> bool:
    sector = filters.get("sector")
    if sector and (row.get("sector") or "").lower() != sector.lower():
        return False
    industry = filters.get("industry")
    if industry and industry.lower() not in (row.get("industry") or "").lower():
        return False
    exchange = filters.get("exchange")
    if exchange and exchange not in (row.get("exchange") or "").upper():
        return False

    mcap = row.get("market_cap")
    if filters.get("min_market_cap") is not None and (
        mcap is None or float(mcap) < float(filters["min_market_cap"])
    ):
        return False
    if filters.get("max_market_cap") is not None and (
        mcap is None or float(mcap) > float(filters["max_market_cap"])
    ):
        return False

    pe = row.get("pe")
    if filters.get("min_pe") is not None and (pe is None or float(pe) < float(filters["min_pe"])):
        return False
    if filters.get("max_pe") is not None and (pe is None or float(pe) > float(filters["max_pe"])):
        return False

    price = row.get("price")
    if filters.get("min_price") is not None and (
        price is None or float(price) < float(filters["min_price"])
    ):
        return False
    if filters.get("max_price") is not None and (
        price is None or float(price) > float(filters["max_price"])
    ):
        return False
    return True


def _rows_from_fundamentals_cache(cache: SQLiteTTLCache) -> list[dict[str, Any]]:
    """Reuse already-warmed DES/FA payloads — zero FMP spend."""
    rows: list[dict[str, Any]] = []
    for entry in cache.scan_prefix("fundamentals:"):
        payload = entry.get("payload") or {}
        ticker = (payload.get("ticker") or entry["key"].split(":", 1)[-1]).upper()
        if not ticker:
            continue
        ratios = payload.get("ratios") or {}
        rows.append(
            {
                "ticker": ticker,
                "name": payload.get("name"),
                "sector": payload.get("sector"),
                "industry": payload.get("industry"),
                "exchange": payload.get("exchange"),
                "market_cap": payload.get("market_cap"),
                "price": None,
                "pe": ratios.get("pe") if ratios.get("pe") is not None else payload.get("pe"),
                "beta": ratios.get("beta"),
                "volume": None,
                "source": "cache",
            }
        )
    return rows


def _merge_rows(*groups: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_ticker: dict[str, dict[str, Any]] = {}
    priority = {"fmp": 3, "cache": 2, "stub": 1}
    for group in groups:
        for row in group:
            t = (row.get("ticker") or "").upper()
            if not t:
                continue
            existing = by_ticker.get(t)
            if not existing:
                by_ticker[t] = dict(row)
                continue
            # Prefer higher-priority source; fill nulls from the other
            src_new = priority.get(str(row.get("source")), 0)
            src_old = priority.get(str(existing.get("source")), 0)
            base = dict(existing) if src_old >= src_new else dict(row)
            other = row if src_old >= src_new else existing
            for k, v in other.items():
                if base.get(k) is None and v is not None:
                    base[k] = v
            by_ticker[t] = base
    return list(by_ticker.values())


async def run_screener(
    settings: Settings,
    cache: SQLiteTTLCache,
    *,
    sector: str | None = None,
    industry: str | None = None,
    exchange: str | None = None,
    min_market_cap: float | None = None,
    max_market_cap: float | None = None,
    min_pe: float | None = None,
    max_pe: float | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    limit: int = 50,
) -> dict[str, Any]:
    filters = _norm_filters(
        sector=sector,
        industry=industry,
        exchange=exchange,
        min_market_cap=min_market_cap,
        max_market_cap=max_market_cap,
        min_pe=min_pe,
        max_pe=max_pe,
        min_price=min_price,
        max_price=max_price,
        limit=limit,
    )
    key = _cache_key(filters)
    hit = cache.get(key)
    budget = FmpBudget(cache, settings)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL screener cache hit",
        )
        payload["fmp_budget_remaining"] = budget.remaining
        return payload

    cached_rows = _rows_from_fundamentals_cache(cache)
    fmp_rows: list[dict[str, Any]] = []
    provider = "cache"
    mode = "CACHE"
    detail = "EQS from cached fundamentals only"

    # Gate: FMP company-screener is often 402 on free tier — remember for TTL
    screener_gate = cache.get("screener:fmp_gate")
    gate_blocked = bool(screener_gate and (screener_gate["payload"] or {}).get("blocked"))

    # One FMP screener call when budget allows — never N×per-ticker profile pulls
    if settings.fmp_configured and budget.can_call() and not gate_blocked:
        result = await fmp.fetch_screener(
            settings,
            sector=filters["sector"],
            industry=filters["industry"],
            exchange=filters["exchange"],
            min_market_cap=filters["min_market_cap"],
            max_market_cap=filters["max_market_cap"],
            min_price=filters["min_price"],
            max_price=filters["max_price"],
            limit=filters["limit"],
        )
        if result and result.mode != "UNAVAILABLE" and result.data.get("rows"):
            budget.record(1)
            fmp_rows = list(result.data["rows"])
            provider = "fmp"
            mode = "LIVE"
            detail = result.detail or "FMP company-screener"
        elif result and result.mode == "UNAVAILABLE":
            detail = result.detail or "FMP screener unavailable"
            # Avoid hammering a premium/402 endpoint (still respect 250/day elsewhere)
            cache.set(
                "screener:fmp_gate",
                {"blocked": True, "detail": detail},
                settings.ttl_screener,
                provider="fmp",
            )
    elif gate_blocked:
        detail = (
            "FMP company-screener gated (free-tier unavailable); "
            "using cache/stub"
        )
    elif settings.fmp_configured and not budget.can_call():
        detail = (
            f"FMP budget exhausted ({budget.used}/{settings.fmp_daily_budget}); "
            "using cache/stub"
        )

    merged = _merge_rows(fmp_rows, cached_rows)
    # Apply PE / residual filters client-side (FMP screener may omit PE)
    filtered = [r for r in merged if _match_row(r, filters)]
    filtered.sort(
        key=lambda r: (r.get("market_cap") is None, -(r.get("market_cap") or 0)),
    )

    if not filtered or (provider != "fmp" and len(filtered) < 3):
        # Always have a usable desk universe when FMP screener is gated/402
        stub_result = stub.stub_screener()
        stub_rows = [r for r in stub_result.data["rows"] if _match_row(r, filters)]
        if not filtered:
            filtered = stub_rows
            provider = "stub"
            mode = "STUB"
            detail = (detail + " | " if detail else "") + (stub_result.detail or "stub")
        else:
            filtered = _merge_rows(filtered, stub_rows)
            filtered = [r for r in filtered if _match_row(r, filters)]
            filtered.sort(
                key=lambda r: (r.get("market_cap") is None, -(r.get("market_cap") or 0)),
            )
            if provider == "cache":
                detail = (detail or "") + " + stub universe"

    rows = filtered[: filters["limit"]]
    body = {
        "filters": filters,
        "rows": rows,
    }
    fetched_at = cache.set(key, body, settings.ttl_screener, provider=provider)
    return {
        **body,
        "meta": meta_dict(
            provider=provider,
            mode=mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=settings.ttl_screener,
            detail=detail,
        ),
        "fmp_budget_remaining": budget.remaining,
    }
