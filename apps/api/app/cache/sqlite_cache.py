from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


class SQLiteTTLCache:
    """Simple key/JSON SQLite cache with per-entry TTL."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS cache_entries (
                        key TEXT PRIMARY KEY,
                        payload_json TEXT NOT NULL,
                        fetched_at TEXT NOT NULL,
                        ttl_seconds INTEGER NOT NULL,
                        provider TEXT,
                        http_etag TEXT
                    );
                    CREATE TABLE IF NOT EXISTS rate_budget (
                        day TEXT NOT NULL,
                        provider TEXT NOT NULL,
                        used INTEGER NOT NULL DEFAULT 0,
                        PRIMARY KEY (day, provider)
                    );
                    CREATE TABLE IF NOT EXISTS watchlist (
                        ticker TEXT PRIMARY KEY,
                        added_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS layout_state (
                        id TEXT PRIMARY KEY,
                        payload_json TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS cmd_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        command TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    );
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def get(self, key: str) -> dict[str, Any] | None:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT key, payload_json, fetched_at, ttl_seconds, provider, http_etag "
                    "FROM cache_entries WHERE key = ?",
                    (key,),
                ).fetchone()
                if row is None:
                    return None
                fetched_at = datetime.fromisoformat(row["fetched_at"])
                age = (_utcnow() - fetched_at).total_seconds()
                if age > row["ttl_seconds"]:
                    return None
                return {
                    "key": row["key"],
                    "payload": json.loads(row["payload_json"]),
                    "fetched_at": row["fetched_at"],
                    "ttl_seconds": row["ttl_seconds"],
                    "provider": row["provider"],
                    "http_etag": row["http_etag"],
                    "age_seconds": age,
                }
            finally:
                conn.close()

    def get_stale(self, key: str, *, max_stale_seconds: float | None = None) -> dict[str, Any] | None:
        """Return an expired entry for stale-while-revalidate (desk never blocks on cold upstream)."""
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT key, payload_json, fetched_at, ttl_seconds, provider, http_etag "
                    "FROM cache_entries WHERE key = ?",
                    (key,),
                ).fetchone()
                if row is None:
                    return None
                fetched_at = datetime.fromisoformat(row["fetched_at"])
                age = (_utcnow() - fetched_at).total_seconds()
                ttl = int(row["ttl_seconds"])
                if age <= ttl:
                    # Still fresh — callers should prefer get(); treat as soft hit
                    expired = False
                else:
                    expired = True
                    if max_stale_seconds is not None and age > ttl + max_stale_seconds:
                        return None
                return {
                    "key": row["key"],
                    "payload": json.loads(row["payload_json"]),
                    "fetched_at": row["fetched_at"],
                    "ttl_seconds": ttl,
                    "provider": row["provider"],
                    "http_etag": row["http_etag"],
                    "age_seconds": age,
                    "expired": expired,
                }
            finally:
                conn.close()

    def set(
        self,
        key: str,
        payload: Any,
        ttl_seconds: int,
        provider: str | None = None,
        http_etag: str | None = None,
    ) -> str:
        fetched_at = _iso(_utcnow())
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO cache_entries (key, payload_json, fetched_at, ttl_seconds, provider, http_etag)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET
                        payload_json = excluded.payload_json,
                        fetched_at = excluded.fetched_at,
                        ttl_seconds = excluded.ttl_seconds,
                        provider = excluded.provider,
                        http_etag = excluded.http_etag
                    """,
                    (
                        key,
                        json.dumps(payload),
                        fetched_at,
                        int(ttl_seconds),
                        provider,
                        http_etag,
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        return fetched_at

    def budget_used(self, provider: str, day: str | None = None) -> int:
        day = day or _utcnow().date().isoformat()
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT used FROM rate_budget WHERE day = ? AND provider = ?",
                    (day, provider),
                ).fetchone()
                return int(row["used"]) if row else 0
            finally:
                conn.close()

    def budget_increment(self, provider: str, amount: int = 1) -> int:
        day = _utcnow().date().isoformat()
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO rate_budget (day, provider, used) VALUES (?, ?, ?)
                    ON CONFLICT(day, provider) DO UPDATE SET used = used + excluded.used
                    """,
                    (day, provider, amount),
                )
                conn.commit()
                row = conn.execute(
                    "SELECT used FROM rate_budget WHERE day = ? AND provider = ?",
                    (day, provider),
                ).fetchone()
                return int(row["used"])
            finally:
                conn.close()

    def scan_prefix(self, prefix: str, *, include_expired: bool = False) -> list[dict[str, Any]]:
        """Return non-expired (unless include_expired) cache entries whose key starts with prefix."""
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT key, payload_json, fetched_at, ttl_seconds, provider "
                    "FROM cache_entries WHERE key LIKE ?",
                    (f"{prefix}%",),
                ).fetchall()
                out: list[dict[str, Any]] = []
                for row in rows:
                    fetched_at = datetime.fromisoformat(row["fetched_at"])
                    age = (_utcnow() - fetched_at).total_seconds()
                    if not include_expired and age > row["ttl_seconds"]:
                        continue
                    out.append(
                        {
                            "key": row["key"],
                            "payload": json.loads(row["payload_json"]),
                            "fetched_at": row["fetched_at"],
                            "ttl_seconds": row["ttl_seconds"],
                            "provider": row["provider"],
                            "age_seconds": age,
                        }
                    )
                return out
            finally:
                conn.close()
