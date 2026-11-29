"""Stooq CSV quotes — keyless delayed indices / forex / equities."""

from __future__ import annotations

import re
from typing import Any

import httpx

from app.providers.base import ProviderResult, utcnow_iso

# Fixed origin + path — symbols only as query params (CodeQL py/partial-ssrf).
_STOOQ_ORIGIN = "https://stooq.com"
_STOOQ_PATH = "/q/l/"
# Stooq: lowercase tickers / ^indices / . venue suffixes
_SYMBOL_RE = re.compile(r"^[a-z0-9^._/=-]{1,24}$")


def _clean_symbols(symbols: list[str]) -> list[str]:
    out: list[str] = []
    for raw in symbols:
        s = (raw or "").strip().lower()
        if not s or not _SYMBOL_RE.fullmatch(s):
            continue
        out.append(s)
    return out


async def fetch_quotes(symbols: list[str]) -> ProviderResult:
    if not symbols:
        return ProviderResult(
            data={"quotes": []},
            provider="stooq",
            mode="UNAVAILABLE",
            detail="No symbols",
        )
    clean = _clean_symbols(symbols)
    if not clean:
        return ProviderResult(
            data={"quotes": []},
            provider="stooq",
            mode="UNAVAILABLE",
            detail="No valid Stooq symbols",
        )
    # Batch quote CSV. Pass symbols as a query *param* (not URL.format) so the
    # host/path stay fixed — clears CodeQL py/partial-ssrf. Spaces become '+' in
    # the encoded query, which is Stooq's multi-symbol separator.
    try:
        async with httpx.AsyncClient(
            base_url=_STOOQ_ORIGIN,
            timeout=12.0,
            follow_redirects=True,
            headers={"User-Agent": "C.A.S.T.L.E. Personal"},
        ) as client:
            resp = await client.get(
                _STOOQ_PATH,
                params={
                    "s": " ".join(clean),
                    "f": "sd2t2ohlcv",
                    "e": "csv",
                },
            )
            if resp.status_code >= 400:
                return ProviderResult(
                    data={"quotes": []},
                    provider="stooq",
                    mode="UNAVAILABLE",
                    detail=f"Stooq HTTP {resp.status_code}",
                )
            text = resp.text.strip()
            lines = [ln for ln in text.splitlines() if ln.strip()]
            if not lines:
                return ProviderResult(
                    data={"quotes": []},
                    provider="stooq",
                    mode="UNAVAILABLE",
                    detail="Stooq empty body",
                )
            # Header: Symbol,Date,Time,Open,High,Low,Close,Volume
            rows = lines[1:] if lines[0].lower().startswith("symbol") else lines
            quotes: list[dict[str, Any]] = []
            for row in rows:
                parts = [p.strip() for p in row.split(",")]
                if len(parts) < 7:
                    continue
                sym = parts[0].upper()

                def _f(i: int) -> float | None:
                    try:
                        v = parts[i]
                        if v in ("", "N/A", "-"):
                            return None
                        return float(v)
                    except (TypeError, ValueError, IndexError):
                        return None

                last = _f(6)
                open_ = _f(3)
                change = None
                change_pct = None
                if last is not None and open_ is not None and open_ != 0:
                    change = round(last - open_, 4)
                    change_pct = round((last - open_) / open_ * 100.0, 4)
                quotes.append(
                    {
                        "symbol": sym,
                        "date": parts[1] or None,
                        "time": parts[2] or None,
                        "open": open_,
                        "high": _f(4),
                        "low": _f(5),
                        "last": last,
                        "volume": _f(7) if len(parts) > 7 else None,
                        "change": change,
                        "change_pct": change_pct,
                        "as_of": utcnow_iso(),
                    }
                )
            return ProviderResult(
                data={"quotes": quotes},
                provider="stooq",
                mode="DELAYED",
                detail=f"Stooq CSV · {len(quotes)} quotes",
            )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"quotes": []},
            provider="stooq",
            mode="UNAVAILABLE",
            detail=f"Stooq {exc.__class__.__name__}",
        )
