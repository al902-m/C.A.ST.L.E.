from __future__ import annotations

from typing import Any

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings
from app.providers import coingecko, okx
from app.providers.base import meta_dict


async def get_crypto(
    settings: Settings,
    cache: SQLiteTTLCache,
    ids_raw: str | None = None,
) -> dict[str, Any]:
    ids = [p.strip().lower() for p in (ids_raw or "").split(",") if p.strip()] or None
    key = f"crypto:spot:{','.join(ids) if ids else 'default'}"
    hit = cache.get(key)
    if hit:
        payload = dict(hit["payload"])
        payload["meta"] = meta_dict(
            provider=hit.get("provider") or "cache",
            mode="CACHE",
            cached=True,
            fetched_at=hit["fetched_at"],
            ttl_seconds=hit["ttl_seconds"],
            detail="SQLite TTL cache hit (crypto namespace)",
        )
        return payload

    result = await coingecko.fetch_spot(ids)
    if result.mode == "UNAVAILABLE" or not (result.data.get("quotes") or []):
        fallback = await okx.fetch_spot(ids)
        if fallback.mode != "UNAVAILABLE" and (fallback.data.get("quotes") or []):
            detail = f"{result.detail}; fallback {fallback.detail}"
            result = fallback
            result.detail = detail

    payload = {"quotes": result.data.get("quotes") or []}
    fetched_at = cache.set(key, payload, settings.ttl_crypto, provider=result.provider)
    return {
        **payload,
        "meta": meta_dict(
            provider=result.provider,
            mode=result.mode,
            cached=False,
            fetched_at=fetched_at,
            ttl_seconds=settings.ttl_crypto,
            detail=result.detail,
        ),
    }
