from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.services.budget import FmpBudget


def build_provider_status(settings: Settings, cache: SQLiteTTLCache) -> dict[str, Any]:
    budget = FmpBudget(cache, settings)
    stream_mode = "LIVE" if settings.alpaca_configured else "STUB"
    providers = [
        {
            "name": "alpaca",
            "configured": settings.alpaca_configured,
            "role": "quotes / bars / WS primary",
            "status": "ready" if settings.alpaca_configured else "stub",
            "detail": None if settings.alpaca_configured else "Set ALPACA_API_KEY + ALPACA_API_SECRET",
            "remaining_budget": None,
        },
        {
            "name": "finnhub",
            "configured": settings.finnhub_configured,
            "role": "news + quote fallback (candles paid-only)",
            "status": "ready" if settings.finnhub_configured else "stub",
            "detail": (
                "Configured — /stock/candle is paid-tier; quotes/news free"
                if settings.finnhub_configured
                else "Set FINNHUB_API_KEY"
            ),
            "remaining_budget": None,
        },
        {
            "name": "fmp",
            "configured": settings.fmp_configured,
            "role": "fundamentals primary (250/day)",
            "status": (
                "budget"
                if settings.fmp_configured and not budget.can_call()
                else ("ready" if settings.fmp_configured else "stub")
            ),
            "detail": f"used={budget.used} remaining={budget.remaining} limit={settings.fmp_daily_budget}",
            "remaining_budget": budget.remaining if settings.fmp_configured else None,
        },
        {
            "name": "edgar",
            "configured": bool(settings.sec_user_agent),
            "role": "fundamentals fallback",
            "status": "ready",
            "detail": f"User-Agent: {settings.sec_user_agent}",
            "remaining_budget": None,
        },
        {
            "name": "fred",
            "configured": settings.fred_configured,
            "role": "macro series + yield curve",
            "status": "ready" if settings.fred_configured else "stub",
            "detail": None if settings.fred_configured else "Set FRED_API_KEY",
            "remaining_budget": None,
        },
        {
            "name": "boc",
            "configured": True,
            "role": "CAD rates / FX (keyless Valet)",
            "status": "ready",
            "detail": "Bank of Canada Valet — no key required",
            "remaining_budget": None,
        },
        {
            "name": "twelvedata",
            "configured": settings.twelvedata_configured,
            "role": "bars / intl fallback",
            "status": "ready" if settings.twelvedata_configured else "unavailable",
            "detail": None if settings.twelvedata_configured else "Optional TWELVEDATA_API_KEY",
            "remaining_budget": None,
        },
        {
            "name": "openfigi",
            "configured": settings.openfigi_configured,
            "role": "ticker → FIGI mapping",
            "status": "ready" if settings.openfigi_configured else "unavailable",
            "detail": None if settings.openfigi_configured else "Optional OPENFIGI_API_KEY",
            "remaining_budget": None,
        },
        {
            "name": "openbb",
            "configured": False,
            "role": "optional SDK orchestration",
            "status": "unavailable",
            "detail": "Thin adapters used in Phase 2; OpenBB optional (see requirements.txt)",
            "remaining_budget": None,
        },
    ]
    return {
        "providers": providers,
        "stream_mode": stream_mode,
        "cache_path": str(settings.cache_db_path),
    }
