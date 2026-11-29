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
            "role": "quotes / bars / WS / OB trade tape (IEX)",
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
            "role": "fundamentals + EQS/COMP peers (250/day)",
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
        # Phase 5 — expansion (plan §11); never include secret values
        {
            "name": "usgs",
            "configured": True,
            "role": "HAZ earthquakes (keyless)",
            "status": "ready",
            "detail": "USGS GeoJSON feed — no key",
            "remaining_budget": None,
        },
        {
            "name": "eonet",
            "configured": True,
            "role": "HAZ natural events (keyless)",
            "status": "ready",
            "detail": "NASA EONET v3 — no key",
            "remaining_budget": None,
        },
        {
            "name": "gdacs",
            "configured": True,
            "role": "HAZ disaster alerts (keyless)",
            "status": "ready",
            "detail": "GDACS event list — no key",
            "remaining_budget": None,
        },
        {
            "name": "firms",
            "configured": settings.nasa_firms_configured,
            "role": "HAZ active fire / thermal (NASA FIRMS)",
            "status": "ready" if settings.nasa_firms_configured else "unavailable",
            "detail": (
                "NASA_FIRMS_MAP_KEY=SET"
                if settings.nasa_firms_configured
                else "NASA_FIRMS_MAP_KEY=MISSING — free MAP_KEY at firms.modaps.eosdis.nasa.gov"
            ),
            "remaining_budget": None,
        },
        {
            "name": "gdelt",
            "configured": True,
            "role": "GEO narrative velocity (keyless DOC 2.0)",
            "status": "ready",
            "detail": "GDELT DOC ArtList — no key; high-recall media firehose",
            "remaining_budget": None,
        },
        {
            "name": "acled",
            "configured": settings.acled_configured,
            "role": "GEO/CONFLICT structured events (myACLED)",
            "status": "ready" if settings.acled_configured else "unavailable",
            "detail": (
                "ACLED_EMAIL+PASSWORD=SET"
                if settings.acled_configured
                else "ACLED_EMAIL/ACLED_PASSWORD=MISSING — register at acleddata.com"
            ),
            "remaining_budget": None,
        },
        {
            "name": "ucdp",
            "configured": settings.ucdp_configured,
            "role": "GEO/CONFLICT research-grade GED",
            "status": "ready" if settings.ucdp_configured else "unavailable",
            "detail": (
                "UCDP_ACCESS_TOKEN=SET"
                if settings.ucdp_configured
                else "UCDP_ACCESS_TOKEN=MISSING — request via ucdp.uu.se/apidocs"
            ),
            "remaining_budget": None,
        },
        {
            "name": "cf_radar",
            "configured": settings.cloudflare_radar_configured,
            "role": "NET / OUTAGE / RADAR (+ GEO/RISK) connectivity stress",
            "status": "ready" if settings.cloudflare_radar_configured else "unavailable",
            "detail": (
                "CLOUDFLARE_API_TOKEN=SET (Radar Read; accepts Cloud Agent secret `cloudflare`)"
                if settings.cloudflare_radar_configured
                else (
                    "CLOUDFLARE_API_TOKEN / cloudflare=MISSING — "
                    "Radar Read token at dash.cloudflare.com or Cloud Agent Secrets name `cloudflare`"
                )
            ),
            "remaining_budget": None,
        },
        {
            "name": "open_meteo",
            "configured": True,
            "role": "WX forecast primary (keyless)",
            "status": "ready",
            "detail": "Open-Meteo — no key",
            "remaining_budget": None,
        },
        {
            "name": "nws",
            "configured": True,
            "role": "WX alerts optional (keyless)",
            "status": "ready",
            "detail": "NWS api.weather.gov — User-Agent only",
            "remaining_budget": None,
        },
        {
            "name": "eccc",
            "configured": True,
            "role": "WX Canada alerts optional (keyless)",
            "status": "ready",
            "detail": "ECCC citypage RSS — no key",
            "remaining_budget": None,
        },
        {
            "name": "aisstream",
            "configured": settings.aisstream_configured,
            "role": "AIS primary WS (optional key)",
            "status": "ready" if settings.aisstream_configured else "unavailable",
            "detail": (
                "AISSTREAM_API_KEY=SET"
                if settings.aisstream_configured
                else "AISSTREAM_API_KEY=MISSING — using Open Waters fallback"
            ),
            "remaining_budget": None,
        },
        {
            "name": "open_waters",
            "configured": True,
            "role": "AIS fallback snapshot (keyless)",
            "status": "ready",
            "detail": "ais.openwaters.io vessels — no key required",
            "remaining_budget": None,
        },
        {
            "name": "opensky",
            "configured": True,
            "role": "AIR ADS-B primary (keyless)",
            "status": "ready",
            "detail": "OpenSky Network states — rate-limited anonymous",
            "remaining_budget": None,
        },
        {
            "name": "airplanes_live",
            "configured": True,
            "role": "AIR ADS-B fallback + cargo filters",
            "status": "ready",
            "detail": "airplanes.live / adsb.lol v2 point (keyless)",
            "remaining_budget": None,
        },
        {
            "name": "coingecko",
            "configured": True,
            "role": "CRYPTO spot primary (optional; keyless)",
            "status": "ready",
            "detail": "CoinGecko public API — not Hyperliquid / proprietary feeds",
            "remaining_budget": None,
        },
        {
            "name": "okx",
            "configured": True,
            "role": "CRYPTO spot fallback (keyless public tickers)",
            "status": "ready",
            "detail": "OKX /api/v5/market/tickers SPOT — not perps / not proprietary terminal feeds",
            "remaining_budget": None,
        },
        # Phase 8 + WorldMonitor free geo stack
        {
            "name": "risk_overlay",
            "configured": True,
            "role": "RISK/OVERLAP multi-category map",
            "status": "ready",
            "detail": (
                "HAZ+WX+AIS+Finnhub+GDELT (+ACLED/UCDP/Radar when keys SET) — open-source/delayed"
            ),
            "remaining_budget": None,
        },
        {
            "name": "worldmonitor",
            "configured": False,
            "role": "Aggregated country-risk MCP/REST (intentionally unused)",
            "status": "unavailable",
            "detail": "Use source adapters directly; WorldMonitor is connective layer — not wired",
            "remaining_budget": None,
        },
        # Phase 11 — social / awareness / threat (free & open only; no X / no paid social)
        {
            "name": "public_rss",
            "configured": True,
            "role": "SOC public RSS keyword proxy (keyless)",
            "status": "ready",
            "detail": "Google News RSS search + BBC Business fallback — short timeout",
            "remaining_budget": None,
        },
        {
            "name": "soc_finnhub",
            "configured": settings.finnhub_configured,
            "role": "SOC Finnhub news vector (existing MVP key)",
            "status": "ready" if settings.finnhub_configured else "unavailable",
            "detail": (
                "Reuses FINNHUB_API_KEY — not a new social API"
                if settings.finnhub_configured
                else "FINNHUB_API_KEY missing — RSS-only SOC"
            ),
            "remaining_budget": None,
        },
        {
            "name": "x_social",
            "configured": False,
            "role": "X / paid social (intentionally unused)",
            "status": "unavailable",
            "detail": "Phase 11 free/keyless only — no X_BEARER_TOKEN",
            "remaining_budget": None,
        },
        {
            "name": "reddit",
            "configured": False,
            "role": "Reddit (intentionally unused)",
            "status": "unavailable",
            "detail": "Reddit ToS requires OAuth — not configured",
            "remaining_budget": None,
        },
        {
            "name": "aware_heat",
            "configured": True,
            "role": "AWARE heat index",
            "status": "ready",
            "detail": "Ensemble of news/RSS + RISK + HAZ + AIS (cache-first)",
            "remaining_budget": None,
        },
        {
            "name": "threat_asm",
            "configured": True,
            "role": "THREAT / ASM pressure & disruption heuristics",
            "status": "ready",
            "detail": "Context-aware research desk ensemble — not a forecast",
            "remaining_budget": None,
        },
        {
            "name": "stooq",
            "configured": True,
            "role": "EXCH / IDX / FX / OB venue proxies (keyless)",
            "status": "ready",
            "detail": "Stooq CSV batch — indices, forex majors, linked exchange board, OB volume proxies",
            "remaining_budget": None,
        },
        {
            "name": "frankfurter",
            "configured": True,
            "role": "FX ECB reference rates (keyless)",
            "status": "ready",
            "detail": "Frankfurter / ECB daily reference — no API key",
            "remaining_budget": None,
        },
        {
            "name": "okx_book",
            "configured": True,
            "role": "OB crypto L2 + tape (keyless public)",
            "status": "ready",
            "detail": "OKX public books/trades — BTC/ETH/SOL etc.; equity L2 still free-tier limited",
            "remaining_budget": None,
        },
    ]
    return {
        "providers": providers,
        "stream_mode": stream_mode,
        "cache_path": str(settings.cache_db_path),
    }
