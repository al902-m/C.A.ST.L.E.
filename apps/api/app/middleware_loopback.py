"""Reject non-loopback peers when packaged / explicitly enforced.

Desktop binds uvicorn to 127.0.0.1; this is a belt-and-suspenders check if
something remaps the bind. Compose/dev stay open unless CASTLE_ENFORCE_LOOPBACK=1.
"""

from __future__ import annotations

import os

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response


_LOOPBACK = frozenset({"127.0.0.1", "::1", "localhost", "testclient"})


def loopback_enforced() -> bool:
    return (
        os.environ.get("CASTLE_PACKAGED", "").strip() == "1"
        or os.environ.get("CASTLE_ENFORCE_LOOPBACK", "").strip() == "1"
    )


def is_loopback_host(host: str | None) -> bool:
    if not host:
        return False
    h = host.strip().lower()
    if h in _LOOPBACK:
        return True
    # IPv4-mapped IPv6
    if h.startswith("::ffff:") and h.removeprefix("::ffff:") in _LOOPBACK:
        return True
    return False


class LoopbackOnlyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        if loopback_enforced():
            client = request.client.host if request.client else None
            if not is_loopback_host(client):
                return JSONResponse(
                    {"detail": "loopback-only when packaged / CASTLE_ENFORCE_LOOPBACK=1"},
                    status_code=403,
                )
        return await call_next(request)
