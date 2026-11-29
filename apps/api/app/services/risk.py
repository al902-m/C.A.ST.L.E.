"""Phase 8 — normalized multi-category risk events + overlap grid."""

from __future__ import annotations

import asyncio
import re
from collections import defaultdict
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.mnemonics import RISK_CATEGORIES
from app.providers import acled, cloudflare_radar, finnhub, gdelt, ucdp
from app.providers.base import meta_dict
from app.providers.concurrency import limited
from app.services import ais as ais_svc
from app.services import hazards as hazards_svc
from app.services import weather as weather_svc

# Heuristic impact hints — not advice
_ASSETS_NATURAL = ["VIX", "GLD", "IAU"]
_ASSETS_WEATHER = ["CORN", "WEAT", "UNG"]
_ASSETS_MARITIME = ["BDRY", "SEA", "FTXN", "XLE", "USO"]
_ASSETS_GEOPOLITICAL = ["USO", "XLE", "GLD", "UUP", "VIX"]

# Shipping chokepoints (lat, lon, route label, half-span degrees)
_CHOKEPOINTS: list[tuple[float, float, str, float]] = [
    (30.0, 32.5, "SUEZ", 2.5),
    (2.5, 101.5, "MALACCA", 3.0),
    (26.5, 56.5, "HORMUZ", 2.0),
    (9.0, -79.5, "PANAMA", 2.5),
    (44.65, -63.57, "HALIFAX", 1.5),
]

_GEO_KEYWORDS = re.compile(
    r"\b("
    r"war|conflict|sanction|missile|invasion|ceasefire|troop|military|"
    r"geopolit|embargo|blockade|strike|airstrike|nato|taiwan|ukraine|"
    r"gaza|israel|iran|north\s*korea|red\s*sea|houthi|coup|insurgen"
    r")\b",
    re.I,
)

# Rough geo centroids for keyword → map placement (open-source heuristic)
_GEO_LOCS: list[tuple[re.Pattern[str], float, float, str]] = [
    (re.compile(r"ukraine|kyiv|donbas", re.I), 50.45, 30.52, "UKRAINE"),
    (re.compile(r"gaza|israel|hamas|west\s*bank", re.I), 31.5, 34.47, "LEVANT"),
    (re.compile(r"taiwan|taipei", re.I), 23.7, 121.0, "TAIWAN"),
    (re.compile(r"iran|tehran", re.I), 32.0, 53.0, "IRAN"),
    (re.compile(r"red\s*sea|houthi|yemen|bab\s*el", re.I), 15.0, 42.0, "RED_SEA"),
    (re.compile(r"north\s*korea|pyongyang|dprk", re.I), 39.0, 125.8, "DPRK"),
    (re.compile(r"south\s*china\s*sea|scs", re.I), 12.0, 114.0, "SCS"),
    (re.compile(r"syria|damascus", re.I), 35.0, 38.0, "SYRIA"),
    (re.compile(r"sudan|khartoum", re.I), 15.5, 32.5, "SUDAN"),
]

_CYCLONE_RE = re.compile(r"cyclone|hurricane|typhoon|tropical\s*storm|tc\b", re.I)
_WEATHER_HAZ_RE = re.compile(
    r"flood|wildfire|drought|storm|severe|tornado|blizzard|heat", re.I
)


def _dedupe_key(ev: dict[str, Any]) -> str:
    return f"{ev.get('source')}:{ev.get('id')}"


def _overlap_key(lat: float, lon: float, step: float = 4.0) -> str:
    """Coarse grid cell for stacked badges (legible at high density)."""
    la = round(lat / step) * step
    lo = round(lon / step) * step
    return f"{la:.0f}:{lo:.0f}"


def _categories_for_hazard(raw: dict[str, Any]) -> list[str]:
    cats: list[str] = ["NATURAL"]
    title = f"{raw.get('title') or ''} {raw.get('category') or ''} {raw.get('summary') or ''}"
    src = str(raw.get("source") or "")
    if _CYCLONE_RE.search(title):
        cats.extend(["WEATHER", "MARITIME"])
    elif _WEATHER_HAZ_RE.search(title) or src == "firms" or "wildfire" in title.lower():
        cats.append("WEATHER")
    # GDACS human-impact alerts may also be geopolitical when tagged as conflict-adjacent
    if src == "gdacs" and re.search(r"human|displac|refugee", title, re.I):
        cats.append("GEOPOLITICAL")
    # unique preserve order
    seen: set[str] = set()
    out: list[str] = []
    for c in cats:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out


