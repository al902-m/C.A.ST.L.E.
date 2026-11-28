"""Phase 11 — THREAT / ASM context-aware pressure & disruption heuristics.

Educational research desk only — not forecasts, not orders, not a bot.
"""

from __future__ import annotations

import math
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers.base import join_providers, meta_dict
from app.services import aware as aware_svc
from app.services import bars as bars_svc
from app.services import hazards as hazards_svc
from app.services import news as news_svc
from app.services import quotes as quotes_svc
from app.services import risk as risk_svc
from app.services import weather as weather_svc

DISCLAIMER = (
    "Personal research desk heuristic — not advice, not a forecast, "
    "not an order ticket. Pressure/disruption % reflects weighted open-data inputs only."
)

# Methodology drawer weights by context
_EQUITY_WEIGHTS = [
    {"id": "dir_pressure", "label": "Short-horizon directional pressure", "weight": 0.35, "rationale": "Signed change % from live/cached quote"},
    {"id": "vol_pressure", "label": "Volatility pressure", "weight": 0.30, "rationale": "Recent bar range / mid as vol proxy"},
    {"id": "aware_heat", "label": "Awareness heat", "weight": 0.25, "rationale": "AWARE score from news/RISK/HAZ/AIS"},
    {"id": "news_tone", "label": "Headline tone", "weight": 0.10, "rationale": "Finnhub company sentiment when present"},
]
_NATURAL_WEIGHTS = [
    {"id": "haz_sev", "label": "HAZ severity density", "weight": 0.45, "rationale": "GDACS/USGS/EONET elevated events"},
    {"id": "risk_nat", "label": "NATURAL RISK overlays", "weight": 0.30, "rationale": "Normalized RISK NATURAL count"},
    {"id": "aware_heat", "label": "Awareness heat", "weight": 0.25, "rationale": "Cross-vector AWARE score"},
]
_MARITIME_WEIGHTS = [
    {"id": "ais_density", "label": "AIS density / chokepoint friction", "weight": 0.45, "rationale": "Vessel count vs quiet baseline"},
    {"id": "risk_mar", "label": "MARITIME RISK overlays", "weight": 0.30, "rationale": "RISK MARITIME + route hints"},
    {"id": "aware_heat", "label": "Awareness heat", "weight": 0.25, "rationale": "AWARE score"},
]
_GEO_WEIGHTS = [
    {"id": "geo_events", "label": "Geopolitical event density", "weight": 0.40, "rationale": "GEO/CONFLICT RISK events"},
    {"id": "aware_heat", "label": "Awareness heat", "weight": 0.35, "rationale": "Headline/RSS + RISK heat"},
    {"id": "haz_spill", "label": "Spillover HAZ tags", "weight": 0.25, "rationale": "Human-impact / conflict-adjacent HAZ"},
]
_WX_WEIGHTS = [
    {"id": "wx_alerts", "label": "Weather alerts", "weight": 0.40, "rationale": "NWS/ECCC/Open-Meteo alert count"},
    {"id": "risk_wx", "label": "WEATHER RISK overlays", "weight": 0.35, "rationale": "RISK WEATHER category"},
    {"id": "aware_heat", "label": "Awareness heat", "weight": 0.25, "rationale": "AWARE score"},
]


def _clamp(n: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, n))


def _ensemble(inputs: list[dict[str, Any]]) -> tuple[float, float]:
    avail = [i for i in inputs if i.get("available") and i.get("value") is not None]
    if not avail:
        return 0.0, 0.0
    wsum = sum(float(i["weight"]) for i in avail) or 1.0
    metric = _clamp(sum(float(i["value"]) * float(i["weight"]) for i in avail) / wsum)
    # Coverage alone maxes at ~85 — leave headroom so 100% conf is rare (desk authenticity)
    coverage = len(avail) / max(1, len(inputs))
    confidence = _clamp(85.0 * coverage)
    return metric, confidence


