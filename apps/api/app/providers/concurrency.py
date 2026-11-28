"""Phase 12 — limit concurrent upstream provider fetches (Intel-friendly).

Desktop injects CASTLE_FETCH_CONCURRENCY from the hardware Performance profile.
Default stays permissive for Docker / bare API without Electron.
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import Awaitable, Coroutine
from typing import Any, TypeVar

T = TypeVar("T")

_sem: asyncio.Semaphore | None = None


def fetch_concurrency() -> int:
    raw = (os.environ.get("CASTLE_FETCH_CONCURRENCY") or "").strip()
    try:
        n = int(raw) if raw else 6
    except ValueError:
        n = 6
    return max(1, min(n, 32))


def get_fetch_semaphore() -> asyncio.Semaphore:
    global _sem
    if _sem is None:
        _sem = asyncio.Semaphore(fetch_concurrency())
    return _sem


async def limited(coro: Awaitable[T] | Coroutine[Any, Any, T]) -> T:
    """Run an upstream fetch under the global concurrency semaphore."""
    async with get_fetch_semaphore():
        return await coro
