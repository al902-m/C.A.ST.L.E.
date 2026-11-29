"""Multi-provider ticker ↔ company name lookup (global exchanges).

Free-tier providers only: Finnhub search, FMP search, Yahoo Finance search
(keyless JSON), OpenFIGI mapping (keyless), plus caller-side SEC universe.
"""

from __future__ import annotations

import re
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult
from app.providers.fmp import BASE as FMP_BASE
from app.providers.finnhub import BASE as FINNHUB_BASE

YAHOO_SEARCH = "https://query1.finance.yahoo.com/v1/finance/search"
OPENFIGI_MAPPING = "https://api.openfigi.com/v3/mapping"

# Yahoo / Finnhub venue suffixes → short exchange label + MIC when known
_SUFFIX_EXCHANGE: dict[str, tuple[str, str]] = {
    "TO": ("TSX", "XTSE"),
    "V": ("TSXV", "XTSX"),
    "NE": ("NEO", "NEOE"),
    "CN": ("CSE", "XCNQ"),
    "L": ("LSE", "XLON"),
    "DE": ("XETRA", "XETR"),
    "F": ("FRA", "XFRA"),
    "PA": ("EPA", "XPAR"),
    "AS": ("AMS", "XAMS"),
    "BR": ("EBR", "XBRU"),
    "MI": ("BIT", "XMIL"),
    "MC": ("BME", "XMAD"),
    "SW": ("SIX", "XSWX"),
    "HK": ("HKEX", "XHKG"),
    "T": ("TSE", "XTKS"),
    "AX": ("ASX", "XASX"),
    "NS": ("NSE", "XNSE"),
    "BO": ("BSE", "XBOM"),
    "SS": ("SSE", "XSHG"),
    "SZ": ("SZSE", "XSHE"),
    "KS": ("KRX", "XKRX"),
    "KQ": ("KOSDAQ", "XKOS"),
    "TW": ("TWSE", "XTAI"),
    "SA": ("B3", "BVMF"),
    "MX": ("BMV", "XMEX"),
    "JO": ("JSE", "XJSE"),
}

_UA = "C.A.S.T.L.E. PersonalResearchBot/0.12 (symbol-search; personal workstation)"

# Dual-class / share-class fragment: EMP.A, BRK.B, RCI.B
_CLASS_DOT = re.compile(r"^([A-Z0-9]{1,6})\.([A-Z])$", re.I)
_CLASS_DASH = re.compile(r"^([A-Z0-9]{1,6})-([A-Z])$", re.I)
_CLASS_SLASH = re.compile(r"^([A-Z0-9]{1,6})/([A-Z])$", re.I)
# EMP.A.TO / EMP-A.TO
_CLASS_DOT_VENUE = re.compile(r"^([A-Z0-9]{1,6})\.([A-Z])\.([A-Z]{1,4})$", re.I)
_CLASS_DASH_VENUE = re.compile(r"^([A-Z0-9]{1,6})-([A-Z])\.([A-Z]{1,4})$", re.I)
_VENUE_SUFFIX = re.compile(r"^([A-Z0-9./-]+)\.([A-Z]{1,4})$", re.I)


def query_variants(q: str) -> list[str]:
    """Expand dual-class / venue-suffix spellings (TradingView ↔ Yahoo ↔ FIGI)."""
    raw = (q or "").strip()
    if not raw:
        return []
    out: list[str] = []
    seen: set[str] = set()

    def add(s: str) -> None:
        s = s.strip()
        if not s:
            return
        key = s.upper()
        if key in seen:
            return
        seen.add(key)
        out.append(s)

    add(raw)
    u = raw.upper()

    m = _CLASS_DOT_VENUE.match(u)
    if m:
        base, cls, venue = m.group(1), m.group(2), m.group(3)
        add(f"{base}.{cls}")
        add(f"{base}-{cls}")
        add(f"{base}/{cls}")
        add(f"{base}-{cls}.{venue}")
        add(f"{base}.{cls}.{venue}")
        return out

    m = _CLASS_DASH_VENUE.match(u)
    if m:
        base, cls, venue = m.group(1), m.group(2), m.group(3)
        add(f"{base}.{cls}")
        add(f"{base}-{cls}")
        add(f"{base}/{cls}")
        add(f"{base}.{cls}.{venue}")
        add(f"{base}-{cls}.{venue}")
        return out

    m = _CLASS_DOT.match(u)
    if m:
        base, cls = m.group(1), m.group(2)
        add(f"{base}-{cls}")
        add(f"{base}/{cls}")
        # Canadian dual-class often lives on TSX/NEO
        add(f"{base}.{cls}.TO")
        add(f"{base}-{cls}.TO")
        add(f"{base}.{cls}.NE")
        add(f"{base}-{cls}.NE")
        return out

    m = _CLASS_DASH.match(u)
    if m:
        base, cls = m.group(1), m.group(2)
        add(f"{base}.{cls}")
        add(f"{base}/{cls}")
        add(f"{base}.{cls}.TO")
        add(f"{base}-{cls}.TO")
        return out

    m = _CLASS_SLASH.match(u)
    if m:
        base, cls = m.group(1), m.group(2)
        add(f"{base}.{cls}")
        add(f"{base}-{cls}")
        add(f"{base}.{cls}.TO")
        add(f"{base}-{cls}.TO")
        return out

    return out


