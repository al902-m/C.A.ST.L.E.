from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Literal

DataMode = Literal["LIVE", "DELAYED", "POLL", "CACHE", "STUB", "UNAVAILABLE"]


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class ProviderResult:
    data: dict[str, Any]
    provider: str
    mode: DataMode
    detail: str | None = None
    extras: dict[str, Any] = field(default_factory=dict)


def meta_dict(
    *,
    provider: str,
    mode: DataMode,
    cached: bool,
    fetched_at: str | None,
    ttl_seconds: int | None,
    detail: str | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "provider": provider,
        "mode": mode,
        "cached": cached,
        "fetched_at": fetched_at,
        "ttl_seconds": ttl_seconds,
    }
    if detail:
        out["detail"] = detail
    return out
