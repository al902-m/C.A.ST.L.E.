from __future__ import annotations

from app.cache.sqlite_cache import SQLiteTTLCache
from app.config import Settings


class FmpBudget:
    PROVIDER = "fmp"

    def __init__(self, cache: SQLiteTTLCache, settings: Settings) -> None:
        self.cache = cache
        self.settings = settings

    @property
    def used(self) -> int:
        return self.cache.budget_used(self.PROVIDER)

    @property
    def remaining(self) -> int:
        return max(0, self.settings.fmp_daily_budget - self.used)

    def can_call(self) -> bool:
        return self.remaining > 0

    def record(self, amount: int = 1) -> int:
        return self.cache.budget_increment(self.PROVIDER, amount)