def exchange_from_symbol(symbol: str, fallback: str | None = None) -> tuple[str | None, str | None]:
    """Return (exchange_label, mic) inferred from Yahoo/Finnhub-style suffix."""
    u = (symbol or "").upper().strip()
    m = _VENUE_SUFFIX.match(u)
    if m:
        suffix = m.group(2)
        if suffix in _SUFFIX_EXCHANGE:
            label, mic = _SUFFIX_EXCHANGE[suffix]
            return label, mic
    if fallback:
        return fallback.upper(), None
    return None, None


def _hit(
    ticker: str,
    name: str,
    *,
    exchange: str | None = None,
    mic: str | None = None,
) -> dict[str, str]:
    ex = (exchange or "").strip() or None
    if mic and ex and mic.upper() not in ex.upper():
        # Prefer short venue; MIC available for disambiguation in UI via exchange field
        display = f"{ex}"
    else:
        display = ex
    row: dict[str, str] = {
        "ticker": ticker.upper().strip(),
        "name": name.strip() or ticker.upper().strip(),
    }
    if display:
        row["exchange"] = display
    if mic:
        row["mic"] = mic.upper()
    return row


async def search_finnhub(settings: Settings, q: str, *, limit: int = 20) -> ProviderResult | None:
    if not settings.finnhub_configured:
        return None
    hits: list[dict[str, str]] = []
    errors: list[str] = []
    async with httpx.AsyncClient(timeout=20.0) as client:
        for variant in query_variants(q)[:4]:
            try:
                resp = await client.get(
                    f"{FINNHUB_BASE}/search",
                    params={"q": variant, "token": settings.finnhub_api_key},
                )
            except Exception as exc:
                errors.append(f"{variant}:{exc.__class__.__name__}")
                continue
            if resp.status_code >= 400:
                errors.append(f"{variant}:HTTP{resp.status_code}")
                continue
            try:
                body = resp.json()
            except Exception:
                errors.append(f"{variant}:bad_json")
                continue
            for row in body.get("result") or []:
                sym = str(row.get("symbol") or row.get("displaySymbol") or "").strip()
                name = str(row.get("description") or "").strip()
                typ = str(row.get("type") or "")
                if not sym or not name:
                    continue
                if typ and typ.lower() not in {
                    "common stock",
                    "adr",
                    "etp",
                    "etf",
                    "equity",
                    "",
                }:
                    # Keep REITs / preferred lightly — skip obvious options/warrants
                    if any(x in typ.lower() for x in ("option", "warrant", "bond", "unit")):
                        continue
                ex, mic = exchange_from_symbol(sym)
                hits.append(_hit(sym, name, exchange=ex, mic=mic))
                if len(hits) >= limit * 3:
                    break
            if len(hits) >= limit:
                break

    if not hits and errors:
        return ProviderResult(
            data={"results": []},
            provider="finnhub",
            mode="UNAVAILABLE",
            detail=f"Finnhub search errors: {'; '.join(errors[:3])}",
        )
    return ProviderResult(
        data={"results": hits},
        provider="finnhub",
        mode="LIVE",
        detail=f"Finnhub /search n={len(hits)}" + (f" · warn {errors[0]}" if errors else ""),
    )


