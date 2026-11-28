from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.deps import get_cache
from app.routers import bars, fundamentals, health, macro, news, providers, quotes, stream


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
        description="Personal financial workstation backend (Phase 1–2)",
        version="0.2.0",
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
    app.include_router(providers.router)
    app.include_router(stream.router)
    return app


app = create_app()
