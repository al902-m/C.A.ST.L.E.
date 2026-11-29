"""NASA FIRMS — active fire / thermal anomaly detections (HAZ). Free MAP_KEY."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import Settings
from app.providers.base import ProviderResult

# VIIRS SNPP NRT world, 1-day window — keep payload small for desk HAZ
# https://firms.modaps.eosdis.nasa.gov/api/area/
_AREA_TMPL = (
    "https://firms.modaps.eosdis.nasa.gov/api/area/csv/"
    "{map_key}/VIIRS_SNPP_NRT/world/1"
)


def _cluster_fires(rows: list[dict[str, str]], limit: int = 40) -> list[dict[str, Any]]:
    """Coarse 2° grid cluster so HAZ list stays legible (not raw pixel dump)."""
    buckets: dict[tuple[int, int], list[dict[str, str]]] = {}
    for row in rows:
        try:
            lat = float(row.get("latitude") or row.get("Latitude") or "")
            lon = float(row.get("longitude") or row.get("Longitude") or "")
        except ValueError:
            continue
        key = (int(lat // 2), int(lon // 2))
        buckets.setdefault(key, []).append(row)

    events: list[dict[str, Any]] = []
    # Prefer denser cells first
    ranked = sorted(buckets.items(), key=lambda kv: len(kv[1]), reverse=True)
    for (la_i, lo_i), cell in ranked[:limit]:
        lats = [float(r.get("latitude") or r.get("Latitude") or 0) for r in cell]
        lons = [float(r.get("longitude") or r.get("Longitude") or 0) for r in cell]
        lat = sum(lats) / len(lats)
        lon = sum(lons) / len(lons)
        # brightest / most confident sample for severity hint
        confs = []
        for r in cell:
            c = r.get("confidence") or r.get("Confidence") or ""
            try:
                confs.append(float(c))
            except ValueError:
                if str(c).lower() in ("high", "h"):
                    confs.append(90.0)
                elif str(c).lower() in ("nominal", "n"):
                    confs.append(50.0)
        conf_avg = sum(confs) / len(confs) if confs else None
        dates = [r.get("acq_date") or r.get("acq_datetime") or "" for r in cell]
        dates = [d for d in dates if d]
        occurred = None
        if dates:
            # Prefer ISO-ish; else date-only
            d0 = sorted(dates)[-1]
            if "T" in d0:
                occurred = d0 if d0.endswith("Z") else f"{d0}Z"
            else:
                occurred = f"{d0}T00:00:00Z"
        n = len(cell)
        sev = "ELEVATED" if n >= 25 or (conf_avg and conf_avg >= 80) else "WATCH"
        events.append(
            {
                "id": f"firms-{la_i}-{lo_i}-{n}",
                "source": "firms",
                "category": "wildfire",
                "title": f"Thermal cluster · n={n} · VIIRS SNPP",
                "severity": sev if conf_avg is None else f"{sev} · conf~{conf_avg:.0f}",
                "lat": lat,
                "lon": lon,
                "occurred_at": occurred,
                "url": "https://firms.modaps.eosdis.nasa.gov/map/",
                "summary": (
                    "Satellite thermal anomaly cluster — wildfire / industrial / "
                    "ag burning ambiguous until cross-checked"
                ),
            }
        )
    return events


async def fetch_fires(settings: Settings, *, limit: int = 40) -> ProviderResult:
    key = (settings.nasa_firms_map_key or "").strip()
    if not key:
        return ProviderResult(
            data={"events": []},
            provider="firms",
            mode="UNAVAILABLE",
            detail="NASA_FIRMS_MAP_KEY missing — request free MAP_KEY at firms.modaps.eosdis.nasa.gov",
        )

    url = _AREA_TMPL.format(map_key=key)
    try:
        async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
            resp = await client.get(url)
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"events": []},
            provider="firms",
            mode="UNAVAILABLE",
            detail=f"FIRMS {type(exc).__name__}",
        )

    if resp.status_code >= 400:
        return ProviderResult(
            data={"events": []},
            provider="firms",
            mode="UNAVAILABLE",
            detail=f"FIRMS HTTP {resp.status_code}",
        )

    text = resp.text or ""
    if "Invalid" in text[:200] or "MAP_KEY" in text[:200] and "latitude" not in text[:400].lower():
        return ProviderResult(
            data={"events": []},
            provider="firms",
            mode="UNAVAILABLE",
            detail="FIRMS rejected MAP_KEY or empty body",
        )

    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)
    if not rows:
        return ProviderResult(
            data={"events": []},
            provider="firms",
            mode="DELAYED",
            detail="FIRMS CSV empty for world/1d window",
        )

    events = _cluster_fires(rows, limit=limit)
    return ProviderResult(
        data={"events": events},
        provider="firms",
        mode="LIVE",
        detail=f"NASA FIRMS VIIRS SNPP · {len(rows)} detections → {len(events)} clusters",
        extras={"fetched_at": datetime.now(timezone.utc).isoformat()},
    )
