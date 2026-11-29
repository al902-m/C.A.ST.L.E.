"use client";

import { useEffect, useState } from "react";
import { API_URL, fetchProviderStatus, wsQuotesUrl } from "@/lib/api";
import {
  getAudioPrefs,
  isCastleDesktop,
  setAudioPrefs,
  type AudioPrefs,
} from "@/lib/desktopAudio";
import {
  getHardwareState,
  graphicsFromState,
  GRAPHICS_PROFILE_COPY,
  isCastleDesktopHardware,
  setPerfMode,
  type GraphicsProfileId,
  type HardwareState,
  type PerfMode,
} from "@/lib/desktopHardware";
import { useShell } from "./ShellContext";
import { clearLayout } from "@/components/dock/layoutPersistence";

export function TopStrip({ onOpenBriefing }: { onOpenBriefing?: () => void }) {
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
    let id = 0;
    void getHardwareState().then((hw) => {
      if (cancelled) return;
      const g = graphicsFromState(hw);
      id = window.setInterval(load, g.statusPollMs);
    });
    const fallback = window.setTimeout(() => {
      if (!cancelled && !id) id = window.setInterval(load, 60_000);
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      if (id) window.clearInterval(id);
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
      className="flex items-center justify-between gap-3 px-3 py-1.5 border-b text-[13px] font-mono shrink-0"
      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-panel)" }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="tracking-[0.22em] text-[var(--accent-amber)] font-semibold shrink-0">
          C.A.S.T.L.E.
        </span>
        <span className="text-[var(--text-muted)] shrink-0">PHASE 12</span>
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
              "NET",
              "SOC",
              "AWARE",
              "THREAT",
              "EXCH",
              "IDX",
              "FX",
              "OB",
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
        {onOpenBriefing ? (
          <button
            type="button"
            onClick={onOpenBriefing}
            className="px-2 py-0.5 border text-[11px] tracking-[0.16em] text-[var(--accent-amber)] hover:bg-[var(--bg-elevated)]"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Orientation briefing · header map"
          >
            BRIEFING
          </button>
        ) : null}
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
          className="absolute bottom-full right-0 mb-1 z-40 w-64 p-2 text-[11px] font-mono border shadow-lg"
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

const GFX_ORDER: GraphicsProfileId[] = ["efficiency", "balanced", "performance", "max"];

function shortGfxLabel(mode: PerfMode, effective: GraphicsProfileId): string {
  if (mode === "auto") return `GFX·AUTO/${effective.slice(0, 3).toUpperCase()}`;
  if (mode === "efficiency") return "GFX·EFF";
  if (mode === "balanced") return "GFX·BAL";
  if (mode === "performance") return "GFX·PERF";
  return "GFX·MAX";
}

function PerfSettingsStrip() {
  const desktop = isCastleDesktopHardware();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<HardwareState | null>(null);

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void getHardwareState().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  if (!desktop) return null;

  const mode = state?.prefs?.mode ?? "auto";
  const effective = (state?.profile?.effective ?? "balanced") as GraphicsProfileId;
  const recommended = (state?.profile?.recommended ?? effective) as GraphicsProfileId;
  const g = graphicsFromState(state);
  const label = shortGfxLabel(mode, effective);

  const apply = async (next: PerfMode) => {
    const saved = await setPerfMode(next);
    if (saved) setState(saved);
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className="text-[var(--text-muted)] hover:text-[var(--accent-amber)] tracking-[0.08em]"
        onClick={() => setOpen((v) => !v)}
        title="Graphics profile (userData)"
      >
        {label}
      </button>
      {open && state?.profile && (
        <div
          className="absolute bottom-full right-0 mb-1 z-40 w-[22rem] text-[11px] font-mono border"
          style={{
            background: "#0A0A0C",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
            boxShadow: "0 0 0 1px rgba(212,160,23,0.08)",
          }}
          role="dialog"
          aria-label="Graphics profile"
        >
          <div
            className="px-3 py-2 border-b flex items-baseline justify-between gap-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span className="text-[var(--accent-amber)] tracking-[0.18em]">GRAPHICS · PROFILE</span>
            <span className="text-[var(--text-muted)] tracking-wider">OLED DESK</span>
          </div>
          <p className="px-3 py-2 text-[var(--text-muted)] leading-snug border-b" style={{ borderColor: "var(--border-subtle)" }}>
            Selectable profiles tied to detected specs. Auto defaults from CPU/GPU. Persist in userData.
            Tickers / tables stay on the CPU path.
          </p>

          <button
            type="button"
            className="w-full text-left px-3 py-2 border-b hover:bg-[var(--bg-elevated)]"
            style={{
              borderColor: "var(--border-subtle)",
              borderLeft: mode === "auto" ? "2px solid var(--accent-amber)" : "2px solid transparent",
            }}
            onClick={() => void apply("auto")}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={mode === "auto" ? "text-[var(--accent-amber)] tracking-[0.14em]" : "tracking-[0.14em]"}>
                AUTO
              </span>
              <span className="text-[var(--text-muted)] tracking-wider">
                → {GRAPHICS_PROFILE_COPY[recommended].title}
              </span>
            </div>
            <div className="text-[var(--text-muted)] mt-0.5 leading-snug">
              Hardware default · currently {effective.toUpperCase()}
            </div>
          </button>

          {GFX_ORDER.map((id) => {
            const copy = GRAPHICS_PROFILE_COPY[id];
            const selected = mode === id;
            const isRec = recommended === id;
            return (
              <button
                key={id}
                type="button"
                className="w-full text-left px-3 py-2 border-b hover:bg-[var(--bg-elevated)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  borderLeft: selected ? "2px solid var(--accent-amber)" : "2px solid transparent",
                }}
                onClick={() => void apply(id)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={selected ? "text-[var(--accent-amber)] tracking-[0.14em]" : "tracking-[0.14em]"}>
                    {copy.title}
                  </span>
                  <span className="text-[var(--text-muted)] tracking-wider">
                    {isRec ? "REC" : id === "max" ? "NVIDIA+" : ""}
                  </span>
                </div>
                <div className="text-[var(--text-muted)] mt-0.5 leading-snug">{copy.blurb}</div>
              </button>
            );
          })}

          <div className="px-3 py-2 text-[var(--text-muted)] leading-snug space-y-0.5">
            <div className="truncate tracking-wider" title={state.profile.cpu.model}>
              CPU · {state.profile.cpu.logicalCores}T · {state.profile.cpu.vendor.toUpperCase()}
              {state.profile.cpu.beefy ? " · BEEFY" : ""}
            </div>
            <div className="truncate tracking-wider" title={state.profile.gpu.primary}>
              GPU · {state.profile.gpu.hasNvidia ? "NVIDIA" : state.profile.gpu.primary}
            </div>
            <div className="tracking-wider">
              LIVE · {g.mapDensity.toUpperCase()} MAP · AIR {Math.round(g.airRefreshMs / 1000)}s · FETCH×
              {state.profile.fetchConcurrency}
              {g.gpuCompositing ? " · MAP GPU" : " · MAP CPU"}
            </div>
            {state.relaunchHint && (
              <p className="text-[var(--accent-amber)] pt-1 leading-snug">{state.relaunchHint}</p>
            )}
          </div>
          <button
            type="button"
            className="w-full text-left px-3 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] tracking-[0.14em] border-t"
            style={{ borderColor: "var(--border-subtle)" }}
            onClick={() => setOpen(false)}
          >
            CLOSE
          </button>
        </div>
      )}
    </div>
  );
}

export function BottomStrip({ onOpenBriefing }: { onOpenBriefing?: () => void }) {
  const { openCmd } = useShell();

  return (
    <footer
      className="flex items-center justify-between gap-3 px-3 py-1 border-t text-[12px] font-mono shrink-0"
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
        {onOpenBriefing ? (
          <button
            type="button"
            onClick={onOpenBriefing}
            className="px-1.5 py-0.5 border text-[var(--accent-amber)] hover:bg-[var(--bg-elevated)] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Orientation briefing · reopen anytime"
          >
            BRIEFING
          </button>
        ) : null}
        <span className="truncate tracking-wide">
          Institutional research · not advice · free-tier / delayed · API{" "}
          {API_URL.replace(/^https?:\/\//, "")}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <PerfSettingsStrip />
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
