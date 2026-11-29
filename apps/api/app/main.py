from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.deps import get_cache
from app.routers import (
    air,
    ais,
    aware,
    bars,
    compare,
    crypto,
    fundamentals,
    hazards,
    health,
    macro,
    markets,
    net,
    news,
    orderbook,
    providers,
    quotes,
    risk,
    screener,
    social,
    stream,
    symbols,
    threat,
    weather,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Re-read env on each process start (uvicorn workers / Compose restarts)
    get_settings.cache_clear()
    settings = get_settings()
    settings.ensure_cache_dir()
    get_cache()  # init SQLite schema
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="C.A.S.T.L.E. API",
        description="Personal financial workstation backend (Phase 1–12)",
        version="0.12.9",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router)
    app.include_router(quotes.router)
    app.include_router(bars.router)
    app.include_router(fundamentals.router)
    app.include_router(news.router)
    app.include_router(macro.router)
    app.include_router(markets.router)
    app.include_router(orderbook.router)
    app.include_router(hazards.router)
    app.include_router(weather.router)
    app.include_router(ais.router)
    app.include_router(air.router)
    app.include_router(crypto.router)
    app.include_router(screener.router)
    app.include_router(symbols.router)
    app.include_router(compare.router)
    app.include_router(risk.router)
    app.include_router(net.router)
    app.include_router(social.router)
    app.include_router(aware.router)
    app.include_router(threat.router)
    app.include_router(providers.router)
    app.include_router(stream.router)
    return app


app = create_app()
