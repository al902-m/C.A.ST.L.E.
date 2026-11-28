from __future__ import annotations

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
COMPANY_FACTS = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"


async def _resolve_cik(settings: Settings, ticker: str) -> str | None:
    headers = {"User-Agent": settings.sec_user_agent, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(TICKERS_URL, headers=headers)
        if resp.status_code >= 400:
            return None
        mapping = resp.json()
        want = ticker.upper()
        for row in mapping.values():
            if str(row.get("ticker", "")).upper() == want:
                return str(row.get("cik_str")).zfill(10)
    return None


def _fact_latest(facts: dict, taxonomy: str, tag: str) -> float | None:
    try:
        units = facts["facts"][taxonomy][tag]["units"]
        # prefer USD
        series = units.get("USD") or next(iter(units.values()))
        if not series:
            return None
        # last filed value
        return float(series[-1]["val"])
    except Exception:
        return None


async def fetch_fundamentals(settings: Settings, ticker: str) -> ProviderResult | None:
    """SEC EDGAR company facts fallback for US issuers (no API key; User-Agent required)."""
    symbol = ticker.upper()
    headers = {"User-Agent": settings.sec_user_agent, "Accept": "application/json"}
    cik = await _resolve_cik(settings, symbol)
    if not cik:
        return ProviderResult(
            data={},
            provider="edgar",
            mode="UNAVAILABLE",
            detail=f"Could not resolve CIK for {symbol}",
        )
    async with httpx.AsyncClient(timeout=40.0) as client:
        resp = await client.get(COMPANY_FACTS.format(cik=cik), headers=headers)
        if resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="edgar",
                mode="UNAVAILABLE",
                detail=f"EDGAR companyfacts HTTP {resp.status_code}",
            )
        facts = resp.json()
        entity = facts.get("entityName")
        revenue = _fact_latest(facts, "us-gaap", "Revenues") or _fact_latest(
            facts, "us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"
        )
        eps = _fact_latest(facts, "us-gaap", "EarningsPerShareDiluted") or _fact_latest(
            facts, "us-gaap", "EarningsPerShareBasic"
        )
        return ProviderResult(
            data={
                "ticker": symbol,
                "name": entity,
                "sector": None,
                "industry": None,
                "description": f"SEC EDGAR company facts for CIK {cik}",
                "market_cap": None,
                "pe": None,
                "eps": eps,
                "revenue_ttm": revenue,
                "employees": None,
                "website": None,
                "exchange": None,
            },
            provider="edgar",
            mode="DELAYED",
            detail=f"SEC EDGAR companyfacts CIK {cik}",
        )
