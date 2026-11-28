"use client";

import { useEffect, useState } from "react";
import { API_URL, fetchProviderStatus, wsQuotesUrl } from "@/lib/api";
import {
  getAudioPrefs,
  isCastleDesktop,
  setAudioPrefs,
  type AudioPrefs,
} from "@/lib/desktopAudio";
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
    focusPanel,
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
        <span className="text-[var(--text-muted)] shrink-0">PHASE 11</span>
        <span className="text-[var(--accent-amber)] tracking-wider truncate" title="Active ticker">
          {activeTicker}
        </span>
        <nav className="hidden sm:flex items-center gap-1 text-[var(--text-muted)]">
          {(
            [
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
              "SOC",
              "AWARE",
              "THREAT",
            ] as const
          ).map((m) => (
            <button
              key={m}
              type="button"
              className="px-1 hover:text-[var(--accent-amber)]"
              onClick={() => focusPanel(m, activeTicker)}
              title={`Open ${m}`}
            >
              {m}
            </button>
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

function AudioSettingsStrip() {
  const desktop = isCastleDesktop();
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<AudioPrefs | null>(null);

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void getAudioPrefs().then((p) => {
      if (!cancelled) setPrefs(p);
    });
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  if (!desktop) return null;

  const patch = async (next: Partial<AudioPrefs>) => {
    const saved = await setAudioPrefs(next);
    if (saved) setPrefs(saved);
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className="text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
        onClick={() => setOpen((v) => !v)}
        title="Audio settings (userData)"
      >
        {prefs?.masterMute ? "AUDIO·MUTE" : "AUDIO"}
      </button>
      {open && prefs && (
        <div
          className="absolute bottom-full right-0 mb-1 z-40 w-64 p-2 text-[10px] font-mono border shadow-lg"
          style={{
            background: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <div className="text-[var(--accent-amber)] tracking-[0.14em] mb-2">AUDIO · PREFS</div>
          <label className="flex items-center gap-2 py-0.5 cursor-pointer tracking-wide">
            <input
              type="checkbox"
              checked={prefs.masterMute}
              onChange={(e) => void patch({ masterMute: e.target.checked })}
            />
            MASTER MUTE
          </label>
          <label className="flex items-center gap-2 py-0.5 cursor-pointer tracking-wide">
            <input
              type="checkbox"
              checked={prefs.welcomeEnabled}
              onChange={(e) => void patch({ welcomeEnabled: e.target.checked })}
            />
            WELCOME
          </label>
          <label className="flex items-center gap-2 py-0.5 cursor-pointer tracking-wide">
            <input
              type="checkbox"
              checked={prefs.alertsEnabled}
              onChange={(e) => void patch({ alertsEnabled: e.target.checked })}
            />
            ALERTS
          </label>
          <label className="flex items-center gap-2 py-0.5 cursor-pointer tracking-wide">
            <input
              type="checkbox"
              checked={prefs.tickEnabled}
              onChange={(e) => void patch({ tickEnabled: e.target.checked })}
            />
            WL TICK · OPT-IN
          </label>
          <label className="flex items-center gap-2 py-1 cursor-pointer tracking-wide">
            <span className="w-14 text-[var(--text-muted)]">VOLUME</span>
            <input
              type="range"
              min={0}
              max={100}
              value={prefs.volume}
              className="flex-1"
              onChange={(e) => void patch({ volume: Number(e.target.value) })}
            />
            <span className="w-7 tabular text-right">{prefs.volume}</span>
          </label>
          <button
            type="button"
            className="mt-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] tracking-[0.14em]"
            onClick={() => setOpen(false)}
          >
            CLOSE
          </button>
        </div>
      )}
    </div>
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
        <span className="truncate tracking-wide">
          Personal desk · free-tier / delayed · API {API_URL.replace(/^https?:\/\//, "")}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <AudioSettingsStrip />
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
      </div>
    </footer>
  );
}