async def search_fmp(settings: Settings, q: str, *, limit: int = 20) -> ProviderResult | None:
    if not settings.fmp_configured:
        return None
    raw_hits: list[dict[str, str]] = []
    errors: list[str] = []
    async with httpx.AsyncClient(timeout=20.0) as client:
        # Name search first — symbol search mis-maps EMP.A → EMP.AX
        paths: list[tuple[str, dict[str, Any]]] = [
            ("search-name", {"query": q, "apikey": settings.fmp_api_key, "limit": limit}),
            ("search-symbol", {"query": q, "apikey": settings.fmp_api_key, "limit": limit}),
        ]
        for variant in query_variants(q)[1:3]:
            paths.append(
                ("search-name", {"query": variant, "apikey": settings.fmp_api_key, "limit": limit})
            )
            paths.append(
                (
                    "search-symbol",
                    {"query": variant, "apikey": settings.fmp_api_key, "limit": limit},
                )
            )

        seen_paths: set[str] = set()
        for path, params in paths:
            key = f"{path}:{params.get('query')}"
            if key in seen_paths:
                continue
            seen_paths.add(key)
            try:
                resp = await client.get(f"{FMP_BASE}/{path}", params=params)
            except Exception as exc:
                errors.append(f"{path}:{exc.__class__.__name__}")
                continue
            if resp.status_code >= 400:
                errors.append(f"{path}:HTTP{resp.status_code}")
                continue
            if not resp.content:
                continue
            try:
                body = resp.json()
            except Exception:
                errors.append(f"{path}:bad_json")
                continue
            rows = body if isinstance(body, list) else body.get("data") or []
            for row in rows:
                if not isinstance(row, dict):
                    continue
                sym = str(row.get("symbol") or "").strip()
                name = str(row.get("name") or "").strip()
                if not sym or not name:
                    continue
                ex = (
                    str(row.get("exchangeShortName") or row.get("exchange") or "").strip()
                    or None
                )
                inferred, mic = exchange_from_symbol(sym)
                raw_hits.append(_hit(sym, name, exchange=ex or inferred, mic=mic))

    clean: list[dict[str, str]] = []
    seen: set[str] = set()
    for h in raw_hits:
        k = f"{h['ticker']}|{h.get('exchange') or ''}"
        if k in seen:
            continue
        seen.add(k)
        clean.append(h)

    if not clean and errors:
        return ProviderResult(
            data={"results": []},
            provider="fmp",
            mode="UNAVAILABLE",
            detail=f"FMP search errors: {'; '.join(errors[:3])}",
        )
    return ProviderResult(
        data={"results": clean},
        provider="fmp",
        mode="LIVE",
        detail=f"FMP search n={len(clean)}" + (f" · warn {errors[0]}" if errors else ""),
    )


async def search_yahoo(q: str, *, limit: int = 20) -> ProviderResult:
    """Keyless Yahoo Finance symbol search JSON (not HTML scrape)."""
    hits: list[dict[str, str]] = []
    errors: list[str] = []
    headers = {"User-Agent": _UA, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=20.0, headers=headers) as client:
        for variant in query_variants(q)[:5]:
            try:
                resp = await client.get(
                    YAHOO_SEARCH,
                    params={
                        "q": variant,
                        "quotesCount": limit,
                        "newsCount": 0,
                        "listsCount": 0,
                    },
                )
            except Exception as exc:
                errors.append(f"{variant}:{exc.__class__.__name__}")
                continue
            if resp.status_code >= 400:
                errors.append(f"{variant}:HTTP{resp.status_code}")
                continue
            try:
                body = resp.json()
            except Exception:
                errors.append(f"{variant}:bad_json")
                continue
            for row in body.get("quotes") or []:
                if not isinstance(row, dict):
                    continue
                qt = str(row.get("quoteType") or "")
                if qt and qt.upper() not in {
                    "EQUITY",
                    "ETF",
                    "MUTUALFUND",
                    "INDEX",
                    "",
                }:
                    continue
                sym = str(row.get("symbol") or "").strip()
                name = str(
                    row.get("longname") or row.get("shortname") or row.get("name") or ""
                ).strip()
                if not sym or not name:
                    continue
                ex = str(row.get("exchDisp") or row.get("exchange") or "").strip() or None
                inferred, mic = exchange_from_symbol(sym, fallback=ex)
                hits.append(_hit(sym, name, exchange=inferred or ex, mic=mic))
            if hits:
                break

    if not hits and errors:
        return ProviderResult(
            data={"results": []},
            provider="yahoo",
            mode="UNAVAILABLE",
            detail=f"Yahoo search errors: {'; '.join(errors[:3])}",
        )
    return ProviderResult(
        data={"results": hits},
        provider="yahoo",
        mode="LIVE",
        detail=f"Yahoo search n={len(hits)}" + (f" · warn {errors[0]}" if errors else ""),
    )


