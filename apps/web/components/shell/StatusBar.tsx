"use client";

import { useEffect, useState } from "react";
import { API_URL, fetchProviderStatus, wsQuotesUrl } from "@/lib/api";
import { useShell } from "./ShellContext";
import { clearLayout } from "@/components/dock/layoutPersistence";

export function TopStrip() {
  const {
    activeTicker,
    streamHealth,
    setStreamHealth,
    providerStatus,
    setProviderStatus,
    lastCacheHit,
    lastProvider,
    watchlist,
  } = useShell();
  const [clock, setClock] = useState<string>("--:--:--");

  useEffect(() => {
    const tick = () => setClock(new Date().toISOString().slice(11, 19));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const status = await fetchProviderStatus();
        if (!cancelled) {
          setProviderStatus(status);
          if (status.stream_mode === "STUB") setStreamHealth("STUB");
        }
      } catch {
        if (!cancelled) setProviderStatus(null);
      }
    };
    void load();
    const id = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [setProviderStatus, setStreamHealth]);

  useEffect(() => {
    if (providerStatus?.stream_mode === "STUB") {
      setStreamHealth("STUB");
      return;
    }
    const tickers = watchlist.slice(0, 8);
    if (!tickers.length) return;

    let ws: WebSocket | null = null;
    let closed = false;

    try {
      ws = new WebSocket(wsQuotesUrl(tickers));
      ws.onopen = () => {
        if (!closed) setStreamHealth("LIVE");
      };
      ws.onerror = () => {
        if (!closed) setStreamHealth("POLL");
      };
      ws.onclose = () => {
        if (!closed) setStreamHealth("POLL");
      };
    } catch {
      setStreamHealth("POLL");
    }

    return () => {
      closed = true;
      ws?.close();
    };
  }, [watchlist, providerStatus?.stream_mode, setStreamHealth]);

  const readyProviders =
    providerStatus?.providers.filter((p) => p.status === "ready" || p.status === "budget") ?? [];
  const stubCount = providerStatus?.providers.filter((p) => p.status === "stub").length ?? 0;

  const streamTone =
    streamHealth === "LIVE"
      ? "var(--semantic-up)"
      : streamHealth === "STUB"
        ? "var(--semantic-down)"
        : "var(--accent-amber)";

  return (
    <header
      className="flex items-center justify-between gap-3 px-3 py-1.5 border-b text-xs font-mono shrink-0"
      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-panel)" }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="tracking-[0.22em] text-[var(--accent-amber)] font-semibold shrink-0">
          C.A.S.T.L.E.
        </span>
        <span className="text-[var(--text-muted)] shrink-0">PHASE 8</span>
        <span className="text-[var(--accent-amber)] tracking-wider truncate" title="Active ticker">
          {activeTicker}
        </span>
        <nav className="hidden sm:flex items-center gap-1 text-[var(--text-muted)]">
          {[
            "DES",
            "GP",
            "FA",
            "NEWS",
            "WL",
            "MACRO",
            "HAZ",
            "WX",
            "AIS",
            "AIR",
            "CRYPTO",
            "EQS",
            "COMP",
            "PORT",
            "GEO",
            "RISK",
          ].map((m) => (
            <span key={m} className="px-1">
              {m}
            </span>
          ))}
        </nav>
      </div>
      <div className="flex items-center gap-3 text-[var(--text-muted)] tabular shrink-0">
        <span style={{ color: streamTone }}>WS·{streamHealth}</span>
        <span>{lastCacheHit ? "CACHE●" : "CACHE○"}</span>
        <span className="hidden md:inline">{lastProvider ? lastProvider.toUpperCase() : "—"}</span>
        <span className="hidden lg:inline">
          {readyProviders.length}rdy/{stubCount}stub
        </span>
        <span>{clock}Z</span>
      </div>
    </header>
  );
}

export function BottomStrip() {
  const { openCmd } = useShell();

  return (
    <footer
      className="flex items-center justify-between gap-3 px-3 py-1 border-t text-[11px] font-mono shrink-0"
      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-panel)" }}
    >
      <div className="flex items-center gap-3 text-[var(--text-muted)] min-w-0">
        <button
          type="button"
          onClick={openCmd}
          className="text-[var(--accent-amber)] hover:underline"
        >
          / CMD
        </button>
        <span className="truncate">
          Personal · free-tier / delayed · API {API_URL.replace(/^https?:\/\//, "")}
        </span>
      </div>
      <button
        type="button"
        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        onClick={() => {
          clearLayout();
          window.location.reload();
        }}
        title="Reset dock layout"
      >
        RESET LAYOUT
      </button>
    </footer>
  );
}
