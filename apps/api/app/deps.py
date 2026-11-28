from __future__ import annotations

from functools import lru_cache

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings, get_settings


@lru_cache
def get_cache() -> SQLiteTTLCache:
    settings = get_settings()
    settings.ensure_cache_dir()
    return SQLiteTTLCache(settings.cache_db_path)


def settings_dep() -> Settings:
    return get_settings()
