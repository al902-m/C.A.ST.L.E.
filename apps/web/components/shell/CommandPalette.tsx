"use client";

import { Command } from "cmdk";
import {
  DESK_MNEMONICS,
  EXPANSION_MNEMONICS,
  MARKET_MNEMONICS,
  MNEMONIC_LABELS,
  MNEMONICS,
  NET_MNEMONICS,
  RISK_MNEMONICS,
  SOCIAL_MNEMONICS,
  parseCommand,
  type Mnemonic,
} from "@castle/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchSymbolSearch } from "@/lib/api";
import { playDesktopCue } from "@/lib/desktopAudio";
import {
  mergeSymbolHits,
  searchSymbolCatalog,
  type SymbolHit,
} from "@/lib/symbolCatalog";
import { useShell } from "./ShellContext";

const HISTORY_KEY = "castle.cmd.history.v1";
const SUGGESTIONS: { value: string; label: string }[] = [
  { value: "AAPL GP", label: "AAPL GP — price chart" },
  { value: "AAPL DES", label: "AAPL DES — description" },
  { value: "AAPL FA", label: "AAPL FA — fundamentals" },
  { value: "AAPL NEWS", label: "AAPL NEWS — company headlines" },
  { value: "NEWS", label: "NEWS — ticker-scoped (active symbol)" },
  { value: "NEWS MARKET", label: "NEWS MARKET — general tape" },
  { value: "WL", label: "WL — watchlist" },
  { value: "MACRO CPIAUCSL", label: "MACRO CPIAUCSL — CPI series" },
  { value: "ECO FEDFUNDS", label: "ECO FEDFUNDS — Fed funds (alias)" },
  { value: "AAPL N", label: "AAPL N — news (alias)" },
  { value: "EXCH", label: "EXCH — exchanges · linked indices" },
  { value: "IDX", label: "IDX — country equity indices" },
  { value: "IDX APAC", label: "IDX APAC — Asia-Pacific indices" },
  { value: "FX", label: "FX — forex majors + ECB" },
  { value: "FX EUR", label: "FX EUR — ECB matrix base EUR" },
  { value: "AAPL OB", label: "AAPL OB — order book / trade tape" },
  { value: "OB", label: "OB — book · active ticker" },
  { value: "BOOK", label: "BOOK — alias → OB" },
  { value: "OB NYSE", label: "OB NYSE — venue activity proxies" },
  { value: "OB EXCH", label: "OB EXCH — all venues volume board" },
  { value: "BTC OB", label: "BTC OB — crypto L2 (OKX public)" },
  { value: "NET", label: "NET — connectivity / internet outages (Radar)" },
  { value: "OUTAGE", label: "OUTAGE — alias → NET" },
  { value: "RADAR", label: "RADAR — alias → NET" },
  { value: "HAZ", label: "HAZ — NATURAL disasters (USGS/EONET/GDACS/FIRMS)" },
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
  { value: "GEO", label: "GEO — geopolitical / conflict (GDELT+ACLED/UCDP/Radar)" },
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

/** First token looks like a name/ticker search fragment (not a known mnemonic). */
function searchToken(query: string): string | null {
  const raw = query.trim();
  if (!raw) return null;
  const first = raw.split(/\s+/)[0] ?? "";
  if (!first || first.length < 1) return null;
  const upper = first.toUpperCase();
  if ((MNEMONICS as readonly string[]).includes(upper)) return null;
  // Allow multi-word company names until a mnemonic appears
  const parts = raw.split(/\s+/);
  const mnemonicIdx = parts.findIndex((p) =>
    (MNEMONICS as readonly string[]).includes(p.toUpperCase()),
  );
  if (mnemonicIdx === 0) return null;
  if (mnemonicIdx > 0) return parts.slice(0, mnemonicIdx).join(" ");
  return raw;
}

export function CommandPalette() {
  const { cmdOpen, setCmdOpen, activeTicker, focusPanel, addToWatchlist } = useShell();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [remoteHits, setRemoteHits] = useState<SymbolHit[]>([]);
  const [searchMeta, setSearchMeta] = useState<{
    mode?: string;
    detail?: string;
    provider?: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (cmdOpen) {
      setHistory(loadHistory());
      setQuery("");
      setRemoteHits([]);
      setSearchMeta(null);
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

  const token = useMemo(() => searchToken(query), [query]);
  const localHits = useMemo(
    () => (token ? searchSymbolCatalog(token, 10) : []),
    [token],
  );

  useEffect(() => {
    if (!token || token.trim().length < 2) {
      setRemoteHits([]);
      setSearchMeta(null);
      return;
    }
    const ac = new AbortController();
    const id = window.setTimeout(() => {
      void fetchSymbolSearch(token.trim(), 12, ac.signal)
        .then((res) => {
          setRemoteHits(
            (res.results ?? []).map((r) => ({
              ticker: r.ticker,
              name: r.name,
              exchange: r.exchange ?? undefined,
            })),
          );
          setSearchMeta({
            mode: res.meta?.mode,
            detail: res.meta?.detail,
            provider: res.meta?.provider,
          });
        })
        .catch(() => {
          setRemoteHits([]);
          setSearchMeta({
            mode: "UNAVAILABLE",
            detail: "Symbol search request failed — showing local catalog only",
            provider: "client",
          });
        });
    }, 180);
    return () => {
      window.clearTimeout(id);
      ac.abort();
    };
  }, [token]);

  const symbolHits = useMemo(
    () => mergeSymbolHits(localHits, remoteHits, 12),
    [localHits, remoteHits],
  );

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

  const selectSymbol = useCallback(
    (hit: SymbolHit) => {
      const rest = query.trim().split(/\s+/).slice(1);
      const trailingMnemonic = rest.find((t) =>
        (MNEMONICS as readonly string[]).includes(t.toUpperCase()),
      );
      if (trailingMnemonic) {
        run(`${hit.ticker} ${trailingMnemonic.toUpperCase()}`);
        return;
      }
      setQuery(hit.ticker);
      addToWatchlist(hit.ticker);
    },
    [addToWatchlist, query, run],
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
        <div
          className="px-3 pt-2 text-[10px] tracking-[0.14em] text-[var(--text-muted)]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          CMD · mnemonic router · ticker ↔ issuer lookup
        </div>
        <div className="flex items-center gap-2 px-3 border-b" style={{ borderColor: "var(--border-subtle)" }}>
          <span className="text-[var(--accent-amber)] animate-pulse">▶</span>
          <Command.Input
            ref={inputRef}
            value={query}
            onValueChange={setQuery}
            placeholder={`${activeTicker} GP · EMP.A · Nestle · NVDA DES`}
            className="flex-1 bg-transparent outline-none py-3 text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            autoFocus
          />
          <kbd className="text-[11px] text-[var(--text-muted)] tracking-wider">GO ↵</kbd>
        </div>

        <Command.List className="max-h-80 overflow-auto p-1">
          <Command.Empty className="px-3 py-4 text-[var(--text-muted)] text-[13px]">
            {searchMeta?.mode === "UNAVAILABLE"
              ? `No symbols · lookup degraded (${searchMeta.detail || "provider error"})`
              : token && token.trim().length >= 2 && symbolHits.length === 0
                ? `No match for “${token.trim()}” — try ticker, issuer name, or venue suffix (e.g. EMP.A, Nestle, 7203.T)`
                : "Ticker, issuer name, or mnemonic — e.g. Apple, EMP.A, Nestle, AAPL GP"}
          </Command.Empty>

          {searchMeta?.mode === "UNAVAILABLE" && symbolHits.length === 0 && (
            <div className="px-3 py-2 text-[11px] tracking-wide text-[var(--accent-amber)]">
              SEARCH DEGRADED · {searchMeta.detail || "provider unavailable"}
            </div>
          )}

          {symbolHits.length > 0 && (
            <Command.Group heading="Symbols · ticker ↔ company">
              {symbolHits.map((h) => (
                <Command.Item
                  key={`${h.ticker}|${h.exchange || ""}`}
                  value={`sym:${h.ticker}:${h.exchange || ""}:${h.name}`}
                  onSelect={() => selectSymbol(h)}
                  className="castle-cmd-item"
                >
                  <span className="text-[var(--accent-amber)] w-[5.5rem] inline-block shrink-0 truncate">
                    {h.ticker}
                  </span>
                  <span className="truncate text-[var(--text-primary)]">{h.name}</span>
                  {h.exchange ? (
                    <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)] shrink-0">
                      {h.exchange}
                    </span>
                  ) : null}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {parsed.ticker && !parsed.mnemonic && (
            <Command.Group heading="Panels · apply active symbol">
              {(["GP", "DES", "FA", "NEWS", "COMP", "SOC", "AWARE", "THREAT"] as Mnemonic[]).map(
                (m) => (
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
                ),
              )}
            </Command.Group>
          )}

          {history.length > 0 && (
            <Command.Group heading="Recent · session recall">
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

          <Command.Group heading="Mnemonics · workspace modules">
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
                {(MARKET_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    MKT
                  </span>
                )}
                {(NET_MNEMONICS as readonly string[]).includes(m) && (
                  <span className="ml-auto text-[10px] tracking-wider text-[var(--text-muted)]">
                    NET
                  </span>
                )}
              </Command.Item>
            ))}
          </Command.Group>

          <Command.Group heading="Examples · launch patterns">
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
    m === "ASM" ||
    m === "OB"
  );
}