def _assets_for(cats: list[str]) -> list[str]:
    assets: list[str] = []
    if "NATURAL" in cats:
        assets.extend(_ASSETS_NATURAL)
    if "WEATHER" in cats:
        assets.extend(_ASSETS_WEATHER)
    if "MARITIME" in cats:
        assets.extend(_ASSETS_MARITIME)
    if "GEOPOLITICAL" in cats:
        assets.extend(_ASSETS_GEOPOLITICAL)
    # unique
    seen: set[str] = set()
    out: list[str] = []
    for a in assets:
        if a not in seen:
            seen.add(a)
            out.append(a)
    return out[:8]


def _routes_for(lat: float | None, lon: float | None, cats: list[str]) -> list[str]:
    routes: list[str] = []
    if lat is None or lon is None:
        return routes
    for clat, clon, label, span in _CHOKEPOINTS:
        if abs(lat - clat) <= span and abs(lon - clon) <= span:
            routes.append(label)
    if "MARITIME" in cats and not routes and _CYCLONE_RE.search(""):
        pass
    return routes


def _normalize_hazard(raw: dict[str, Any]) -> dict[str, Any]:
    cats = _categories_for_hazard(raw)
    lat = raw.get("lat")
    lon = raw.get("lon")
    try:
        lat_f = float(lat) if lat is not None else None
        lon_f = float(lon) if lon is not None else None
    except (TypeError, ValueError):
        lat_f = lon_f = None
    return {
        "id": f"haz-{raw.get('source')}-{raw.get('id')}",
        "category": cats,
        "title": raw.get("title") or "Hazard event",
        "severity": raw.get("severity"),
        "lat": lat_f,
        "lon": lon_f,
        "started_at": raw.get("occurred_at"),
        "assets_hint": _assets_for(cats),
        "routes_hint": _routes_for(lat_f, lon_f, cats),
        "source": raw.get("source") or "hazards",
        "url": raw.get("url"),
        "summary": raw.get("summary"),
        "provenance": "open-source · delayed (USGS/EONET/GDACS/FIRMS)",
    }


def _normalize_geo_structured(raw: dict[str, Any], *, provenance: str) -> dict[str, Any]:
    """ACLED / UCDP / Cloudflare Radar → risk event shape."""
    cats = list(raw.get("category") or ["GEOPOLITICAL"])
    if "GEOPOLITICAL" not in cats:
        cats.insert(0, "GEOPOLITICAL")
    # Cable cuts / outages near chokepoints → also MARITIME
    summary = f"{raw.get('title') or ''} {raw.get('summary') or ''}"
    if raw.get("source") == "cf_radar" and re.search(
        r"cable|hormuz|suez|malacca|red\s*sea|routing", summary, re.I
    ):
        if "MARITIME" not in cats:
            cats.append("MARITIME")
    lat = raw.get("lat")
    lon = raw.get("lon")
    try:
        lat_f = float(lat) if lat is not None else None
        lon_f = float(lon) if lon is not None else None
    except (TypeError, ValueError):
        lat_f = lon_f = None
    return {
        "id": f"{raw.get('source')}-{raw.get('id')}",
        "category": cats,
        "title": raw.get("title") or "Geopolitical event",
        "severity": raw.get("severity"),
        "lat": lat_f,
        "lon": lon_f,
        "started_at": raw.get("started_at"),
        "assets_hint": _assets_for(cats),
        "routes_hint": _routes_for(lat_f, lon_f, cats),
        "source": raw.get("source") or "geo",
        "url": raw.get("url"),
        "summary": raw.get("summary"),
        "provenance": provenance,
    }


def _normalize_weather_alert(
    alert: dict[str, Any], lat: float, lon: float, idx: int
) -> dict[str, Any]:
    event = alert.get("event") or "Weather alert"
    cats = ["WEATHER"]
    if _CYCLONE_RE.search(event):
        cats.extend(["NATURAL", "MARITIME"])
    return {
        "id": f"wx-alert-{idx}-{hash(event) & 0xFFFF:x}",
        "category": cats,
        "title": event,
        "severity": "ALERT",
        "lat": lat,
        "lon": lon,
        "started_at": None,
        "assets_hint": _assets_for(cats),
        "routes_hint": _routes_for(lat, lon, cats),
        "source": "nws/eccc/open_meteo",
        "url": None,
        "summary": alert.get("headline"),
        "provenance": "open-source · delayed (NWS/ECCC/Open-Meteo)",
    }


def _geo_place(text: str) -> tuple[float | None, float | None, str | None]:
    for pat, lat, lon, label in _GEO_LOCS:
        if pat.search(text):
            return lat, lon, label
    return None, None, None


