"""UCDP GED — research-grade conflict events (GEO / CONFLICT historical baseline).

Free API; token issued by email request. Header: x-ucdp-access-token.
Uses candidate monthly when available, else yearly GED version pin.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

# Candidate monthly (fresher) then yearly pin — API requires an explicit version
_VERSIONS = ("26.0.10", "26.1")
BASE = "https://ucdpapi.pcr.uu.se/api/gedevents"


async def fetch_events(settings: Settings, *, limit: int = 40) -> ProviderResult:
    token = (settings.ucdp_access_token or "").strip()
    if not token:
        return ProviderResult(
            data={"events": []},
            provider="ucdp",
            mode="UNAVAILABLE",
            detail=(
                "UCDP_ACCESS_TOKEN missing — email mertcan.yilmaz@pcr.uu.se "
                "(see ucdp.uu.se/apidocs)"
            ),
        )

    headers = {"x-ucdp-access-token": token, "Accept": "application/json"}
    last_detail = "UCDP no version succeeded"
    try:
        async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
            for ver in _VERSIONS:
                url = f"{BASE}/{ver}"
                resp = await client.get(
                    url,
                    headers=headers,
                    params={"pagesize": limit, "page": 1},
                )
                if resp.status_code == 404:
                    last_detail = f"UCDP version {ver} not found"
                    continue
                if resp.status_code >= 400:
                    return ProviderResult(
                        data={"events": []},
                        provider="ucdp",
                        mode="UNAVAILABLE",
                        detail=f"UCDP HTTP {resp.status_code} · {ver}",
                    )
                try:
                    body = resp.json()
                except Exception:  # noqa: BLE001
                    return ProviderResult(
                        data={"events": []},
                        provider="ucdp",
                        mode="UNAVAILABLE",
                        detail="UCDP invalid JSON",
                    )
                rows = body.get("Result") or body.get("result") or []
                if not isinstance(rows, list):
                    rows = []
                events = _normalize(rows, limit=limit, version=ver)
                return ProviderResult(
                    data={"events": events},
                    provider="ucdp",
                    mode="LIVE" if events else "DELAYED",
                    detail=f"UCDP GED {ver} · {len(events)} · research-grade / delayed",
                )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"events": []},
            provider="ucdp",
            mode="UNAVAILABLE",
            detail=f"UCDP {type(exc).__name__}",
        )

    return ProviderResult(
        data={"events": []},
        provider="ucdp",
        mode="UNAVAILABLE",
        detail=last_detail,
    )


def _normalize(rows: list[Any], *, limit: int, version: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for row in rows[:limit]:
        if not isinstance(row, dict):
            continue
        eid = row.get("id") or row.get("relid")
        try:
            lat = float(row["latitude"]) if row.get("latitude") not in (None, "") else None
            lon = float(row["longitude"]) if row.get("longitude") not in (None, "") else None
        except (TypeError, ValueError):
            lat = lon = None
        country = row.get("country") or ""
        where = row.get("where_description") or row.get("where_prec") or ""
        side_a = row.get("side_a") or ""
        side_b = row.get("side_b") or ""
        type_of = row.get("type_of_violence")
        # UCDP type_of_violence: 1 state-based, 2 non-state, 3 one-sided
        type_label = {1: "state-based", 2: "non-state", 3: "one-sided"}.get(
            int(type_of) if str(type_of).isdigit() else -1, "conflict"
        )
        title = f"{country} · {type_label}"
        if side_a or side_b:
            title = f"{title} · {side_a}" + (f" / {side_b}" if side_b else "")
        if where:
            title = f"{title} · {where}"
        deaths = row.get("best") or row.get("deaths_best") or row.get("best_est")
        sev = "WATCH"
        try:
            d = int(deaths) if deaths not in (None, "") else 0
            if d >= 25:
                sev = "ALERT"
            elif d >= 1:
                sev = "ELEVATED"
        except (TypeError, ValueError):
            pass
        date = row.get("date_start") or row.get("date_end")
        if date and "T" not in str(date):
            date = f"{date}T00:00:00Z"
        events.append(
            {
                "id": f"ucdp-{eid}",
                "category": ["GEOPOLITICAL"],
                "title": title[:160],
                "severity": sev,
                "lat": lat,
                "lon": lon,
                "started_at": date,
                "source": "ucdp",
                "url": "https://ucdp.uu.se/",
                "summary": f"UCDP GED {version} · validated conflict record (not live minute-by-minute)",
                "country": country,
            }
        )
    return events