def _vol_from_bars(bars: list[dict[str, Any]]) -> float | None:
    if len(bars) < 5:
        return None
    recent = bars[-20:]
    ranges: list[float] = []
    for b in recent:
        mid = ((b.get("h") or 0) + (b.get("l") or 0)) / 2.0 or (b.get("c") or 0)
        if not mid:
            continue
        ranges.append(abs(float(b.get("h") or 0) - float(b.get("l") or 0)) / mid * 100.0)
    if not ranges:
        return None
    avg = sum(ranges) / len(ranges)
    # Map ~0–5% avg range → 0–100 pressure
    return _clamp(avg / 5.0 * 100.0)


async def _equity(
    settings: Settings,
    cache: SQLiteTTLCache,
    ticker: str,
) -> dict[str, Any]:
    quote = await quotes_svc.get_quote(settings, cache, ticker)
    bars = await bars_svc.get_bars(settings, cache, ticker, "1M")
    aware = await aware_svc.get_aware(settings, cache, ticker, ticker)
    news = await news_svc.get_news(settings, cache, ticker)

    chg = quote.get("change_pct")
    dir_raw = abs(float(chg)) if chg is not None else None
    # Amplify larger moves into pressure space
    dir_score = _clamp((dir_raw or 0) / 3.0 * 100.0) if dir_raw is not None else None
    direction = None
    if chg is not None:
        direction = "up_pressure" if float(chg) >= 0 else "down_pressure"

    vol = _vol_from_bars(list(bars.get("bars") or []))
    heat = aware.get("score")
    # Finnhub company sentiment is typically -1..1 → map to 0–100 tone pressure
    raw_sent = news.get("sentiment")
    tone: float | None = None
    if raw_sent is not None:
        try:
            tone = _clamp((float(raw_sent) + 1.0) / 2.0 * 100.0)
        except (TypeError, ValueError):
            tone = None

    inputs = [
        {
            "id": "dir_pressure",
            "label": "Directional pressure",
            "value": round(dir_score, 1) if dir_score is not None else None,
            "weight": 0.35,
            "available": dir_score is not None,
            "detail": f"change_pct={chg}" if chg is not None else "Quote change unavailable",
        },
        {
            "id": "vol_pressure",
            "label": "Volatility pressure",
            "value": round(vol, 1) if vol is not None else None,
            "weight": 0.30,
            "available": vol is not None,
            "detail": "1M bar high-low / mid proxy",
        },
        {
            "id": "aware_heat",
            "label": "Awareness heat",
            "value": float(heat) if heat is not None else None,
            "weight": 0.25,
            "available": heat is not None,
            "detail": f"heat={aware.get('heat')}",
        },
        {
            "id": "news_tone",
            "label": "Headline tone",
            "value": round(tone, 1) if tone is not None else None,
            "weight": 0.10,
            "available": tone is not None,
            "detail": (
                f"Finnhub sentiment={raw_sent}"
                if raw_sent is not None
                else "Finnhub sentiment when present on NEWS path"
            ),
        },
    ]
    metric, confidence = _ensemble(inputs)
    heat_lbl = aware.get("heat") or "Quiet"
    dir_word = "up-pressure" if direction == "up_pressure" else ("down-pressure" if direction == "down_pressure" else "pressure")
    vol_word = "vol elevated" if (vol or 0) >= 55 else "vol moderate" if (vol or 0) >= 30 else "vol quiet"
    summary = (
        f"Short-horizon {dir_word} {metric:.0f}% · {vol_word} · awareness heat {heat_lbl}"
    )
    return {
        "context": "equity",
        "subject": ticker,
        "metric_kind": "pressure",
        "metric_pct": round(metric, 1),
        "confidence_pct": round(confidence, 1),
        "direction": direction,
        "summary": summary,
        "inputs": inputs,
        "methodology": _EQUITY_WEIGHTS,
        "disclaimer": DISCLAIMER,
        "_providers": [
            (quote.get("meta") or {}).get("provider"),
            (bars.get("meta") or {}).get("provider"),
            (aware.get("meta") or {}).get("provider"),
            (news.get("meta") or {}).get("provider"),
        ],
    }


