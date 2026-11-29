"""Cheap shared input guards for local API / WS.

Reject pathological ticker, search, and bbox inputs without touching
provider fetch or search-ranking logic. Keep hot-path work O(n) string checks.
"""

from __future__ import annotations

import re
from typing import Annotated

from fastapi import HTTPException, Path, Query

# Dual-class / venue suffixes: EMP.A, EMP.A.TO, 0700.HK, BTC-USD, ^GSPC
TICKER_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9.^_/=-]{0,23}$"
TICKER_RE = re.compile(TICKER_PATTERN)
MAX_TICKER_LEN = 24
MAX_SEARCH_Q_LEN = 80
MAX_SUBJECT_LEN = 120
MAX_WS_TICKERS = 30
MAX_WS_MESSAGE_BYTES = 4096
WS_IDLE_TIMEOUT_SEC = 60.0

TickerPath = Annotated[
    str,
    Path(
        min_length=1,
        max_length=MAX_TICKER_LEN,
        pattern=TICKER_PATTERN,
        description="Equity / crypto / index symbol",
    ),
]

# Defaults go on the parameter (`= None` / `= ""`), not inside Annotated Query()
TickerQuery = Annotated[
    str | None,
    Query(
        max_length=MAX_TICKER_LEN,
        pattern=TICKER_PATTERN,
        description="Optional ticker filter",
    ),
]

SearchQuery = Annotated[
    str,
    Query(max_length=MAX_SEARCH_Q_LEN, description="Ticker or company name fragment"),
]

OptionalSearchQuery = Annotated[
    str | None,
    Query(max_length=MAX_SEARCH_Q_LEN, description="Keyword override"),
]

BboxQuery = Annotated[
    str | None,
    Query(max_length=96, description="minLat,minLon,maxLat,maxLon"),
]

BboxOrAllQuery = Annotated[
    str | None,
    Query(max_length=96, description="minLat,minLon,maxLat,maxLon or ALL"),
]


def normalize_ticker(raw: str) -> str:
    return raw.strip().upper()


def require_ticker(raw: str) -> str:
    t = normalize_ticker(raw)
    if not t or len(t) > MAX_TICKER_LEN or not TICKER_RE.match(t):
        raise HTTPException(status_code=400, detail="invalid ticker")
    return t


def optional_ticker(raw: str | None) -> str | None:
    if raw is None:
        return None
    s = raw.strip()
    if not s:
        return None
    return require_ticker(s)


def parse_ticker_list(raw: str | None, *, default: str = "AAPL") -> list[str]:
    """Comma-separated tickers with hard cap (WS / multi-quote)."""
    text = (raw or "").strip() or default
    if len(text) > MAX_TICKER_LEN * MAX_WS_TICKERS + MAX_WS_TICKERS:
        raise HTTPException(status_code=400, detail="tickers query too long")
    out: list[str] = []
    seen: set[str] = set()
    for part in text.split(","):
        piece = part.strip()
        if not piece:
            continue
        sym = require_ticker(piece)
        if sym in seen:
            continue
        seen.add(sym)
        out.append(sym)
        if len(out) > MAX_WS_TICKERS:
            raise HTTPException(
                status_code=400,
                detail=f"at most {MAX_WS_TICKERS} tickers",
            )
    return out or [default]


def validate_bbox(
    raw: str | None,
    *,
    allow_all: bool = False,
) -> str | None:
    """Validate bbox string; return cleaned value or None (caller default)."""
    if raw is None:
        return None
    s = raw.strip()
    if not s:
        return None
    if len(s) > 96:
        raise HTTPException(status_code=400, detail="bbox too long")
    if allow_all and s.upper() in {"ALL", "WORLD", "*"}:
        return "ALL"
    parts = [p.strip() for p in s.split(",")]
    if len(parts) != 4:
        raise HTTPException(
            status_code=400,
            detail="bbox must be minLat,minLon,maxLat,maxLon",
        )
    try:
        min_lat, min_lon, max_lat, max_lon = (float(p) for p in parts)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="bbox values must be numbers") from exc
    if not (-90.0 <= min_lat <= 90.0 and -90.0 <= max_lat <= 90.0):
        raise HTTPException(status_code=400, detail="bbox latitude out of range")
    if not (-180.0 <= min_lon <= 180.0 and -180.0 <= max_lon <= 180.0):
        raise HTTPException(status_code=400, detail="bbox longitude out of range")
    if min_lat > max_lat or min_lon > max_lon:
        raise HTTPException(status_code=400, detail="bbox min must be <= max")
    return f"{min_lat},{min_lon},{max_lat},{max_lon}"
