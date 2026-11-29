"""Global ticker ↔ company name search (CMD palette).

Providers (free tier only): Finnhub search → FMP search → Yahoo (keyless) →
OpenFIGI mapping → SEC company_tickers. Aggressive SQLite TTL. Surfaces
provider failures in meta (never silent empty on hard error).
"""

from __future__ import annotations

import re
from typing import Any

import httpx

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import symbol_lookup as lookup
from app.providers.base import join_providers, meta_dict

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
TTL_UNIVERSE = 86400  # 24h — SEC mapping is stable
TTL_SEARCH = 21600  # 6h — stay inside free-tier budgets

# Instant seed for dual-class / non-US names that SEC misses (also in web catalog).
_SEED: list[dict[str, str]] = [
    {"ticker": "EMP.A", "name": "Empire Company Limited", "exchange": "TSX"},
    {"ticker": "EMP.A.TO", "name": "Empire Company Limited", "exchange": "TSX"},
    {"ticker": "RCI.B", "name": "Rogers Communications Inc. Class B", "exchange": "TSX"},
    {"ticker": "RCI.B.TO", "name": "Rogers Communications Inc. Class B", "exchange": "TSX"},
    {"ticker": "CTC.A", "name": "Canadian Tire Corporation Class A", "exchange": "TSX"},
    {"ticker": "CCL.B", "name": "CCL Industries Inc. Class B", "exchange": "TSX"},
    {"ticker": "BAM.A", "name": "Brookfield Corporation Class A (legacy)", "exchange": "TSX"},
    {"ticker": "SHOP.TO", "name": "Shopify Inc.", "exchange": "TSX"},
    {"ticker": "SHOP", "name": "Shopify Inc.", "exchange": "NASDAQ"},
    {"ticker": "SAP.DE", "name": "SAP SE", "exchange": "XETRA"},
    {"ticker": "SAP", "name": "SAP SE", "exchange": "NYSE"},
    {"ticker": "NESN.SW", "name": "Nestlé S.A.", "exchange": "SIX"},
    {"ticker": "NSRGY", "name": "Nestlé S.A.", "exchange": "OTC"},
    {"ticker": "0700.HK", "name": "Tencent Holdings Limited", "exchange": "HKEX"},
    {"ticker": "TCEHY", "name": "Tencent Holdings Limited", "exchange": "OTC"},
    {"ticker": "7203.T", "name": "Toyota Motor Corporation", "exchange": "TSE"},
    {"ticker": "TM", "name": "Toyota Motor Corporation", "exchange": "NYSE"},
    {"ticker": "BABA", "name": "Alibaba Group Holding", "exchange": "NYSE"},
    {"ticker": "9988.HK", "name": "Alibaba Group Holding", "exchange": "HKEX"},
    {"ticker": "BP.L", "name": "BP p.l.c.", "exchange": "LSE"},
    {"ticker": "SHEL.L", "name": "Shell plc", "exchange": "LSE"},
    {"ticker": "RY.TO", "name": "Royal Bank of Canada", "exchange": "TSX"},
    {"ticker": "TD.TO", "name": "Toronto-Dominion Bank", "exchange": "TSX"},
    {"ticker": "CNR.TO", "name": "Canadian National Railway", "exchange": "TSX"},
    {"ticker": "ENB.TO", "name": "Enbridge Inc.", "exchange": "TSX"},
]


def _norm_class(sym: str) -> str:
    """EMP-A.TO / EMP/A → EMP.A.TO / EMP.A for dual-class compare."""
    return sym.upper().replace("-", ".").replace("/", ".")


def _fold(s: str) -> str:
    """Casefold + strip common Latin accents (Nestlé → NESTLE)."""
    table = str.maketrans(
        {
            ord("Á"): "A",
            ord("À"): "A",
            ord("Â"): "A",
            ord("Ä"): "A",
            ord("Ã"): "A",
            ord("Å"): "A",
            ord("É"): "E",
            ord("È"): "E",
            ord("Ê"): "E",
            ord("Ë"): "E",
            ord("Í"): "I",
            ord("Ì"): "I",
            ord("Î"): "I",
            ord("Ï"): "I",
            ord("Ó"): "O",
            ord("Ò"): "O",
            ord("Ô"): "O",
            ord("Ö"): "O",
            ord("Õ"): "O",
            ord("Ú"): "U",
            ord("Ù"): "U",
            ord("Û"): "U",
            ord("Ü"): "U",
            ord("Ç"): "C",
            ord("Ñ"): "N",
            ord("Ý"): "Y",
        }
    )
    return s.upper().translate(table)


def _looks_like_ticker(q: str) -> bool:
    u = q.upper().strip()
    if any(ch in u for ch in ".-/"):
        return True
    if re.fullmatch(r"[A-Z]{1,5}", u):
        return True
    if re.fullmatch(r"[0-9]{1,6}", u):
        return True
    return False


