"""GDELT DOC 2.0 — keyless global news firehose (GEO / CONFLICT narrative)."""

from __future__ import annotations

from typing import Any

import httpx

from app.providers.base import ProviderResult

# DOC 2.0 ArtList — free, no key; be polite (desk TTL cache absorbs repeats)
DOC_URL = "https://api.gdeltproject.org/api/v2/doc/doc"

# Compact Boolean OR for conflict / unrest narrative velocity (not OSINT).
# Keep query short — GDELT rate-limits aggressively on complex ArtList calls.
_GEO_QUERY = "(sanction OR ceasefire OR airstrike OR blockade OR coup OR invasion) sourcelang:eng"


async def fetch_geo_articles(
    *,
    maxrecords: int = 40,
    timespan: str = "1d",
) -> ProviderResult:
    """Pull recent English articles matching conflict/unrest keywords."""
    params = {
        "query": _GEO_QUERY,
        "mode": "ArtList",
        "format": "json",
        "maxrecords": max(1, min(maxrecords, 50)),
        "timespan": timespan,
        "sort": "DateDesc",
    }

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(DOC_URL, params=params)
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"items": []},
            provider="gdelt",
            mode="UNAVAILABLE",
            detail=f"GDELT {type(exc).__name__}",
        )

    if resp.status_code == 429:
        return ProviderResult(
            data={"items": []},
            provider="gdelt",
            mode="UNAVAILABLE",
            detail="GDELT rate-limited (429) — TTL cache will retry later",
        )

    if resp.status_code >= 400:
        return ProviderResult(
            data={"items": []},
            provider="gdelt",
            mode="UNAVAILABLE",
            detail=f"GDELT HTTP {resp.status_code}",
        )

    try:
        body = resp.json()
    except Exception:  # noqa: BLE001
        # Occasionally returns HTML/CSV when overloaded
        return ProviderResult(
            data={"items": []},
            provider="gdelt",
            mode="UNAVAILABLE",
            detail="GDELT non-JSON response",
        )

    raw_articles: list[dict[str, Any]] = []
    if isinstance(body, dict):
        raw_articles = body.get("articles") or body.get("Articles") or []
    elif isinstance(body, list):
        raw_articles = body

    items: list[dict[str, Any]] = []
    for art in raw_articles[:maxrecords]:
        if not isinstance(art, dict):
            continue
        title = art.get("title") or art.get("Title") or ""
        url_a = art.get("url") or art.get("urlMobile") or art.get("URL")
        seendate = art.get("seendate") or art.get("seenDate") or art.get("date")
        # GDELT seendate is often YYYYMMDDHHMMSS
        published = None
        if isinstance(seendate, str) and len(seendate) >= 8 and seendate[:8].isdigit():
            y, m, d = seendate[0:4], seendate[4:6], seendate[6:8]
            hh = seendate[8:10] if len(seendate) >= 10 else "00"
            mm = seendate[10:12] if len(seendate) >= 12 else "00"
            published = f"{y}-{m}-{d}T{hh}:{mm}:00Z"
        domain = art.get("domain") or art.get("sourceCommonName") or "gdelt"
        source_country = art.get("sourcecountry") or art.get("sourceCountry")
        items.append(
            {
                "id": str(url_a or title)[:120],
                "headline": title or "GDELT article",
                "summary": None,
                "url": url_a,
                "published_at": published,
                "source": f"gdelt:{domain}" if domain else "gdelt",
                "source_country": source_country,
            }
        )

    return ProviderResult(
        data={"items": items},
        provider="gdelt",
        mode="LIVE" if items else "DELAYED",
        detail=f"GDELT DOC ArtList · {len(items)} · {timespan}",
    )
