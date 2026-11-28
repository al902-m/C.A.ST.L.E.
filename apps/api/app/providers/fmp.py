from __future__ import annotations

import asyncio
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

# FMP free tier moved off legacy /api/v3 — use /stable
BASE = "https://financialmodelingprep.com/stable"


def _num(v: Any) -> float | None:
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


async def _get_json(
    client: httpx.AsyncClient, path: str, params: dict[str, Any]
) -> tuple[int, Any]:
    resp = await client.get(f"{BASE}/{path}", params=params)
    if resp.status_code >= 400:
        return resp.status_code, None
    if not resp.content:
        return resp.status_code, None
    try:
        return resp.status_code, resp.json()
    except Exception:
        return resp.status_code, None


async def fetch_fundamentals(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.fmp_configured:
        return None
    symbol = ticker.upper()
    async with httpx.AsyncClient(timeout=30.0) as client:
        status, profiles = await _get_json(
            client, "profile", {"symbol": symbol, "apikey": settings.fmp_api_key}
        )
        if status >= 400 or not profiles:
            return ProviderResult(
                data={},
                provider="fmp",
                mode="UNAVAILABLE",
                detail=f"FMP profile HTTP {status}",
            )
        profile = profiles[0] if isinstance(profiles, list) and profiles else {}
        if not profile:
            return ProviderResult(
                data={},
                provider="fmp",
                mode="UNAVAILABLE",
                detail="FMP returned empty profile",
            )

        ratios: dict[str, float | None] = {
            "pe": None,
            "eps": None,
            "beta": _num(profile.get("beta")),
            "dividend_yield": _num(profile.get("lastDividend")),
            "price_to_book": None,
            "roe": None,
            "roa": None,
            "debt_to_equity": None,
            "current_ratio": None,
            "profit_margin": None,
        }

        # Space free-tier calls — FMP returns empty body when bursted
        await asyncio.sleep(0.35)
        _, rlist = await _get_json(
            client, "ratios-ttm", {"symbol": symbol, "apikey": settings.fmp_api_key}
        )
        if isinstance(rlist, list) and rlist:
            r = rlist[0]
            ratios.update(
                {
                    "pe": _num(
                        r.get("priceToEarningsRatioTTM")
                        or r.get("priceToEarningsDilutedRatioTTM")
                    ),
                    "price_to_book": _num(r.get("priceToBookRatioTTM")),
                    "current_ratio": _num(r.get("currentRatioTTM")),
                    "debt_to_equity": _num(
                        r.get("debtToEquityRatioTTM") or r.get("totalDebtToEquityRatioTTM")
                    ),
                    "profit_margin": _num(r.get("netProfitMarginTTM")),
                    "dividend_yield": ratios["dividend_yield"]
                    or _num(r.get("dividendYieldTTM") or r.get("dividendYielTTM")),
                }
            )

        await asyncio.sleep(0.35)
        # Free tier: avoid premium param combos (limit+period together can 402)
        status_inc, rows = await _get_json(
            client,
            "income-statement",
            {"symbol": symbol, "apikey": settings.fmp_api_key, "period": "annual"},
        )
        statements: list[dict[str, Any]] = []
        if isinstance(rows, list):
            for row in reversed(rows[-8:]):
                statements.append(
                    {
                        "period": row.get("fiscalYear") or row.get("date"),
                        "revenue": _num(row.get("revenue")),
                        "gross_profit": _num(row.get("grossProfit")),
                        "operating_income": _num(row.get("operatingIncome")),
                        "net_income": _num(row.get("netIncome")),
                        "eps": _num(row.get("eps") or row.get("epsdiluted")),
                    }
                )
            if statements and ratios["eps"] is None:
                ratios["eps"] = statements[-1].get("eps")
        elif status_inc >= 400:
            # degrade — ratios/profile still useful
            pass

        # Optional ROE/ROA — skip silently if rate-limited
        await asyncio.sleep(0.35)
        _, mlist = await _get_json(
            client, "key-metrics-ttm", {"symbol": symbol, "apikey": settings.fmp_api_key}
        )
        if isinstance(mlist, list) and mlist:
            m = mlist[0]
            ratios.update(
                {
                    "roe": _num(m.get("returnOnEquityTTM")),
                    "roa": _num(m.get("returnOnAssetsTTM")),
                    "current_ratio": ratios["current_ratio"] or _num(m.get("currentRatioTTM")),
                }
            )

        employees = profile.get("fullTimeEmployees")
        if isinstance(employees, str):
            try:
                employees = int(employees.replace(",", ""))
            except ValueError:
                employees = None

        return ProviderResult(
            data={
                "ticker": symbol,
                "name": profile.get("companyName") or profile.get("name"),
                "sector": profile.get("sector"),
                "industry": profile.get("industry"),
                "description": profile.get("description"),
                "market_cap": profile.get("marketCap") or profile.get("mktCap"),
                "pe": ratios.get("pe"),
                "eps": ratios.get("eps"),
                "revenue_ttm": statements[-1]["revenue"] if statements else None,
                "employees": employees,
                "website": profile.get("website"),
                "exchange": profile.get("exchange") or profile.get("exchangeFullName"),
                "ratios": ratios,
                "statements": statements,
                "filings": [],
                "cik": str(profile.get("cik") or "") or None,
            },
            provider="fmp",
            mode="LIVE",
            detail=(
                f"FMP stable profile+ratios+income"
                f"{'+metrics' if ratios.get('roe') is not None else ''}"
                f" (stmts={len(statements)})"
            ),
        )


async def fetch_screener(
    settings: Settings,
    *,
    sector: str | None = None,
    industry: str | None = None,
    exchange: str | None = None,
    min_market_cap: float | None = None,
    max_market_cap: float | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    limit: int = 50,
) -> ProviderResult | None:
    """Company screener — single FMP call (counts against 250/day)."""
    if not settings.fmp_configured:
        return None
    params: dict[str, Any] = {
        "apikey": settings.fmp_api_key,
        "limit": max(1, min(int(limit), 100)),
        "isActivelyTrading": "true",
        "isEtf": "false",
        "isFund": "false",
    }
    if sector:
        params["sector"] = sector
    if industry:
        params["industry"] = industry
    if exchange:
        params["exchange"] = exchange
    if min_market_cap is not None:
        params["marketCapMoreThan"] = int(min_market_cap)
    if max_market_cap is not None:
        params["marketCapLowerThan"] = int(max_market_cap)
    if min_price is not None:
        params["priceMoreThan"] = float(min_price)
    if max_price is not None:
        params["priceLowerThan"] = float(max_price)

    async with httpx.AsyncClient(timeout=30.0) as client:
        status, rows = await _get_json(client, "company-screener", params)
        if status >= 400 or not isinstance(rows, list):
            return ProviderResult(
                data={"rows": []},
                provider="fmp",
                mode="UNAVAILABLE",
                detail=f"FMP company-screener HTTP {status}",
            )
        out: list[dict[str, Any]] = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            sym = (row.get("symbol") or "").upper()
            if not sym:
                continue
            out.append(
                {
                    "ticker": sym,
                    "name": row.get("companyName") or row.get("name"),
                    "sector": row.get("sector"),
                    "industry": row.get("industry"),
                    "exchange": row.get("exchangeShortName") or row.get("exchange"),
                    "market_cap": _num(row.get("marketCap")),
                    "price": _num(row.get("price")),
                    "pe": _num(
                        row.get("pe")
                        or row.get("priceEarningsRatio")
                        or row.get("priceToEarningsRatio")
                    ),
                    "beta": _num(row.get("beta")),
                    "volume": _num(row.get("volume")),
                    "source": "fmp",
                }
            )
        return ProviderResult(
            data={"rows": out},
            provider="fmp",
            mode="LIVE",
            detail=f"FMP company-screener n={len(out)}",
        )


async def fetch_peers(settings: Settings, ticker: str) -> ProviderResult | None:
    """Peer symbols for COMP — single FMP call."""
    if not settings.fmp_configured:
        return None
    symbol = ticker.upper()
    async with httpx.AsyncClient(timeout=20.0) as client:
        status, payload = await _get_json(
            client, "stock-peers", {"symbol": symbol, "apikey": settings.fmp_api_key}
        )
        peers: list[str] = []
        if status < 400 and payload is not None:
            if isinstance(payload, list):
                for item in payload:
                    if isinstance(item, str):
                        peers.append(item.upper())
                    elif isinstance(item, dict):
                        # stable shape: {symbol, peersList: [...]} or peers field
                        if item.get("symbol") and str(item.get("symbol")).upper() == symbol:
                            raw = item.get("peersList") or item.get("peers") or []
                            if isinstance(raw, list):
                                peers.extend(str(p).upper() for p in raw if p)
                        elif item.get("symbol"):
                            peers.append(str(item["symbol"]).upper())
            elif isinstance(payload, dict):
                raw = payload.get("peersList") or payload.get("peers") or []
                if isinstance(raw, list):
                    peers.extend(str(p).upper() for p in raw if p)

        peers = [p for p in dict.fromkeys(peers) if p and p != symbol]
        if not peers:
            return ProviderResult(
                data={"peers": []},
                provider="fmp",
                mode="UNAVAILABLE",
                detail=f"FMP stock-peers empty/HTTP {status}",
            )
        return ProviderResult(
            data={"peers": peers},
            provider="fmp",
            mode="LIVE",
            detail=f"FMP stock-peers n={len(peers)}",
        )