def _prefix_ok(sym: str, q: str) -> bool:
    """True if sym starts with q as a ticker token (EMP.A ≠ EMP.AX)."""
    if not sym.startswith(q):
        return False
    if len(sym) == len(q):
        return True
    # Boundary: next char is venue/class separator, not more ticker letters
    return sym[len(q)] in ".-/"


def _score(ticker: str, name: str, q: str, *, exchange: str | None = None) -> int:
    t = _fold(ticker)
    n = _fold(name)
    qf = _fold(q)
    variants = {_norm_class(v) for v in lookup.query_variants(q)}
    tn = _norm_class(t)
    name_query = not _looks_like_ticker(qf)
    score = 0
    if t == qf or tn in variants or t in {_fold(v) for v in lookup.query_variants(q)}:
        score = 1000
    else:
        for vn in variants:
            # Result is exact or a venue-qualified form of the query (EMP.A → EMP.A.TO)
            if tn == vn or tn.startswith(vn + "."):
                score = max(score, 970)
        if score == 0 and _prefix_ok(t, qf):
            # Name queries: don't let EMPIRE.BK outrank Empire Company Limited
            score = (420 if name_query else 800) - min(len(t), 50)
        if n.startswith(qf):
            score = max(score, 780 if name_query else 750)
        for w in n.replace(",", " ").replace(".", " ").replace("-", " ").split():
            if w == qf:
                score = max(score, 760 if name_query else 720)
            elif w.startswith(qf):
                score = max(score, 700 if name_query else 650)
        if score == 0 and qf in t and _prefix_ok(t, qf):
            score = 300
        if qf in n:
            score = max(score, 620 if name_query else 550)
        if score == 0 and len(qf) >= 3 and any(qf in w for w in n.split()):
            score = 180

    if score <= 0:
        return 0

    # Prefer recognizable venues over obscure FIGI composites / empty labels
    ex = _fold(exchange or "")
    major = (
        "TSX",
        "TSXV",
        "NEO",
        "NYSE",
        "NASDAQ",
        "XETRA",
        "LSE",
        "HKEX",
        "TSE",
        "SIX",
        "ASX",
        "US",
        "OTC",
        "FRA",
        "NSE",
        "BSE",
        "XTSE",
        "XNAS",
        "XNYS",
    )
    if any(m in ex for m in major):
        score += 40
    elif ex and len(ex) <= 3 and ex.isalpha():
        # Short opaque FIGI codes (CJ/TR/…) — demote
        score -= 80
    return score


def _seed_hits(query: str, limit: int) -> list[dict[str, str]]:
    ranked: list[tuple[int, dict[str, str]]] = []
    for row in _SEED:
        s = _score(row["ticker"], row["name"], query, exchange=row.get("exchange"))
        if s > 0:
            ranked.append((s, row))
    ranked.sort(key=lambda x: (-x[0], x[1]["ticker"]))
    return [r for _, r in ranked[:limit]]


async def _load_sec_universe(settings: Settings, cache: SQLiteTTLCache) -> list[dict[str, str]]:
    hit = cache.get("symbols:sec:universe")
    if hit and isinstance(hit.get("payload"), dict):
        rows = hit["payload"].get("rows")
        if isinstance(rows, list) and rows:
            return rows

    headers = {"User-Agent": settings.sec_user_agent, "Accept": "application/json"}
    rows: list[dict[str, str]] = []
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(TICKERS_URL, headers=headers)
            if resp.status_code < 400:
                mapping = resp.json()
                if isinstance(mapping, dict):
                    for row in mapping.values():
                        ticker = str(row.get("ticker") or "").upper().strip()
                        name = str(row.get("title") or "").strip()
                        if ticker and name:
                            rows.append({"ticker": ticker, "name": name, "exchange": "US"})
    except Exception:
        rows = []

    cache.set(
        "symbols:sec:universe",
        {"rows": rows},
        TTL_UNIVERSE,
        provider="edgar",
    )
    return rows


def _merge_hits(
    buckets: list[list[dict[str, str]]],
    query: str,
    limit: int,
) -> list[dict[str, str]]:
    scored: list[tuple[int, dict[str, str]]] = []
    for bucket in buckets:
        for row in bucket:
            ticker = str(row.get("ticker") or "").upper().strip()
            name = str(row.get("name") or "").strip()
            if not ticker or not name:
                continue
            s = _score(ticker, name, query, exchange=row.get("exchange"))
            if s <= 0:
                continue
            scored.append(
                (
                    s,
                    {
                        "ticker": ticker,
                        "name": name,
                        "exchange": row.get("exchange"),
                        **({"mic": row["mic"]} if row.get("mic") else {}),
                    },
                )
            )
    scored.sort(key=lambda x: (-x[0], x[1]["ticker"]))
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for _, row in scored:
        # Distinguish homonyms by ticker + exchange
        key = f"{row['ticker']}|{(row.get('exchange') or '').upper()}"
        if key in seen:
            continue
        seen.add(key)
        clean = {"ticker": row["ticker"], "name": row["name"]}
        if row.get("exchange"):
            clean["exchange"] = str(row["exchange"])
        if row.get("mic"):
            # Fold MIC into exchange label when useful (TSX · XTSE)
            ex = clean.get("exchange") or ""
            mic = str(row["mic"])
            if mic and mic not in ex:
                clean["exchange"] = f"{ex} · {mic}".strip(" ·") if ex else mic
        out.append(clean)
        if len(out) >= limit:
            break
    return out