async def _category_threat(
    settings: Settings,
    cache: SQLiteTTLCache,
    context: str,
    subject: str,
) -> dict[str, Any]:
    risk = await risk_svc.get_risk(settings, cache, None)
    haz = await hazards_svc.get_hazards(settings, cache)
    aware = await aware_svc.get_aware(settings, cache, None, subject)
    events = list(risk.get("events") or [])

    if context == "natural":
        weights = _NATURAL_WEIGHTS
        kind = "disruption"
        haz_events = list(haz.get("events") or [])
        haz_hot = sum(
            1
            for e in haz_events
            if str(e.get("severity") or "").lower()
            in ("red", "orange", "extreme", "critical", "high", "4", "5")
        )
        # Log-saturate so a busy USGS day feed does not pin disruption at 100%
        haz_score = _clamp(15.0 * math.log1p(len(haz_events)) + 8.0 * math.log1p(haz_hot))
        nat = [e for e in events if "NATURAL" in (e.get("category") or [])]
        risk_score = _clamp(16.0 * math.log1p(len(nat)))
        heat = float(aware.get("score") or 0)
        inputs = [
            {
                "id": "haz_sev",
                "label": "HAZ severity density",
                "value": round(haz_score, 1),
                "weight": 0.45,
                "available": bool(haz_events),
                "detail": f"{len(haz_events)} events · {haz_hot} elevated",
            },
            {
                "id": "risk_nat",
                "label": "NATURAL RISK overlays",
                "value": round(risk_score, 1),
                "weight": 0.30,
                "available": bool(nat),
                "detail": f"{len(nat)} NATURAL RISK events",
            },
            {
                "id": "aware_heat",
                "label": "Awareness heat",
                "value": heat,
                "weight": 0.25,
                "available": True,
                "detail": f"heat={aware.get('heat')}",
            },
        ]
        metric, confidence = _ensemble(inputs)
        beta = "High" if metric >= 60 else "Moderate" if metric >= 35 else "Low"
        summary = (
            f"Disruption severity {metric:.0f}% · energy/shipping beta {beta} · duration uncertain"
        )
    elif context == "maritime":
        weights = _MARITIME_WEIGHTS
        kind = "friction"
        # Reuse AWARE AIS input if present
        ais_in = next((i for i in (aware.get("inputs") or []) if i.get("id") == "ais_congestion"), None)
        ais_score = float(ais_in["value"]) if ais_in and ais_in.get("value") is not None else None
        mar = [e for e in events if "MARITIME" in (e.get("category") or [])]
        routes = sorted({r for e in mar for r in (e.get("routes_hint") or [])})
        risk_score = _clamp(len(mar) * 12.0 + len(routes) * 5.0)
        heat = float(aware.get("score") or 0)
        inputs = [
            {
                "id": "ais_density",
                "label": "AIS density",
                "value": round(ais_score, 1) if ais_score is not None else None,
                "weight": 0.45,
                "available": ais_score is not None,
                "detail": (ais_in or {}).get("detail") or "AIS congestion proxy",
            },
            {
                "id": "risk_mar",
                "label": "MARITIME RISK",
                "value": round(risk_score, 1),
                "weight": 0.30,
                "available": bool(mar) or bool(routes),
                "detail": f"{len(mar)} events · routes={','.join(routes[:4]) or '—'}",
            },
            {
                "id": "aware_heat",
                "label": "Awareness heat",
                "value": heat,
                "weight": 0.25,
                "available": True,
                "detail": f"heat={aware.get('heat')}",
            },
        ]
        metric, confidence = _ensemble(inputs)
        route = routes[0] if routes else "chokepoint"
        arrow = "↑" if metric >= 50 else "→"
        summary = f"Transit friction {metric:.0f}% · {route} density {arrow}"
    elif context == "geopolitical":
        weights = _GEO_WEIGHTS
        kind = "stress"
        geo = [e for e in events if "GEOPOLITICAL" in (e.get("category") or [])]
        geo_score = _clamp(len(geo) * 12.0)
        heat = float(aware.get("score") or 0)
        haz_events = list(haz.get("events") or [])
        spill = sum(
            1
            for e in haz_events
            if "human" in str(e.get("summary") or "").lower()
            or "conflict" in str(e.get("category") or "").lower()
        )
        spill_score = _clamp(spill * 15.0)
        inputs = [
            {
                "id": "geo_events",
                "label": "Geopolitical event density",
                "value": round(geo_score, 1),
                "weight": 0.40,
                "available": bool(geo),
                "detail": f"{len(geo)} GEO RISK events",
            },
            {
                "id": "aware_heat",
                "label": "Awareness heat",
                "value": heat,
                "weight": 0.35,
                "available": True,
                "detail": f"heat={aware.get('heat')}",
            },
            {
                "id": "haz_spill",
                "label": "Spillover HAZ tags",
                "value": round(spill_score, 1),
                "weight": 0.25,
                "available": spill > 0,
                "detail": f"{spill} conflict-adjacent HAZ tags",
            },
        ]
        metric, confidence = _ensemble(inputs)
        summary = f"Cross-asset stress {metric:.0f}% · FX/energy watch"
    else:  # weather
        weights = _WX_WEIGHTS
        kind = "sensitivity"
        wx = await weather_svc.get_weather(settings, cache, None, None)
        alerts = list((wx.get("alerts") or []))
        alert_score = _clamp(len(alerts) * 20.0)
        wxe = [e for e in events if "WEATHER" in (e.get("category") or [])]
        risk_score = _clamp(len(wxe) * 12.0)
        heat = float(aware.get("score") or 0)
        inputs = [
            {
                "id": "wx_alerts",
                "label": "Weather alerts",
                "value": round(alert_score, 1),
                "weight": 0.40,
                "available": True,
                "detail": f"{len(alerts)} alerts · {(wx.get('meta') or {}).get('provider')}",
            },
            {
                "id": "risk_wx",
                "label": "WEATHER RISK",
                "value": round(risk_score, 1),
                "weight": 0.35,
                "available": bool(wxe),
                "detail": f"{len(wxe)} WEATHER RISK events",
            },
            {
                "id": "aware_heat",
                "label": "Awareness heat",
                "value": heat,
                "weight": 0.25,
                "available": True,
                "detail": f"heat={aware.get('heat')}",
            },
        ]
        metric, confidence = _ensemble(inputs)
        summary = f"Crop/energy sensitivity {metric:.0f}%"

    return {
        "context": context,
        "subject": subject,
        "metric_kind": kind,
        "metric_pct": round(metric, 1),
        "confidence_pct": round(confidence, 1),
        "direction": None,
        "summary": summary,
        "inputs": inputs,
        "methodology": weights,
        "disclaimer": DISCLAIMER,
        "_providers": [
            (risk.get("meta") or {}).get("provider"),
            (haz.get("meta") or {}).get("provider"),
            (aware.get("meta") or {}).get("provider"),
        ],
    }


_VALID_CTX = {"equity", "natural", "maritime", "geopolitical", "weather"}


async def get_threat(
    settings: Settings,
    cache: SQLiteTTLCache,
    *,
    context: str | None = None,
    ticker: str | None = None,
    subject: str | None = None,
) -> dict[str, Any]:
    ctx = (context or "").strip().lower()
    sym = (ticker or "").strip().upper() or None
    subj = (subject or "").strip() or sym or "MARKETS"

    if not ctx:
        ctx = "equity" if sym else "geopolitical"
    if ctx not in _VALID_CTX:
        ctx = "equity" if sym else "geopolitical"

    cache_key = f"threat:{ctx}:{(sym or subj).upper()}"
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

    if ctx == "equity":
        if not sym:
            sym = "AAPL"
        body = await _equity(settings, cache, sym)
    else:
        body = await _category_threat(settings, cache, ctx, subj)

    providers = [p for p in (body.pop("_providers", []) or []) if p]
    provider = join_providers(*providers, limit=5) or "threat"
    payload = {k: v for k, v in body.items()}
    fetched_at = cache.set(cache_key, payload, settings.ttl_threat, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode="LIVE",
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_threat,
        detail="THREAT ensemble · research heuristic (not a forecast)",
    )
    return out