def _normalize_geo_news(item: dict[str, Any]) -> dict[str, Any] | None:
    text = f"{item.get('headline') or ''} {item.get('summary') or ''}"
    if not _GEO_KEYWORDS.search(text):
        return None
    lat, lon, place = _geo_place(text)
    cats = ["GEOPOLITICAL"]
    if place in ("RED_SEA", "SCS", "HORMUZ") or re.search(r"shipping|tanker|strait|canal", text, re.I):
        cats.append("MARITIME")
    routes = [place] if place in {c[2] for c in _CHOKEPOINTS} or place == "RED_SEA" else []
    if place == "RED_SEA":
        routes = ["RED_SEA", "SUEZ"]
    return {
        "id": f"geo-{item.get('id')}",
        "category": cats,
        "title": item.get("headline") or "Geopolitical headline",
        "severity": None,
        "lat": lat,
        "lon": lon,
        "started_at": item.get("published_at"),
        "assets_hint": _assets_for(cats),
        "routes_hint": routes,
        "source": item.get("source") or "finnhub",
        "url": item.get("url"),
        "summary": item.get("summary"),
        "provenance": "open-source / delayed · keyword-filtered headlines (not OSINT)",
    }


def _maritime_chokepoint_events(ais_payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Density heuristic near known chokepoints — AIS snapshot, not anomaly ML."""
    vessels = ais_payload.get("vessels") or []
    events: list[dict[str, Any]] = []
    for clat, clon, label, span in _CHOKEPOINTS:
        near = [
            v
            for v in vessels
            if v.get("lat") is not None
            and v.get("lon") is not None
            and abs(float(v["lat"]) - clat) <= span
            and abs(float(v["lon"]) - clon) <= span
        ]
        if not near:
            # Still emit a sparse chokepoint marker so MARITIME layer is discoverable
            events.append(
                {
                    "id": f"mrt-{label.lower()}-watch",
                    "category": ["MARITIME"],
                    "title": f"{label} chokepoint watch",
                    "severity": "WATCH",
                    "lat": clat,
                    "lon": clon,
                    "started_at": None,
                    "assets_hint": _ASSETS_MARITIME,
                    "routes_hint": [label],
                    "source": ais_payload.get("meta", {}).get("provider")
                    if isinstance(ais_payload.get("meta"), dict)
                    else "ais",
                    "url": None,
                    "summary": "Open AIS density watch · no classified intel",
                    "provenance": "open-source · delayed AIS (aisstream/Open Waters)",
                }
            )
            continue
        avg_sog = sum(float(v.get("sog") or 0) for v in near) / max(len(near), 1)
        sev = "ELEVATED" if len(near) >= 8 else "WATCH"
        events.append(
            {
                "id": f"mrt-{label.lower()}-{len(near)}",
                "category": ["MARITIME"],
                "title": f"{label} · {len(near)} AIS contacts",
                "severity": sev,
                "lat": clat,
                "lon": clon,
                "started_at": None,
                "assets_hint": _ASSETS_MARITIME,
                "routes_hint": [label],
                "source": "ais",
                "url": None,
                "summary": f"n={len(near)} · avg SOG {avg_sog:.1f} kn · heuristic density",
                "provenance": "open-source · delayed AIS (not real-time guaranteed)",
            }
        )
    return events


def _build_overlaps(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for ev in events:
        lat, lon = ev.get("lat"), ev.get("lon")
        if lat is None or lon is None:
            continue
        key = _overlap_key(float(lat), float(lon))
        buckets[key].append(ev)

    overlaps: list[dict[str, Any]] = []
    for key, group in buckets.items():
        if len(group) < 2:
            continue
        cats: list[str] = []
        seen: set[str] = set()
        for ev in group:
            for c in ev.get("category") or []:
                if c not in seen:
                    seen.add(c)
                    cats.append(c)
        # centroid of group
        la = sum(float(e["lat"]) for e in group) / len(group)
        lo = sum(float(e["lon"]) for e in group) / len(group)
        overlaps.append(
            {
                "key": key,
                "lat": la,
                "lon": lo,
                "count": len(group),
                "categories": cats,
                "event_ids": [e["id"] for e in group],
            }
        )
    overlaps.sort(key=lambda o: o["count"], reverse=True)
    return overlaps


_CAT_ASSETS = {
    "NATURAL": _ASSETS_NATURAL,
    "WEATHER": _ASSETS_WEATHER,
    "MARITIME": _ASSETS_MARITIME,
    "GEOPOLITICAL": _ASSETS_GEOPOLITICAL,
}


def _impact_strip(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Per-category heuristic tickers only (avoid multi-tag bleed across strips)."""
    present = {c for ev in events for c in (ev.get("category") or [])}
    return [
        {"label": cat, "tickers": list(_CAT_ASSETS.get(cat, []))[:6]}
        for cat in RISK_CATEGORIES
        if cat in present
    ]


async def get_risk(
    settings: Settings,
    cache: SQLiteTTLCache,
    categories: list[str] | None = None,
) -> dict[str, Any]:
    wanted = [c.upper() for c in (categories or list(RISK_CATEGORIES))]
    wanted = [c for c in wanted if c in RISK_CATEGORIES] or list(RISK_CATEGORIES)
    cache_key = f"risk:v2:{','.join(sorted(wanted))}"
    hit = cache.get(cache_key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (risk namespace)",
        )
        return payload

    # Soft-stale while geo upstreams refresh (GDELT/ACLED can be slow)
    stale = cache.get_stale(cache_key, max_stale_seconds=1800)
    if stale and stale.get("expired"):
        payload = dict(stale["payload"])
        payload["meta"] = meta_dict(
            provider=stale.get("provider") or "cache",
            mode="DELAYED",
            cached=True,
            fetched_at=stale["fetched_at"],
            ttl_seconds=stale["ttl_seconds"],
            detail="Stale RISK cache while upstream refresh pending",
        )
        asyncio.create_task(_refresh_risk(settings, cache, wanted, cache_key))
        return payload

    return await _fetch_and_store_risk(settings, cache, wanted, cache_key)


async def _refresh_risk(
    settings: Settings,
    cache: SQLiteTTLCache,
    wanted: list[str],
    cache_key: str,
) -> None:
    try:
        await _fetch_and_store_risk(settings, cache, wanted, cache_key)
    except Exception:  # noqa: BLE001
        return


async def _fetch_and_store_risk(
    settings: Settings,
    cache: SQLiteTTLCache,
    wanted: list[str],
    cache_key: str,
) -> dict[str, Any]:
    gathered = await asyncio.gather(
        limited(hazards_svc.get_hazards(settings, cache)),
        limited(weather_svc.get_weather(settings, cache)),
        limited(ais_svc.get_ais(settings, cache)),
        limited(finnhub.fetch_news(settings, None)),
        limited(gdelt.fetch_geo_articles()),
        limited(acled.fetch_events(settings)),
        limited(ucdp.fetch_events(settings)),
        limited(cloudflare_radar.fetch_outages(settings)),
        return_exceptions=True,
    )
    haz_p = gathered[0] if not isinstance(gathered[0], BaseException) else {"events": [], "meta": {}}
    wx_p = gathered[1] if not isinstance(gathered[1], BaseException) else {
        "lat": weather_svc.DEFAULT_LAT,
        "lon": weather_svc.DEFAULT_LON,
        "alerts": [],
        "meta": {},
    }
    ais_p = gathered[2] if not isinstance(gathered[2], BaseException) else {"vessels": [], "meta": {}}
    news_r = gathered[3] if not isinstance(gathered[3], BaseException) else None
    gdelt_r = gathered[4] if not isinstance(gathered[4], BaseException) else None
    acled_r = gathered[5] if not isinstance(gathered[5], BaseException) else None
    ucdp_r = gathered[6] if not isinstance(gathered[6], BaseException) else None
    radar_r = gathered[7] if not isinstance(gathered[7], BaseException) else None

    events: list[dict[str, Any]] = []
    providers: list[str] = []
    details: list[str] = []
    labels = (
        "hazards",
        "weather",
        "ais",
        "news",
        "gdelt",
        "acled",
        "ucdp",
        "cf_radar",
    )
    for label, raw in zip(labels, gathered):
        if isinstance(raw, BaseException):
            details.append(f"{label} error: {type(raw).__name__}")

    # NATURAL (+ multi-tag) including FIRMS via hazards
    if isinstance(haz_p, dict):
        for raw in haz_p.get("events") or []:
            events.append(_normalize_hazard(raw))
        if haz_p.get("meta"):
            providers.append(str(haz_p["meta"].get("provider") or "hazards"))
            if haz_p["meta"].get("detail"):
                details.append(str(haz_p["meta"]["detail"]))

    # WEATHER alerts at default WX point
    if isinstance(wx_p, dict):
        wx_lat = float(wx_p.get("lat") or weather_svc.DEFAULT_LAT)
        wx_lon = float(wx_p.get("lon") or weather_svc.DEFAULT_LON)
        for i, alert in enumerate(wx_p.get("alerts") or []):
            events.append(_normalize_weather_alert(alert, wx_lat, wx_lon, i))
        if wx_p.get("meta"):
            providers.append(str(wx_p["meta"].get("provider") or "weather"))

    # MARITIME chokepoints
    if isinstance(ais_p, dict):
        events.extend(_maritime_chokepoint_events(ais_p))
        if ais_p.get("meta"):
            providers.append(str(ais_p["meta"].get("provider") or "ais"))

    # GEOPOLITICAL from keyword-filtered Finnhub headlines
    if news_r is not None and getattr(news_r, "mode", None) != "UNAVAILABLE":
        for item in (news_r.data or {}).get("items") or []:
            geo = _normalize_geo_news(item)
            if geo:
                events.append(geo)
        providers.append(news_r.provider)
        if news_r.detail:
            details.append(news_r.detail)
    else:
        details.append("finnhub geo headlines unavailable")

    # GDELT narrative velocity (keyless) — same place-hint path as Finnhub
    if gdelt_r is not None and getattr(gdelt_r, "mode", None) != "UNAVAILABLE":
        for item in (gdelt_r.data or {}).get("items") or []:
            geo = _normalize_geo_news(item)
            if geo:
                geo["provenance"] = "open-source / delayed · GDELT DOC narrative (high recall)"
                events.append(geo)
        providers.append(gdelt_r.provider)
        if gdelt_r.detail:
            details.append(gdelt_r.detail)
    else:
        details.append(
            gdelt_r.detail
            if gdelt_r is not None and getattr(gdelt_r, "detail", None)
            else "gdelt unavailable"
        )

    # ACLED structured conflict (optional myACLED)
    if acled_r is not None and getattr(acled_r, "mode", None) != "UNAVAILABLE":
        for raw in (acled_r.data or {}).get("events") or []:
            events.append(
                _normalize_geo_structured(
                    raw,
                    provenance="open-source / delayed · ACLED (attribute; not classified)",
                )
            )
        providers.append(acled_r.provider)
        if acled_r.detail:
            details.append(acled_r.detail)
    elif acled_r is not None:
        details.append(acled_r.detail or "acled unavailable")

    # UCDP research-grade baseline (optional token)
    if ucdp_r is not None and getattr(ucdp_r, "mode", None) != "UNAVAILABLE":
        for raw in (ucdp_r.data or {}).get("events") or []:
            events.append(
                _normalize_geo_structured(
                    raw,
                    provenance="open-source / delayed · UCDP GED (validated history)",
                )
            )
        providers.append(ucdp_r.provider)
        if ucdp_r.detail:
            details.append(ucdp_r.detail)
    elif ucdp_r is not None:
        details.append(ucdp_r.detail or "ucdp unavailable")

    # Cloudflare Radar internet outages (optional token)
    if radar_r is not None and getattr(radar_r, "mode", None) != "UNAVAILABLE":
        for raw in (radar_r.data or {}).get("events") or []:
            events.append(
                _normalize_geo_structured(
                    raw,
                    provenance="open-source / delayed · Cloudflare Radar (infra signal)",
                )
            )
        providers.append(radar_r.provider)
        if radar_r.detail:
            details.append(radar_r.detail)
    elif radar_r is not None:
        details.append(radar_r.detail or "cf_radar unavailable")

    # Filter by requested categories (event kept if any tag matches)
    filtered = [
        e for e in events if any(c in wanted for c in (e.get("category") or []))
    ]

    # Dedupe
    seen_ids: set[str] = set()
    unique: list[dict[str, Any]] = []
    for e in filtered:
        k = _dedupe_key(e)
        if k in seen_ids:
            continue
        seen_ids.add(k)
        unique.append(e)

    def _sort_key(ev: dict[str, Any]) -> str:
        return ev.get("started_at") or ""

    unique.sort(key=_sort_key, reverse=True)
    unique = unique[:140]

    overlaps = _build_overlaps(unique)
    impact = _impact_strip(unique)

    provider = "+".join(dict.fromkeys(providers)) if providers else "risk"
    mode = "LIVE" if providers else "UNAVAILABLE"
    payload = {
        "events": unique,
        "overlaps": overlaps,
        "categories": wanted,
        "impact_strip": impact,
    }
    ttl = getattr(settings, "ttl_risk", 600)
    fetched_at = cache.set(cache_key, payload, ttl, provider=provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=provider,
            mode=mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=ttl,
            detail="; ".join(details) if details else "Risk overlay · open-source/delayed",
        ),
    }
