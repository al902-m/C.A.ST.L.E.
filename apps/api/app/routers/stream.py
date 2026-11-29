from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from fastapi.exceptions import HTTPException

from app.config import get_settings
from app.deps import get_cache
from app.middleware_loopback import is_loopback_host, loopback_enforced
from app.providers.base import utcnow_iso
from app.services import quotes as quotes_svc
from app.validation import (
    MAX_WS_MESSAGE_BYTES,
    MAX_WS_TICKERS,
    WS_IDLE_TIMEOUT_SEC,
    parse_ticker_list,
    require_ticker,
)

router = APIRouter(tags=["stream"])


@router.websocket("/v1/stream/quotes")
async def stream_quotes(
    websocket: WebSocket,
    tickers: str = Query("AAPL", description="Comma-separated tickers", max_length=800),
) -> None:
    """Quote fan-out stub.

    When Alpaca keys are present, polls REST as a Phase-2 stand-in for the
    upstream IEX WS multiplex (full upstream WS can land after Al confirms backend).
    Without keys, emits STUB/POLL frames so the shell can wire later.
    """
    if loopback_enforced():
        client = websocket.client.host if websocket.client else None
        if not is_loopback_host(client):
            await websocket.close(code=1008)
            return

    try:
        symbols = parse_ticker_list(tickers)
    except HTTPException:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    settings = get_settings()
    cache = get_cache()
    mode = "POLL" if settings.alpaca_configured else "STUB"
    try:
        await websocket.send_json(
            {
                "type": "hello",
                "mode": mode,
                "tickers": symbols,
                "ts": utcnow_iso(),
                "detail": (
                    "Polling Alpaca REST as WS stand-in"
                    if settings.alpaca_configured
                    else "No Alpaca keys — emitting stub quote frames"
                ),
            }
        )
        while True:
            frames: list[dict[str, Any]] = []
            for sym in symbols:
                q = await quotes_svc.get_quote(settings, cache, sym)
                frames.append(
                    {
                        "type": "quote",
                        "ticker": sym,
                        "last": q.get("last"),
                        "change_pct": q.get("change_pct"),
                        "mode": q.get("meta", {}).get("mode", mode),
                        "provider": q.get("meta", {}).get("provider"),
                        "ts": utcnow_iso(),
                    }
                )
            await websocket.send_text(json.dumps({"type": "batch", "quotes": frames}))
            # listen for client ping / resubscribe lightly
            try:
                msg = await asyncio.wait_for(
                    websocket.receive_text(), timeout=WS_IDLE_TIMEOUT_SEC
                )
                if len(msg.encode("utf-8", errors="ignore")) > MAX_WS_MESSAGE_BYTES:
                    continue
                if msg.startswith("{"):
                    data = json.loads(msg)
                    if data.get("type") == "subscribe" and data.get("tickers"):
                        raw_list = data["tickers"]
                        if not isinstance(raw_list, list):
                            continue
                        if len(raw_list) > MAX_WS_TICKERS:
                            continue
                        next_syms: list[str] = []
                        seen: set[str] = set()
                        for item in raw_list:
                            try:
                                sym = require_ticker(str(item))
                            except HTTPException:
                                continue
                            if sym in seen:
                                continue
                            seen.add(sym)
                            next_syms.append(sym)
                        if next_syms:
                            symbols = next_syms
            except asyncio.TimeoutError:
                # Idle: keep polling quotes (desktop fan-out)
                pass
            except json.JSONDecodeError:
                pass
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await websocket.close()
        except Exception:
            pass
