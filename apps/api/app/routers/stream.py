from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.deps import get_cache
from app.providers.base import utcnow_iso
from app.services import quotes as quotes_svc

router = APIRouter(tags=["stream"])


@router.websocket("/v1/stream/quotes")
async def stream_quotes(
    websocket: WebSocket,
    tickers: str = Query("AAPL", description="Comma-separated tickers"),
) -> None:
    """Quote fan-out stub.

    When Alpaca keys are present, polls REST as a Phase-2 stand-in for the
    upstream IEX WS multiplex (full upstream WS can land after Al confirms backend).
    Without keys, emits STUB/POLL frames so the shell can wire later.
    """
    await websocket.accept()
    settings = get_settings()
    cache = get_cache()
    symbols = [t.strip().upper() for t in tickers.split(",") if t.strip()] or ["AAPL"]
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
                msg = await asyncio.wait_for(websocket.receive_text(), timeout=5.0)
                if msg.startswith("{"):
                    data = json.loads(msg)
                    if data.get("type") == "subscribe" and data.get("tickers"):
                        symbols = [str(t).upper() for t in data["tickers"]]
            except asyncio.TimeoutError:
                pass
    except WebSocketDisconnect:
        return
    except Exception:
        try:
            await websocket.close()
        except Exception:
            pass