async def search_openfigi(settings: Settings, q: str, *, limit: int = 12) -> ProviderResult:
    """OpenFIGI mapping for ticker-shaped dual-class (EMP/A ↔ EMP.A)."""
    variants = query_variants(q)
    # Prefer slash form for FIGI Canadian dual-class
    jobs: list[dict[str, Any]] = []
    for v in variants:
        u = v.upper()
        m = _CLASS_DOT.match(u) or _CLASS_DASH.match(u) or _CLASS_SLASH.match(u)
        if m:
            jobs.append({"idType": "TICKER", "idValue": f"{m.group(1)}/{m.group(2)}", "exchCode": "CN"})
            jobs.append({"idType": "TICKER", "idValue": f"{m.group(1)}/{m.group(2)}"})
        elif re.fullmatch(r"[A-Z0-9./-]{1,12}", u):
            jobs.append({"idType": "TICKER", "idValue": u})
    # Dedupe jobs
    seen_j: set[str] = set()
    uniq_jobs: list[dict[str, Any]] = []
    for j in jobs:
        key = f"{j.get('idValue')}|{j.get('exchCode') or ''}"
        if key in seen_j:
            continue
        seen_j.add(key)
        uniq_jobs.append(j)
    if not uniq_jobs:
        return ProviderResult(
            data={"results": []},
            provider="openfigi",
            mode="UNAVAILABLE",
            detail="OpenFIGI skipped — query not ticker-shaped",
        )

    headers = {"Content-Type": "application/json", "User-Agent": _UA}
    if settings.openfigi_configured:
        headers["X-OPENFIGI-APIKEY"] = settings.openfigi_api_key

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(OPENFIGI_MAPPING, headers=headers, json=uniq_jobs[:10])
    except Exception as exc:
        return ProviderResult(
            data={"results": []},
            provider="openfigi",
            mode="UNAVAILABLE",
            detail=f"OpenFIGI {exc.__class__.__name__}",
        )
    if resp.status_code >= 400:
        return ProviderResult(
            data={"results": []},
            provider="openfigi",
            mode="UNAVAILABLE",
            detail=f"OpenFIGI HTTP {resp.status_code}",
        )
    try:
        body = resp.json()
    except Exception:
        return ProviderResult(
            data={"results": []},
            provider="openfigi",
            mode="UNAVAILABLE",
            detail="OpenFIGI bad JSON",
        )

    # Only primary listing venues — FIGI returns dozens of composite codes (CJ/TR/…)
    _FIGI_VENUE = {
        "CN": ("TSX", "XTSE"),
        "CT": ("TSX", "XTSE"),
        "CV": ("TSXV", "XTSX"),
        "US": ("US", None),
        "UN": ("NYSE", "XNYS"),
        "UA": ("NYSE ARCA", "ARCX"),
        "UW": ("NASDAQ", "XNAS"),
        "UQ": ("NASDAQ", "XNAS"),
        "LN": ("LSE", "XLON"),
        "GY": ("XETRA", "XETR"),
        "GR": ("XETRA", "XETR"),
        "GF": ("FRA", "XFRA"),
        "HK": ("HKEX", "XHKG"),
        "JT": ("TSE", "XTKS"),
        "T": ("TSE", "XTKS"),
        "SW": ("SIX", "XSWX"),
        "AU": ("ASX", "XASX"),
    }

    hits: list[dict[str, str]] = []
    for block in body if isinstance(body, list) else []:
        if not isinstance(block, dict):
            continue
        for row in block.get("data") or []:
            if not isinstance(row, dict):
                continue
            if str(row.get("securityType2") or row.get("securityType") or "") not in {
                "Common Stock",
                "Preferred Stock",
                "REIT",
                "ADR",
                "ETF",
            }:
                continue
            figi_ticker = str(row.get("ticker") or "").strip()
            name = str(row.get("name") or "").strip()
            exch = str(row.get("exchCode") or "").strip() or None
            if not figi_ticker or not name:
                continue
            if exch not in _FIGI_VENUE:
                continue
            display = figi_ticker.replace("/", ".")
            label, mic = _FIGI_VENUE[exch]
            hits.append(_hit(display, name, exchange=label, mic=mic))
            if len(hits) >= limit:
                break
        if len(hits) >= limit:
            break

    return ProviderResult(
        data={"results": hits},
        provider="openfigi",
        mode="LIVE",
        detail=f"OpenFIGI mapping n={len(hits)}",
    )