async def search_symbols(
    settings: Settings,
    cache: SQLiteTTLCache,
    q: str,
    *,
    limit: int = 12,
) -> dict[str, Any]:
    query = (q or "").strip().upper()
    if len(query) < 1:
        return {
            "query": q or "",
            "results": [],
            "meta": meta_dict(
                provider="none",
                mode="LIVE",
                cached=False,
                fetched_at=None,
                ttl_seconds=TTL_SEARCH,
                detail="Empty query",
            ),
        }

    cache_key = f"symbols:search:v2:{query}:{limit}"
    hit = cache.get(cache_key)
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

    provider_tags: list[str] = []
    details: list[str] = []
    errors: list[str] = []
    buckets: list[list[dict[str, str]]] = []

    seed = _seed_hits(query, limit)
    if seed:
        buckets.append(seed)
        provider_tags.append("seed")

    # Finnhub — best global symbol lookup on free keys (EMP.A → EMP.A.TO)
    fh = await lookup.search_finnhub(settings, query, limit=limit)
    if fh is not None:
        provider_tags.append("finnhub")
        if fh.mode == "UNAVAILABLE":
            errors.append(fh.detail or "finnhub unavailable")
        else:
            buckets.append(list(fh.data.get("results") or []))
            if fh.detail:
                details.append(fh.detail)

    # FMP — name search recovers EMP-A.TO when symbol search misfires
    fmp = await lookup.search_fmp(settings, query, limit=limit)
    if fmp is not None:
        provider_tags.append("fmp")
        if fmp.mode == "UNAVAILABLE":
            errors.append(fmp.detail or "fmp unavailable")
        else:
            buckets.append(list(fmp.data.get("results") or []))
            if fmp.detail:
                details.append(fmp.detail)

    # Yahoo keyless — global name/ticker when keys missing or thin
    yh = await lookup.search_yahoo(query, limit=limit)
    provider_tags.append("yahoo")
    if yh.mode == "UNAVAILABLE":
        errors.append(yh.detail or "yahoo unavailable")
    else:
        buckets.append(list(yh.data.get("results") or []))
        if yh.detail:
            details.append(yh.detail)

    # OpenFIGI — EMP/A mapping for dual-class
    if any(ch in query for ch in ".-/") or len(query) <= 6:
        figi = await lookup.search_openfigi(settings, query, limit=limit)
        provider_tags.append("openfigi")
        if figi.mode == "UNAVAILABLE":
            if "skipped" not in (figi.detail or "").lower():
                errors.append(figi.detail or "openfigi unavailable")
        else:
            buckets.append(list(figi.data.get("results") or []))
            if figi.detail:
                details.append(figi.detail)

    # SEC US universe (always available keyless)
    sec_rows = await _load_sec_universe(settings, cache)
    if sec_rows:
        provider_tags.append("edgar")
        sec_hits: list[dict[str, str]] = []
        for row in sec_rows:
            s = _score(row["ticker"], row["name"], query, exchange=row.get("exchange"))
            if s > 0:
                sec_hits.append(row)
        # Pre-trim before merge
        sec_hits.sort(
            key=lambda r: -_score(r["ticker"], r["name"], query, exchange=r.get("exchange"))
        )
        buckets.append(sec_hits[: max(limit * 3, 40)])
    else:
        errors.append("SEC company_tickers empty/unavailable")

    results = _merge_hits(buckets, query, limit)

    provider = join_providers(*provider_tags) or "stub"
    if results:
        mode = "LIVE"
        detail = f"{len(results)} hits · " + "; ".join(details[:3])
        if errors:
            detail += " · degraded: " + "; ".join(errors[:2])
    elif errors:
        mode = "UNAVAILABLE"
        detail = "No hits · providers errored: " + "; ".join(errors[:3])
    else:
        mode = "LIVE"
        detail = "No hits · unknown symbol (providers OK)"

    body: dict[str, Any] = {"query": query, "results": results}
    fetched_at = cache.set(cache_key, body, TTL_SEARCH, provider=provider)
    out = dict(body)
    out["meta"] = meta_dict(
        provider=provider,
        mode=mode,  # type: ignore[arg-type]
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=TTL_SEARCH,
        detail=detail,
    )
    return out
