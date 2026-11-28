"use client";

import { Command } from "cmdk";
import {
  DESK_MNEMONICS,
  EXPANSION_MNEMONICS,
  MNEMONIC_LABELS,
  MNEMONICS,
  RISK_MNEMONICS,
  SOCIAL_MNEMONICS,
  parseCommand,
  type Mnemonic,
} from "@castle/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playDesktopCue } from "@/lib/desktopAudio";
import { useShell } from "./ShellContext";

const HISTORY_KEY = "castle.cmd.history.v1";
const SUGGESTIONS: { value: string; label: string }[] = [
  { value: "AAPL GP", label: "AAPL GP — price chart" },
  { value: "AAPL DES", label: "AAPL DES — description" },
  { value: "AAPL FA", label: "AAPL FA — fundamentals" },
  { value: "AAPL NEWS", label: "AAPL NEWS — headlines" },
  { value: "WL", label: "WL — watchlist" },
  { value: "MACRO CPIAUCSL", label: "MACRO CPIAUCSL — CPI series" },
  { value: "ECO FEDFUNDS", label: "ECO FEDFUNDS — Fed funds (alias)" },
  { value: "NEWS", label: "NEWS — market headlines" },
  { value: "AAPL N", label: "AAPL N — news (alias)" },
  { value: "HAZ", label: "HAZ — NATURAL disasters (USGS/EONET/GDACS)" },
  { value: "WX", label: "WX — WEATHER (Open-Meteo)" },
  { value: "AIS", label: "AIS — MARITIME vessels" },
  { value: "AIR", label: "AIR — ADS-B cargo filter" },
  { value: "AIR ALL", label: "AIR ALL — all OpenSky in bbox" },
  { value: "CRYPTO", label: "CRYPTO — CoinGecko spot" },
  { value: "EQS", label: "EQS — equity screener" },
  { value: "EQS Technology", label: "EQS Technology — sector filter" },
  { value: "AAPL COMP", label: "AAPL COMP — peer comparison" },
  { value: "PEERS", label: "PEERS — COMP alias" },
  { value: "PORT", label: "PORT — portfolio notepad" },
  { value: "GEO", label: "GEO — geopolitical / conflict" },
  { value: "CONFLICT", label: "CONFLICT — GEO alias" },
  { value: "RISK", label: "RISK — overlap map + category toggles" },
  { value: "OVERLAP", label: "OVERLAP — RISK alias" },
  { value: "AAPL SOC", label: "AAPL SOC — public headline proxies" },
  { value: "SOC", label: "SOC — research desk headlines" },
  { value: "X", label: "X — alias → SOC (not X/Twitter API)" },
  { value: "AAPL AWARE", label: "AAPL AWARE — awareness heat index" },
  { value: "AWARE", label: "AWARE — open-vector heat 0–100" },
  { value: "AAPL THREAT", label: "AAPL THREAT — equity pressure heuristic" },
  { value: "THREAT NATURAL", label: "THREAT NATURAL — disruption heuristic" },
  { value: "ASM", label: "ASM — alias → THREAT" },
  { value: "CMD", label: "CMD — cheat sheet" },
  { value: "HELP", label: "HELP — cheat sheet (alias)" },
];

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function pushHistory(cmd: string): void {
  const next = [cmd, ...loadHistory().filter((c) => c !== cmd)].slice(0, 12);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

export function CommandPalette() {
  const { cmdOpen, setCmdOpen, activeTicker, focusPanel, addToWatchlist } = useShell();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cmdOpen) {
      setHistory(loadHistory());
      setQuery("");
      // Defer focus past the opening keyup so the first typed glyph is not dropped
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [cmdOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const metaK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const slash =
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target as HTMLElement | null)?.isContentEditable;

      if (metaK || slash) {
        e.preventDefault();
        setCmdOpen(true);
      } else if (e.key === "Escape" && cmdOpen) {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen, setCmdOpen]);

  const parsed = useMemo(() => parseCommand(query), [query]);

  const filteredSuggestions = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return SUGGESTIONS;
    return SUGGESTIONS.filter(
      (s) => s.value.includes(q) || s.label.toUpperCase().includes(q),
    );
  }, [query]);

  const filteredMnemonics = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = MNEMONICS.filter((m) => m !== "CMD");
    if (!q) return list;
    return list.filter(
      (m) =>
        m.startsWith(q) ||
        MNEMONIC_LABELS[m].toUpperCase().includes(q) ||
        q.startsWith(m),
    );
  }, [query]);

  const run = useCallback(
    (raw: string) => {
      const p = parseCommand(raw);
      const cmd = raw.trim().toUpperCase();
      if (!cmd) {
        setCmdOpen(false);
        return;
      }
      pushHistory(cmd);
      setHistory(loadHistory());

      if (p.ticker && !p.mnemonic) {
        addToWatchlist(p.ticker);
        focusPanel("DES", p.ticker);
        playDesktopCue("affirm");
        setCmdOpen(false);
        return;
      }

      if (p.mnemonic) {
        const ticker = p.ticker || (needsTicker(p.mnemonic) ? activeTicker : null);
        focusPanel(p.mnemonic, ticker, p.args);
        playDesktopCue("affirm");
        setCmdOpen(false);
        return;
      }

      setCmdOpen(false);
    },
    [activeTicker, addToWatchlist, focusPanel, setCmdOpen],
  );

  if (!cmdOpen) return null;

  return (
    <div
      className="castle-cmd-overlay fixed inset-0 z-50 flex items-start justify-center pt-[12vh]"
      role="dialog"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setCmdOpen(false);
      }}
    >
      <Command
        className="castle-cmd w-full max-w-xl overflow-hidden font-mono text-sm"
        label="C.A.S.T.L.E. command"
        shouldFilter={false}
        onKeyDown={(e) => {
          if (e.key === "Enter" && query.trim()) {
            e.preventDefault();
            run(query);
          }
        }}
      >
        <div className="flex items-center gap-2 px-3 border-b" style={{ borderColor: "var(--border-subtle)" }}>
          <span className="text-[var(--accent-amber)] animate-pulse">▶</span>
          <Command.Input
            ref={inputRef}
            value={query}
            onValueChange={setQuery}
            placeholder={`${activeTicker} GP · EQS · COMP · PORT`}
            className="flex-1 bg-transparent outline-none py-3 text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            autoFocus
          />
          <kbd className="text-[11px] text-[var(--text-muted)] tracking-wider">GO ↵</kbd>
        </div>

        <Command.List className="max-h-80 overflow-auto p-1">
          <Command.Empty className="px-3 py-4 text-[var(--text-muted)] text-[13px]">
            Type a mnemonic — e.g. AAPL GP, EQS, AAPL COMP, PORT
          </Command.Empty>

          {parsed.ticker && !parsed.mnemonic && (
            <Command.Group heading="Ticker suggestions">
              {(["GP", "DES", "FA", "NEWS", "COMP", "SOC", "AWARE", "THREAT"] as Mnemonic[]).map((m) => (
                <Command.Item
                  key={m}
                  value={`${parsed.ticker} ${m}`}
                  onSelect={() => run(`${parsed.ticker} ${m}`)}
                  className="castle-cmd-item"
                >
                  <span className="text-[var(--accent-amber)]">{parsed.ticker}</span> {m}
                  <span className="ml-auto text-[var(--text-muted)] text-[11px]">
                    {MNEMONIC_LABELS[m]}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {history.length > 0 && (
            <Command.Group heading="Recent">
              {history.map((h) => (
                <Command.Item
                  key={h}
                  value={`hist:${h}`}
                  onSelect={() => run(h)}
                  className="castle-cmd-item"
                >
                  {h}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group heading="Mnemonics">
            {filteredMnemonics.map((m) => (
              <Command.Item
                key={m}
                value={m}
                onSelect={() =>
                  run(
                    m === "MACRO"
                      ? "MACRO CPIAUCSL"
                      : m === "CRYPTO"
                        ? "CRYPTO"
                        : m === "COMP"
                          ? `${activeTicker} COMP`
                          : m,
                  )
                }
                className="castle-cmd-item"
              >
                <span className="text-[var(--accent-amber)] w-14 inline-block">{m}</span>
                <span className="text-[var(--text-muted)]">{MNEMONIC_LABELS[m]}</span>
                {(EXPANSION_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    P5
                  </span>
                )}
                {(DESK_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    P6
                  </span>
                )}
                {(RISK_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    P8
                  </span>
                )}
                {(SOCIAL_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    P11
                  </span>
                )}
              </Command.Item>
            ))}
          </Command.Group>

          <Command.Group heading="Examples">
            {filteredSuggestions.map((s) => (
              <Command.Item
                key={s.value}
                value={s.value}
                onSelect={() => run(s.value)}
                className="castle-cmd-item"
              >
                {s.label}
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}

function needsTicker(m: Mnemonic): boolean {
  return (
    m === "GP" ||
    m === "DES" ||
    m === "FA" ||
    m === "NEWS" ||
    m === "COMP" ||
    m === "SOC" ||
    m === "AWARE" ||
    m === "THREAT" ||
    m === "ASM"
  );
}
