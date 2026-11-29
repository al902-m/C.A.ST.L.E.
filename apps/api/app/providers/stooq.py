"""Stooq CSV quotes — keyless delayed indices / forex / equities."""

from __future__ import annotations

from typing import Any

import httpx

from app.providers.base import ProviderResult, utcnow_iso

# Batch quote endpoint (CSV). Symbols space-separated via +
_URL = "https://stooq.com/q/l/?s={syms}&f=sd2t2ohlcv&h&e=csv"


async def fetch_quotes(symbols: list[str]) -> ProviderResult:
    if not symbols:
        return ProviderResult(
            data={"quotes": []},
            provider="stooq",
            mode="UNAVAILABLE",
            detail="No symbols",
        )
    # Stooq uses lowercase; indices often start with ^
    clean = [s.strip().lower() for s in symbols if s.strip()]
    syms = "+".join(clean)
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(_URL.format(syms=syms))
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
