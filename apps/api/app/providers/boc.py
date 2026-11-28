from __future__ import annotations

import httpx

from app.providers.base import ProviderResult

# Bank of Canada Valet — keyless CAD rates / FX
VALET = "https://www.bankofcanada.ca/valet"


async def fetch_series(series_id: str) -> ProviderResult | None:
    """Fetch a BoC Valet series (e.g. FXUSDCAD, V122530)."""
    sid = series_id
    async with httpx.AsyncClient(timeout=25.0) as client:
        resp = await client.get(f"{VALET}/observations/{sid}/json", params={"recent": 120})
        if resp.status_code >= 400:
            return None
        body = resp.json()
        series_meta = (body.get("seriesDetails") or {})
        observations = body.get("observations") or []
        points = []
        for row in observations:
            cell = row.get(sid) or {}
            val = cell.get("v")
            points.append(
                {
                    "date": row.get("d"),
                    "value": None if val in (None, "") else float(val),
                }
            )
        return ProviderResult(
            data={
                "series_id": sid,
                "title": series_meta.get("label") or sid,
                "units": series_meta.get("unit") or series_meta.get("dimension"),
                "frequency": None,
                "points": points,
            },
            provider="boc",
            mode="LIVE",
            detail="Bank of Canada Valet (keyless)",
        )


def looks_like_boc(series_id: str) -> bool:
    s = series_id.upper()
    return s.startswith("FX") or s.startswith("V") or s in {"FXUSDCAD", "FXEURCAD"}
