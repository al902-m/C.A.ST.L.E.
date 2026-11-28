"""Phase 11 — AWARE heat index from free/open CASTLE vectors."""

from __future__ import annotations

import asyncio
import math
from datetime import datetime, timezone
from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers.base import join_providers, meta_dict
from app.providers.concurrency import limited
from app.services import ais as ais_svc
from app.services import hazards as hazards_svc
from app.services import risk as risk_svc
from app.services import social as social_svc

# Transparent weights (shown in UI via inputs)
_W_NEWS = 0.40
_W_RISK = 0.25
_W_HAZ = 0.20
_W_AIS = 0.15


def _clamp(n: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, n))


def _heat_label(score: float) -> str:
    if score >= 80:
        return "Extreme"
    if score >= 60:
        return "Hot"
    if score >= 35:
        return "Elevated"
    return "Quiet"


def _parse_ts(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except Exception:
        return None


def _news_features(items: list[dict[str, Any]]) -> tuple[float, float, float, list[float]]:
    """Return (burst_score, vel_1h, vel_24h, sparkline buckets)."""
    now = datetime.now(timezone.utc)
    ages_h: list[float] = []
    for it in items:
        ts = _parse_ts(it.get("published_at"))
        if ts is None:
            continue
        ages_h.append(max(0.0, (now - ts.astimezone(timezone.utc)).total_seconds() / 3600.0))

    n = len(items)
    n_1h = sum(1 for a in ages_h if a <= 1.0)
    n_24h = sum(1 for a in ages_h if a <= 24.0)
    # Burst: more headlines → hotter, saturating
    burst = _clamp(25.0 * math.log1p(n) + 8.0 * math.log1p(n_1h))
    vel_1h = float(n_1h)
    vel_24h = float(n_24h)

    # Sparkline: count per 3h bucket over last 24h (8 buckets)
    buckets = [0.0] * 8
    for a in ages_h:
        if a > 24:
            continue
        idx = min(7, int(a // 3))
        # oldest → left: reverse so index 0 is 21–24h ago
        buckets[7 - idx] += 1.0
    return burst, vel_1h, vel_24h, buckets


def _risk_score(events: list[dict[str, Any]], query: str) -> tuple[float, str]:
    q = query.upper()
    if not events:
        return 0.0, "No RISK events in cache"
    matched = 0
    sev_boost = 0.0
    for ev in events:
        blob = " ".join(
            [
                str(ev.get("title") or ""),
                str(ev.get("summary") or ""),
                " ".join(ev.get("assets_hint") or []),
                " ".join(ev.get("routes_hint") or []),
            ]
        ).upper()
        cats = ev.get("category") or []
        hit = (q and q in blob) or any(c in ("GEOPOLITICAL", "NATURAL", "MARITIME", "WEATHER") for c in cats)
        if hit:
            matched += 1
            sev = str(ev.get("severity") or "").lower()
            if sev in ("red", "extreme", "critical", "high"):
                sev_boost += 12
            elif sev in ("orange", "moderate", "medium"):
                sev_boost += 6
    score = _clamp(matched * 8.0 + sev_boost)
    return score, f"{matched} co-occurring RISK events"


def _haz_score(events: list[dict[str, Any]]) -> tuple[float, str]:
    if not events:
        return 0.0, "No HAZ/GDACS events"
    n = len(events)
    hot = 0
    for ev in events[:80]:
        sev = str(ev.get("severity") or "").lower()
        if sev in ("red", "orange", "extreme", "critical", "high", "4", "5"):
            hot += 1
    score = _clamp(n * 1.5 + hot * 6.0)
    return score, f"{n} HAZ events · {hot} elevated severity"


def _ais_score(vessels: list[dict[str, Any]]) -> tuple[float, str]:
    n = len(vessels)
    # Density heuristic vs quiet harbor baseline (~15)
    score = _clamp((n / 15.0) * 40.0)
    return score, f"{n} vessels in default AIS bbox (congestion proxy)"


async def get_aware(
    settings: Settings,
    cache: SQLiteTTLCache,
    ticker: str | None,
    query: str | None = None,
) -> dict[str, Any]:
    sym = (ticker or "").strip().upper() or None
    q = (query or "").strip() or sym or "markets"
    cache_key = f"aware:{(sym or 'MARKET')}:{q.upper()}"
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

    # Prefer cached SOC / RISK / HAZ / AIS — services are themselves cache-first
    soc, risk, haz, ais = await asyncio.gather(
        limited(social_svc.get_social(settings, cache, sym, q)),
        limited(risk_svc.get_risk(settings, cache, None)),
        limited(hazards_svc.get_hazards(settings, cache)),
        limited(ais_svc.get_ais(settings, cache, None)),
    )

    news_score, vel_1h, vel_24h, spark = _news_features(list(soc.get("items") or []))
    risk_score, risk_detail = _risk_score(list(risk.get("events") or []), q)
    haz_score, haz_detail = _haz_score(list(haz.get("events") or []))
    ais_score, ais_detail = _ais_score(list(ais.get("vessels") or []))

    news_ok = bool(soc.get("items")) or any(
        v.get("available") for v in (soc.get("vectors") or []) if v.get("id") in ("finnhub", "rss")
    )
    risk_ok = bool(risk.get("events"))
    haz_ok = bool(haz.get("events"))
    ais_ok = bool(ais.get("vessels")) or (ais.get("meta") or {}).get("mode") not in (None, "UNAVAILABLE")

    inputs = [
        {
            "id": "news_rss",
            "label": "News / RSS burst",
            "value": round(news_score, 1) if news_ok else None,
            "weight": _W_NEWS,
            "available": news_ok,
            "detail": f"{len(soc.get('items') or [])} headlines · v1h={vel_1h:.0f} v24h={vel_24h:.0f}",
        },
        {
            "id": "risk_cooccur",
            "label": "RISK co-occurrence",
            "value": round(risk_score, 1) if risk_ok else None,
            "weight": _W_RISK,
            "available": risk_ok,
            "detail": risk_detail,
        },
        {
            "id": "haz_density",
            "label": "HAZ / GDACS density",
            "value": round(haz_score, 1) if haz_ok else None,
            "weight": _W_HAZ,
            "available": haz_ok,
            "detail": haz_detail,
        },
        {
            "id": "ais_congestion",
            "label": "AIS congestion",
            "value": round(ais_score, 1) if ais_ok else None,
            "weight": _W_AIS,
            "available": bool(ais_ok),
            "detail": ais_detail,
        },
    ]

    avail = [i for i in inputs if i["available"] and i["value"] is not None]
    if avail:
        wsum = sum(float(i["weight"]) for i in avail) or 1.0
        score = _clamp(sum(float(i["value"]) * float(i["weight"]) for i in avail) / wsum)
    else:
        score = 0.0

    heat = _heat_label(score)
    provider = join_providers(
        *((src.get("meta") or {}).get("provider") for src in (soc, risk, haz, ais)),
        limit=5,
    ) or "aware"

    payload: dict[str, Any] = {
        "ticker": sym,
        "query": q,
        "score": round(score, 1),
        "heat": heat,
        "velocity_1h": vel_1h,
        "velocity_24h": vel_24h,
        "sparkline": spark,
        "inputs": inputs,
    }
    fetched_at = cache.set(cache_key, payload, settings.ttl_aware, provider=provider)
    out = dict(payload)
    out["meta"] = meta_dict(
        provider=provider,
        mode="LIVE" if avail else "UNAVAILABLE",
        cached=False,
        fetched_at=fetched_at,
        ttl_seconds=settings.ttl_aware,
        detail=f"AWARE heat {heat} · score={score:.0f} (research desk heuristic)",
    )
    return out
