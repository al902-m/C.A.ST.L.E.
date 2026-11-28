from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timezone

from app.config import Settings
from app.providers.base import ProviderResult

WS_URL = "wss://stream.aisstream.io/v0/stream"


def _aisstream_boxes(bbox: tuple[float, float, float, float]) -> list:
    """aisstream expects [[ [lat1,lon1], [lat2,lon2] ]] corner pairs."""
    min_lat, min_lon, max_lat, max_lon = bbox
    return [[[min_lat, min_lon], [max_lat, max_lon]]]


async def fetch_vessels_snapshot(
    settings: Settings,
    bbox: tuple[float, float, float, float],
    *,
    listen_seconds: float = 3.0,
    open_timeout: float = 8.0,
    limit: int = 80,
) -> ProviderResult | None:
    """
    Collect a short aisstream WebSocket snapshot when AISSTREAM_API_KEY is SET.
    Never logs or returns the secret value.

    Desk UX: keep open_timeout + listen budget tight (~11s worst case). Slow
    cloud egress previously sat open_timeout=30 + listen=8 (~38s) and froze AIS.
    Callers should race this with Open Waters HTTP.
    """
    if not settings.aisstream_configured:
        return None

    try:
        import websockets
    except ImportError:
        return ProviderResult(
            data={"vessels": [], "bbox": list(bbox)},
            provider="aisstream",
            mode="UNAVAILABLE",
            detail="websockets package missing",
        )

    vessels_by_mmsi: dict[str, dict] = {}
    try:
        async with websockets.connect(
            WS_URL, open_timeout=open_timeout, close_timeout=3
        ) as ws:
            # API key only in subscription payload — never echo
            sub = {
                "APIKey": settings.aisstream_api_key,
                "BoundingBoxes": _aisstream_boxes(bbox),
                "FilterMessageTypes": ["PositionReport", "ShipStaticData"],
            }
            await ws.send(json.dumps(sub))
            end = time.monotonic() + listen_seconds
            while time.monotonic() < end:
                timeout = max(0.1, end - time.monotonic())
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
                except asyncio.TimeoutError:
                    break
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                mtype = msg.get("MessageType")
                meta = msg.get("MetaData") or {}
                mmsi = str(meta.get("MMSI") or meta.get("mmsi") or "")
                if not mmsi:
                    continue
                entry = vessels_by_mmsi.get(mmsi) or {
                    "mmsi": mmsi,
                    "name": meta.get("ShipName") or meta.get("shipName"),
                    "lat": meta.get("Latitude"),
                    "lon": meta.get("Longitude"),
                    "sog": None,
                    "cog": None,
                    "heading": None,
                    "ship_type": None,
                    "seen_at": datetime.now(timezone.utc).isoformat(),
                }
                if mtype == "PositionReport":
                    pr = (msg.get("Message") or {}).get("PositionReport") or {}
                    entry["sog"] = pr.get("Sog")
                    entry["cog"] = pr.get("Cog")
                    entry["heading"] = pr.get("TrueHeading")
                    if meta.get("Latitude") is not None:
                        entry["lat"] = meta.get("Latitude")
                    if meta.get("Longitude") is not None:
                        entry["lon"] = meta.get("Longitude")
                elif mtype == "ShipStaticData":
                    sd = (msg.get("Message") or {}).get("ShipStaticData") or {}
                    if sd.get("Name"):
                        entry["name"] = str(sd.get("Name")).strip()
                    if sd.get("Type") is not None:
                        entry["ship_type"] = str(sd.get("Type"))
                entry["seen_at"] = datetime.now(timezone.utc).isoformat()
                vessels_by_mmsi[mmsi] = entry
                if len(vessels_by_mmsi) >= limit:
                    break
    except Exception as exc:  # noqa: BLE001 — degrade to fallback; never include key
        return ProviderResult(
            data={"vessels": [], "bbox": list(bbox)},
            provider="aisstream",
            mode="UNAVAILABLE",
            detail=f"aisstream stream failed ({exc.__class__.__name__})",
        )

    vessels = list(vessels_by_mmsi.values())[:limit]
    return ProviderResult(
        data={"vessels": vessels, "bbox": list(bbox)},
        provider="aisstream",
        mode="LIVE" if vessels else "DELAYED",
        detail=f"aisstream WS snapshot · {len(vessels)} vessels ({listen_seconds:.0f}s)",
    )
