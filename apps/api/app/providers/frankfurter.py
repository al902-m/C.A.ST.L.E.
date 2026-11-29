"""Frankfurter (ECB reference rates) — keyless FX."""

from __future__ import annotations

from typing import Any

import httpx

from app.providers.base import ProviderResult, utcnow_iso

BASE = "https://api.frankfurter.app"


async def fetch_latest(
    base: str = "USD",
    quotes: list[str] | None = None,
) -> ProviderResult:
    base = (base or "USD").upper()
    params: dict[str, str] = {}
    if quotes:
        params["to"] = ",".join(q.upper() for q in quotes)
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(f"{BASE}/latest", params={"from": base, **params})
            if resp.status_code >= 400:
                return ProviderResult(
                    data={"base": base, "pairs": []},
                    provider="frankfurter",
                    mode="UNAVAILABLE",
                    detail=f"Frankfurter HTTP {resp.status_code}",
                )
            body = resp.json()
            rates = body.get("rates") or {}
            date = body.get("date")
            pairs: list[dict[str, Any]] = []
            for ccy, rate in sorted(rates.items()):
                try:
                    r = float(rate)
                except (TypeError, ValueError):
                    continue
                pairs.append(
                    {
                        "pair": f"{base}{ccy}",
                        "base": base,
                        "quote": ccy,
                        "rate": r,
                        "as_of": date,
                    }
                )
            return ProviderResult(
                data={
                    "base": base,
                    "date": date,
                    "pairs": pairs,
                    "as_of": utcnow_iso(),
                },
                provider="frankfurter",
                mode="DELAYED",
                detail=f"ECB reference via Frankfurter · {len(pairs)} pairs · {date}",
            )
    except httpx.HTTPError as exc:
        return ProviderResult(
            data={"base": base, "pairs": []},
            provider="frankfurter",
            mode="UNAVAILABLE",
            detail=f"Frankfurter {exc.__class__.__name__}",
        )
