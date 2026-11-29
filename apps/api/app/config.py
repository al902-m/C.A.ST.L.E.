from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


def _candidate_env_files() -> tuple[str, ...]:
    """Resolve .env paths: CASTLE_ENV_FILE / userData first, then monorepo roots.

    Packaged Windows installs write secrets only under Electron userData — never
    inside the installer tree. Process env still wins over file values.
    """
    import os

    files: list[str] = []
    explicit = (os.environ.get("CASTLE_ENV_FILE") or "").strip()
    if explicit:
        files.append(str(Path(explicit).expanduser().resolve()))
    user_data = (os.environ.get("CASTLE_USER_DATA") or "").strip()
    if user_data:
        files.append(str((Path(user_data) / ".env").resolve()))

    here = Path(__file__).resolve()
    roots = [
        Path.cwd(),
        here.parents[2],  # apps/
        here.parents[3],  # repo root (…/apps/api/app/config.py)
    ]
    for root in roots:
        for name in (".env", "apps/api/.env"):
            path = (root / name).resolve()
            if path.is_file() and str(path) not in files:
                files.append(str(path))
    # Keep relative fallbacks for local UX even if missing (pydantic ignores absent files)
    files.extend([".env", "apps/api/.env"])
    return tuple(dict.fromkeys(files))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_candidate_env_files(),
        env_file_encoding="utf-8",
        extra="ignore",
        # OS / Compose-injected env vars override any .env file values
        env_ignore_empty=True,
    )

    alpaca_api_key: str = ""
    alpaca_api_secret: str = ""
    fmp_api_key: str = ""
    finnhub_api_key: str = ""
    fred_api_key: str = ""
    sec_user_agent: str = "C.A.S.T.L.E. Personal contact@example.com"
    twelvedata_api_key: str = ""
    openfigi_api_key: str = ""
    # Phase 5 — AIS primary (never log/print value)
    aisstream_api_key: str = ""

    cache_db_path: str = "data/cache/castle.db"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "http://localhost:3000"
    fmp_daily_budget: int = 250

    # TTL defaults (seconds) from plan §4.3 + Phase 5 namespaces
    ttl_quote: int = 30
    ttl_bars_intraday: int = 120
    ttl_bars_daily: int = 21600
    ttl_fundamentals: int = 86400
    ttl_news: int = 600
    ttl_macro: int = 21600
    ttl_figi: int = 604800
    ttl_hazards: int = 600
    ttl_weather: int = 900
    ttl_ais: int = 60
    ttl_air: int = 30
    ttl_crypto: int = 60
    ttl_screener: int = 21600  # 6h — EQS; protect FMP 250/day
    ttl_peers: int = 86400  # 24h — COMP peer lists
    ttl_risk: int = 600  # Phase 8 overlap / GEO
    ttl_social: int = 600  # Phase 11 SOC / RSS / public RSS
    ttl_aware: int = 300  # Phase 11 awareness heat
    ttl_threat: int = 120  # Phase 11 threat ensemble (short; uses cache)
    ttl_markets: int = 300  # EXCH / IDX / FX delayed boards
    ttl_orderbook: int = 20  # OB / BOOK tape + thin book

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def alpaca_configured(self) -> bool:
        return bool(self.alpaca_api_key and self.alpaca_api_secret)

    @property
    def fmp_configured(self) -> bool:
        return bool(self.fmp_api_key)

    @property
    def finnhub_configured(self) -> bool:
        return bool(self.finnhub_api_key)

    @property
    def fred_configured(self) -> bool:
        return bool(self.fred_api_key)

    @property
    def twelvedata_configured(self) -> bool:
        return bool(self.twelvedata_api_key)

    @property
    def openfigi_configured(self) -> bool:
        return bool(self.openfigi_api_key)

    @property
    def aisstream_configured(self) -> bool:
        return bool(self.aisstream_api_key)

    def ensure_cache_dir(self) -> Path:
        path = Path(self.cache_db_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
