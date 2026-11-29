"""Keyless public RSS keyword proxies for Phase 11 SOC.

Uses openly published RSS endpoints only — no login walls, no scraping of
authenticated social timelines. Failures surface as UNAVAILABLE (honest).
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import quote_plus, urlparse

import defusedxml.ElementTree as ET
import httpx

from app.providers.base import ProviderResult

# Google News RSS search is a public feed URL (keyless). Treated as a headline
# proxy, not surveillance. Label provenance clearly in responses.
_GNEWS_HOST = "news.google.com"
_GNEWS_PATH = "/rss/search"

# BBC Business RSS — keyless public feed (market/general fallback)
_BBC_BIZ = "https://feeds.bbci.co.uk/news/business/rss.xml"

_UA = "C.A.S.T.L.E. PersonalResearchBot/0.12 (personal workstation; contact via SEC_USER_AGENT)"


def _strip_html(text: str) -> str:
    return re.sub(r"<[^>]+>", "", text or "").strip()


def _parse_date(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return None


def _item_id(url: str | None, title: str) -> str:
    basis = (url or title).encode("utf-8", errors="ignore")
    # Non-cryptographic stable id for feed items — not used for security.
    return "rss-" + hashlib.sha1(basis, usedforsecurity=False).hexdigest()[:12]


def _gnews_search_url(query: str) -> str:
    """Build Google News RSS URL; refuse anything that leaves news.google.com."""
    q = (query or "markets").strip() or "markets"
    # Cap length — callers already validate search q; belt-and-suspenders here.
    q = q[:80]
    url = (
        f"https://{_GNEWS_HOST}{_GNEWS_PATH}"
        f"?q={quote_plus(q)}&hl=en-US&gl=US&ceid=US:en"
    )
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != _GNEWS_HOST:
        raise ValueError("refusing non-Google-News RSS URL")
    return url


def _parse_rss(xml_text: str, *, vector: str = "rss") -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except (ET.ParseError, ValueError, TypeError):
        return items

    # RSS 2.0 channel/item or Atom entry
    channel_items = root.findall("./channel/item")
    if not channel_items:
        # Atom
        ns = {"a": "http://www.w3.org/2005/Atom"}
        for entry in root.findall("a:entry", ns)[:40]:
            title = _strip_html(entry.findtext("a:title", default="") or "")
            link_el = entry.find("a:link", ns)
            link = (link_el.get("href") if link_el is not None else None) or entry.findtext(
                "a:id", default=""
            )
            published = entry.findtext("a:updated", default="") or entry.findtext(
                "a:published", default=""
            )
            summary = _strip_html(entry.findtext("a:summary", default="") or "")
            if not title:
                continue
            items.append(
                {
                    "id": _item_id(link, title),
                    "headline": title,
                    "source": "atom",
                    "url": link or None,
                    "published_at": _parse_date(published) if published else None,
                    "summary": summary or None,
                    "vector": vector,
                }
            )
        return items

    for node in channel_items[:40]:
        title = _strip_html(node.findtext("title") or "")
        link = (node.findtext("link") or "").strip() or None
        pub = node.findtext("pubDate")
        source_el = node.find("source")
        source = (source_el.text if source_el is not None else None) or "rss"
        desc = _strip_html(node.findtext("description") or "")
        if not title:
            continue
        items.append(
            {
                "id": _item_id(link, title),
                "headline": title,
                "source": source,
                "url": link,
                "published_at": _parse_date(pub),
                "summary": desc[:280] if desc else None,
                "vector": vector,
            }
        )
    return items


async def fetch_keyword_rss(query: str) -> ProviderResult:
    """Search-style public RSS for a ticker or event keyword."""
    q = (query or "markets").strip() or "markets"
    try:
        url = _gnews_search_url(q)
    except ValueError as exc:
        return ProviderResult(
            data={"items": []},
            provider="public_rss",
            mode="UNAVAILABLE",
            detail=f"Public RSS URL refused: {exc}",
        )
    # Short timeout — free upstreams must not stall SOC / AWARE (Al: sluggish = defect)
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
        try:
            resp = await client.get(
                url,
                headers={
                    "User-Agent": _UA,
                    "Accept": "application/rss+xml, application/xml, text/xml, */*",
                },
            )
        except httpx.HTTPError as exc:
            return ProviderResult(
                data={"items": []},
                provider="public_rss",
                mode="UNAVAILABLE",
                detail=f"Public RSS transport error: {exc.__class__.__name__}",
            )
        if resp.status_code >= 400:
            return ProviderResult(
                data={"items": []},
                provider="public_rss",
                mode="UNAVAILABLE",
                detail=f"Public RSS HTTP {resp.status_code}",
            )
        items = _parse_rss(resp.text, vector="rss")
        if not items:
            return ProviderResult(
                data={"items": []},
                provider="public_rss",
                mode="UNAVAILABLE",
                detail="Public RSS returned zero items",
            )
        return ProviderResult(
            data={"items": items, "query": q},
            provider="public_rss",
            mode="LIVE",
            detail=f"Public RSS keyword proxy · {len(items)} items",
        )


async def fetch_bbc_business() -> ProviderResult:
    """Keyless BBC Business RSS when keyword search is empty."""
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
        try:
            resp = await client.get(
                _BBC_BIZ,
                headers={
                    "User-Agent": _UA,
                    "Accept": "application/rss+xml, application/xml, text/xml, */*",
                },
            )
        except httpx.HTTPError as exc:
            return ProviderResult(
                data={"items": []},
                provider="bbc_rss",
                mode="UNAVAILABLE",
                detail=f"BBC RSS transport error: {exc.__class__.__name__}",
            )
        if resp.status_code >= 400:
            return ProviderResult(
                data={"items": []},
                provider="bbc_rss",
                mode="UNAVAILABLE",
                detail=f"BBC RSS HTTP {resp.status_code}",
            )
        items = _parse_rss(resp.text, vector="rss")
        for it in items:
            it["source"] = it.get("source") or "bbc"
        return ProviderResult(
            data={"items": items},
            provider="bbc_rss",
            mode="LIVE" if items else "UNAVAILABLE",
            detail=f"BBC Business public RSS · {len(items)} items",
        )
