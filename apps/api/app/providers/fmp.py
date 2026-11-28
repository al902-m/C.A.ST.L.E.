from __future__ import annotations

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

BASE = "https://financialmodelingprep.com/api/v3"


async def fetch_fundamentals(settings: Settings, ticker: str) -> ProviderResult | None:
    if not settings.fmp_configured:
        return None
    symbol = ticker.upper()
    async with httpx.AsyncClient(timeout=25.0) as client:
        profile_resp = await client.get(
            f"{BASE}/profile/{symbol}",
            params={"apikey": settings.fmp_api_key},
        )
        if profile_resp.status_code >= 400:
            return ProviderResult(
                data={},
                provider="fmp",
                mode="UNAVAILABLE",
                detail=f"FMP profile HTTP {profile_resp.status_code}",
            )
        profiles = profile_resp.json()
        profile = profiles[0] if isinstance(profiles, list) and profiles else {}
        if not profile:
            return ProviderResult(
                data={},
                provider="fmp",
                mode="UNAVAILABLE",
                detail="FMP returned empty profile",
            )
        return ProviderResult(
            data={
                "ticker": symbol,
                "name": profile.get("companyName") or profile.get("name"),
                "sector": profile.get("sector"),
                "industry": profile.get("industry"),
                "description": profile.get("description"),
                "market_cap": profile.get("marketCap") or profile.get("mktCap"),
                "pe": profile.get("pe"),
                "eps": profile.get("eps"),
                "revenue_ttm": profile.get("revenue") or profile.get("revenueTtm"),
                "employees": profile.get("fullTimeEmployees") or profile.get("employees"),
                "website": profile.get("website"),
                "exchange": profile.get("exchange") or profile.get("exchangeShortName"),
            },
            provider="fmp",
            mode="LIVE",
            detail="FMP company profile (counts against daily budget)",
        )
