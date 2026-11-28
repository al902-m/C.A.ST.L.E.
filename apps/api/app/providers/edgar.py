from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
COMPANY_FACTS = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
SUBMISSIONS = "https://data.sec.gov/submissions/CIK{cik}.json"
FILING_DOC = "https://www.sec.gov/Archives/edgar/data/{cik_int}/{acc_nodash}/{primary}"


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
        series = units.get("USD") or next(iter(units.values()))
        if not series:
            return None
        return float(series[-1]["val"])
    except Exception:
        return None


def _fact_series(facts: dict, taxonomy: str, tag: str, n: int = 8) -> list[dict[str, Any]]:
    try:
        units = facts["facts"][taxonomy][tag]["units"]
        series = units.get("USD") or next(iter(units.values()))
        rows = []
        for row in series[-n:]:
            rows.append(
                {
                    "period": row.get("fy") or row.get("end") or row.get("filed"),
                    "value": float(row["val"]) if row.get("val") is not None else None,
                }
            )
        return rows
    except Exception:
        return []


async def fetch_fundamentals(settings: Settings, ticker: str) -> ProviderResult | None:
    """SEC EDGAR company facts + recent filings fallback for US issuers."""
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
    cik_int = str(int(cik))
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
        net_income = _fact_latest(facts, "us-gaap", "NetIncomeLoss")
        assets = _fact_latest(facts, "us-gaap", "Assets")
        equity = _fact_latest(facts, "us-gaap", "StockholdersEquity")

        rev_series = _fact_series(
            facts, "us-gaap", "Revenues"
        ) or _fact_series(
            facts, "us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"
        )
        ni_series = _fact_series(facts, "us-gaap", "NetIncomeLoss")
        statements: list[dict[str, Any]] = []
        for i, row in enumerate(rev_series):
            ni = ni_series[i]["value"] if i < len(ni_series) else None
            statements.append(
                {
                    "period": str(row.get("period")),
                    "revenue": row.get("value"),
                    "gross_profit": None,
                    "operating_income": None,
                    "net_income": ni,
                    "eps": None,
                }
            )

        filings: list[dict[str, Any]] = []
        try:
            sub_resp = await client.get(SUBMISSIONS.format(cik=cik), headers=headers)
            if sub_resp.status_code < 400:
                sub = sub_resp.json()
                recent = sub.get("filings", {}).get("recent", {})
                forms = recent.get("form") or []
                dates = recent.get("filingDate") or []
                accessions = recent.get("accessionNumber") or []
                primaries = recent.get("primaryDocument") or []
                for i, form in enumerate(forms[:12]):
                    if not str(form).startswith(("10-", "8-K", "20-F", "6-K")):
                        continue
                    acc = (accessions[i] if i < len(accessions) else "") or ""
                    primary = (primaries[i] if i < len(primaries) else "") or ""
                    acc_nodash = acc.replace("-", "")
                    url = None
                    if acc_nodash and primary:
                        url = FILING_DOC.format(
                            cik_int=cik_int, acc_nodash=acc_nodash, primary=primary
                        )
                    filings.append(
                        {
                            "form": form,
                            "filed_at": dates[i] if i < len(dates) else None,
                            "url": url,
                            "title": form,
                        }
                    )
                    if len(filings) >= 8:
                        break
        except Exception:
            pass

        roe = None
        if net_income is not None and equity:
            try:
                roe = net_income / equity
            except Exception:
                pass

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
                "cik": cik,
                "ratios": {
                    "pe": None,
                    "eps": eps,
                    "beta": None,
                    "dividend_yield": None,
                    "price_to_book": None,
                    "roe": roe,
                    "roa": (net_income / assets) if net_income and assets else None,
                    "debt_to_equity": None,
                    "current_ratio": None,
                    "profit_margin": (net_income / revenue) if net_income and revenue else None,
                },
                "statements": statements,
                "filings": filings,
            },
            provider="edgar",
            mode="DELAYED",
            detail=f"SEC EDGAR companyfacts + submissions CIK {cik}",
        )
