from __future__ import annotations

from fastapi import APIRouter

from app.providers.base import utcnow_iso

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "castle-api",
        "product": "C.A.S.T.L.E.",
        "phase": "1-11",
        "ts": utcnow_iso(),
    }
