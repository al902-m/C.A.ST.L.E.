"""ACLED — structured political violence / protest events (GEO / CONFLICT).

Requires free myACLED account. Auth via OAuth password grant using
ACLED_EMAIL + ACLED_PASSWORD (never log values). Graceful UNAVAILABLE when unset.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

TOKEN_URL = "https://acleddata.com/oauth/token"
READ_URL = "https://acleddata.com/api/acled/read"

# In-process token cache (not SQLite — short-lived bearer)
_token_cache: dict[str, Any] = {"access": None, "expires_at": 0.0}


async def _get_bearer(settings: Settings, client: httpx.AsyncClient) -> str | None:
    email = (settings.acled_email or "").strip()
    password = (settings.acled_password or "").strip()
    if not email or not password:
        return None

    now = datetime.now(timezone.utc).timestamp()
    if _token_cache.get("access") and float(_token_cache.get("expires_at") or 0) > now + 60:
        return str(_token_cache["access"])

    resp = await client.post(
        TOKEN_URL,
        data={
            "username": email,
            "password": password,
            "grant_type": "password",
            "client_id": "acled",
            "scope": "authenticated",
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    if resp.status_code >= 400:
        return None
    body = resp.json()
    access = body.get("access_token")
    if not access:
        return None
    expires_in = int(body.get("expires_in") or 86400)
    _token_cache["access"] = access
    _token_cache["expires_at"] = now + expires_in
    return str(access)


async def fetch_events(settings: Settings, *, limit: int = 40) -> ProviderResult:
    email = (settings.acled_email or "").strip()
    password = (settings.acled_password or "").strip()
    if not email or not password:
        return ProviderResult(
            data={"events": []},
            provider="acled",
            mode="UNAVAILABLE",
            detail="ACLED_EMAIL/ACLED_PASSWORD missing — register at acleddata.com (myACLED)",
        )

    try:
        async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
            token = await _get_bearer(settings, client)
            if not token:
                return ProviderResult(
                    data={"events": []},
                    provider="acled",
                    mode="UNAVAILABLE",
                    detail="ACLED OAuth failed — check myACLED credentials",
                )

            # Last ~14 days of events; newest first
            end = datetime.now(timezone.utc).date()
            start = end - timedelta(days=14)
            params = {
                "_format": "json",
                "limit": str(limit),
                "event_date": f"{start.isoformat()}|{end.isoformat()}",
                "event_date_where": "BETWEEN",
            }
            resp = await client.get(
                READ_URL,
                params=params,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/json",
                },
            )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"events": []},
            provider="acled",
            mode="UNAVAILABLE",
            detail=f"ACLED {type(exc).__name__}",
        )

    if resp.status_code >= 400:
        return ProviderResult(
            data={"events": []},
            provider="acled",
            mode="UNAVAILABLE",
            detail=f"ACLED HTTP {resp.status_code}",
        )

    try:
        body = resp.json()
    except Exception:  # noqa: BLE001
        return ProviderResult(
            data={"events": []},
            provider="acled",
            mode="UNAVAILABLE",
            detail="ACLED invalid JSON",
        )

    raw = body.get("data") if isinstance(body, dict) else None
    if raw is None and isinstance(body, list):
        raw = body
    rows = raw if isinstance(raw, list) else []

    events: list[dict[str, Any]] = []
    for row in rows[:limit]:
        if not isinstance(row, dict):
            continue
        eid = row.get("event_id_cnty") or row.get("event_id") or row.get("data_id")
        try:
            lat = float(row["latitude"]) if row.get("latitude") not in (None, "") else None
            lon = float(row["longitude"]) if row.get("longitude") not in (None, "") else None
        except (TypeError, ValueError):
            lat = lon = None
        etype = row.get("event_type") or "event"
        sub = row.get("sub_event_type") or ""
        country = row.get("country") or ""
        loc = row.get("location") or ""
        fatalities = row.get("fatalities")
        title = f"{etype}" + (f" · {sub}" if sub else "")
        if country:
            title = f"{country} · {title}"
        if loc:
            title = f"{title} · {loc}"
        # Fatality counts are research estimates — surface lightly, never as certainty
        sev = None
        try:
            f = int(fatalities) if fatalities not in (None, "") else 0
            if f >= 25:
                sev = "ALERT"
            elif f >= 1:
                sev = "ELEVATED"
            else:
                sev = "WATCH"
        except (TypeError, ValueError):
            sev = "WATCH"
        occurred = row.get("event_date")
        if occurred and "T" not in str(occurred):
            occurred = f"{occurred}T00:00:00Z"
        events.append(
            {
                "id": str(eid or f"{country}-{occurred}-{etype}"),
                "category": ["GEOPOLITICAL"],
                "title": title[:160],
                "severity": sev,
                "lat": lat,
                "lon": lon,
                "started_at": occurred,
                "source": "acled",
                "url": "https://acleddata.com/",
                "summary": (row.get("notes") or "")[:240] or None,
                "event_type": etype,
                "country": country,
            }
        )

    return ProviderResult(
        data={"events": events},
        provider="acled",
        mode="LIVE" if events else "DELAYED",
        detail=f"ACLED read · {len(events)} · 14d window · attribute ACLED",
    )
