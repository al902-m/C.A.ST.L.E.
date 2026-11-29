"use client";

import type { DockviewApi } from "dockview-react";
import type { Mnemonic, ProviderStatusResponse } from "@castle/shared";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { loadWatchlist, saveWatchlist } from "@/lib/watchlist";

export type StreamHealth = "LIVE" | "POLL" | "OFF" | "STUB";

type ShellContextValue = {
  activeTicker: string;
  setActiveTicker: (ticker: string) => void;
  watchlist: string[];
  setWatchlist: (tickers: string[]) => void;
  addToWatchlist: (ticker: string) => void;
  cmdOpen: boolean;
  setCmdOpen: (open: boolean) => void;
  openCmd: () => void;
  dockApi: DockviewApi | null;
  setDockApi: (api: DockviewApi | null) => void;
  focusPanel: (mnemonic: Mnemonic, ticker?: string | null, args?: string[]) => void;
  providerStatus: ProviderStatusResponse | null;
  setProviderStatus: (status: ProviderStatusResponse | null) => void;
  streamHealth: StreamHealth;
  setStreamHealth: (h: StreamHealth) => void;
  lastCacheHit: boolean;
  setLastCacheHit: (v: boolean) => void;
  lastProvider: string | null;
  setLastProvider: (p: string | null) => void;
  macroSeries: string;
  setMacroSeries: (id: string) => void;
};

const ShellContext = createContext<ShellContextValue | null>(null);

const PANEL_IDS: Record<Exclude<Mnemonic, "CMD">, string> = {
  WL: "wl",
  GP: "gp",
  DES: "des",
  FA: "fa",
  MACRO: "macro",
  NEWS: "news",
  HAZ: "haz",
  WX: "wx",
  AIS: "ais",
  AIR: "air",
  CRYPTO: "crypto",
  EQS: "eqs",
  COMP: "comp",
  PORT: "port",
  GEO: "geo",
  CONFLICT: "geo", // same dock panel as GEO
  RISK: "risk",
  OVERLAP: "risk", // same dock panel as RISK
  SOC: "soc",
  AWARE: "aware",
  THREAT: "threat",
  ASM: "threat", // same dock panel as THREAT
  EXCH: "exch",
  IDX: "idx",
  FX: "fx",
  OB: "ob",
  NET: "net",
  OUTAGE: "net",
  RADAR: "net",
};

/** Modules that should not rewrite the active equity ticker. */
const NO_ACTIVE_TICKER = new Set<Mnemonic>([
  "HAZ",
  "WX",
  "AIS",
  "AIR",
  "CRYPTO",
  "EQS",
  "PORT",
  "GEO",
  "CONFLICT",
  "RISK",
  "OVERLAP",
  "EXCH",
  "IDX",
  "FX",
  "NET",
  "OUTAGE",
  "RADAR",
]);

function panelTitle(mnemonic: Mnemonic, ticker: string | null, args?: string[]): string {
  switch (mnemonic) {
    case "WL":
      return "WL";
    case "MACRO":
      return `MACRO · ${args?.[0] || "CPIAUCSL"}`;
    case "NEWS":
      if (args?.[0] === "MARKET" || args?.[0] === "*") return "NEWS · MARKET";
      return ticker ? `NEWS · ${ticker}` : "NEWS";
    case "EXCH":
      return "EXCH · VENUES";
    case "IDX":
      return args?.[0] ? `IDX · ${args[0]}` : "IDX";
    case "FX":
      return args?.[0] ? `FX · ${args[0]}` : "FX · USD";
    case "OB": {
      const a0 = (args?.[0] || "").toUpperCase();
      if (!a0) return ticker ? `OB · ${ticker}` : "OB";
      if (a0 === "EXCH" || a0 === "EXCHANGES" || a0 === "VENUES" || a0 === "*") {
        return "OB · VENUES";
      }
      return `OB · ${a0}`;
    }
    case "NET":
    case "OUTAGE":
    case "RADAR":
      return "NET · OUTAGE · RADAR";
    case "HAZ":
      return "HAZ";
    case "WX":
      return args?.[0] ? `WX · ${args[0]}` : "WX";
    case "AIS":
      return "AIS";
    case "AIR":
      return args?.[0]?.toUpperCase() === "ALL" ? "AIR · ALL" : "AIR · CARGO";
    case "CRYPTO":
      return args?.[0] ? `CRYPTO · ${args[0]}` : "CRYPTO";
    case "EQS":
      return args?.[0] ? `EQS · ${args[0]}` : "EQS";
    case "COMP":
      return ticker ? `COMP · ${ticker}` : "COMP";
    case "PORT":
      return "PORT";
    case "GEO":
    case "CONFLICT":
      return "GEO · CONFLICT";
    case "RISK":
    case "OVERLAP":
      return "RISK · OVERLAP";
    case "SOC":
      return ticker ? `SOC · ${ticker}` : args?.[0] ? `SOC · ${args[0]}` : "SOC";
    case "AWARE":
      return ticker ? `AWARE · ${ticker}` : args?.[0] ? `AWARE · ${args[0]}` : "AWARE";
    case "THREAT":
    case "ASM":
      if (args?.[0] && ["NATURAL", "MARITIME", "GEOPOLITICAL", "WEATHER", "EQUITY"].includes(args[0])) {
        return `THREAT · ${args[0]}`;
      }
      return ticker ? `THREAT · ${ticker}` : "THREAT";
    case "CMD":
      return "CMD";
    default:
      return ticker ? `${mnemonic} · ${ticker}` : mnemonic;
  }
}

function panelParams(
  mnemonic: Mnemonic,
  resolvedTicker: string,
  args?: string[],
  macroSeries?: string,
): Record<string, unknown> {
  if (mnemonic === "MACRO") {
    return { ticker: resolvedTicker, seriesId: args?.[0] || macroSeries || "CPIAUCSL" };
  }
  if (mnemonic === "WX") {
    // WX [lat] [lon] or WX lat,lon
    if (args?.[0]?.includes(",")) {
      const [la, lo] = args[0].split(",").map(Number);
      return { lat: la, lon: lo };
    }
    if (args && args.length >= 2) {
      return { lat: Number(args[0]), lon: Number(args[1]) };
    }
    return {};
  }
  if (mnemonic === "AIS") {
    return { bbox: args?.[0] };
  }
  if (mnemonic === "AIR") {
    const all = args?.[0]?.toUpperCase() === "ALL";
    return {
      cargo: !all,
      bbox: all ? "ALL" : args?.[0],
    };
  }
  if (mnemonic === "CRYPTO") {
    return { ids: args?.[0] };
  }
  if (mnemonic === "EQS") {
    // EQS [sector…]  or  EQS SECTOR=Technology
    const joined = (args ?? []).join(" ");
    if (joined.includes("=")) {
      const params: Record<string, unknown> = {};
      for (const part of args ?? []) {
        const [k, ...rest] = part.split("=");
        const v = rest.join("=");
        if (!k || !v) continue;
        const key = k.toUpperCase();
        if (key === "SECTOR") params.sector = v;
        else if (key === "INDUSTRY") params.industry = v;
        else if (key === "MINMCAP" || key === "MIN_MARKET_CAP") params.minMarketCap = Number(v);
        else if (key === "MAXPE" || key === "MAX_PE") params.maxPe = Number(v);
      }
      return params;
    }
    if (args?.[0]) return { sector: args.join(" ") };
    return {};
  }
  if (mnemonic === "PORT") {
    return args?.[0] ? { ticker: args[0] } : { ticker: resolvedTicker };
  }
  if (mnemonic === "GEO" || mnemonic === "CONFLICT") {
    return { mode: "geo", categories: "GEOPOLITICAL" };
  }
  if (mnemonic === "RISK" || mnemonic === "OVERLAP") {
    // RISK [NATURAL,GEOPOLITICAL,…] optional filter
    const joined = (args ?? []).join(",");
    if (joined) return { mode: "overlap", categories: joined };
    return { mode: "overlap" };
  }
  if (mnemonic === "SOC" || mnemonic === "AWARE") {
    // Leading mnemonic args are keyword queries (SOC OIL / SOC Hormuz density).
    // Ticker focus uses `AAPL SOC` form — args empty, ticker from resolvedTicker.
    if (args?.[0]) return { ticker: resolvedTicker, q: args.join(" ") };
    return { ticker: resolvedTicker };
  }
  if (mnemonic === "THREAT" || mnemonic === "ASM") {
    const ctx = (args?.[0] || "").toLowerCase();
    const map: Record<string, string> = {
      equity: "equity",
      natural: "natural",
      haz: "natural",
      maritime: "maritime",
      ais: "maritime",
      geopolitical: "geopolitical",
      geo: "geopolitical",
      conflict: "geopolitical",
      weather: "weather",
      wx: "weather",
    };
    if (ctx && map[ctx]) {
      return { ticker: resolvedTicker, context: map[ctx], subject: args?.[1] || resolvedTicker };
    }
    return { ticker: resolvedTicker, context: "equity" };
  }
  if (mnemonic === "NEWS") {
    const a0 = (args?.[0] || "").toUpperCase();
    if (a0 === "MARKET" || a0 === "*") {
      return { scope: "market", ticker: null };
    }
    return { ticker: resolvedTicker, scope: "ticker" };
  }
  if (mnemonic === "EXCH") {
    return {};
  }
  if (mnemonic === "IDX") {
    return args?.[0] ? { region: args[0] } : {};
  }
  if (mnemonic === "FX") {
    return args?.[0] ? { base: args[0] } : { base: "USD" };
  }
  if (mnemonic === "OB") {
    const a0 = (args?.[0] || "").toUpperCase();
    if (!a0) {
      // Bare OB / AAPL OB — ticker-scoped tape
      return { scope: "ticker", ticker: resolvedTicker };
    }
    if (a0 === "EXCH" || a0 === "EXCHANGES" || a0 === "VENUES" || a0 === "*") {
      return { scope: "venues" };
    }
    // OB NYSE / BOOK NASDAQ — venue aggregate
    return { scope: "exchange", exchange: a0, ticker: resolvedTicker };
  }
  return { ticker: resolvedTicker };
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [activeTicker, setActiveTickerState] = useState("AAPL");
  const [watchlist, setWatchlistState] = useState<string[]>(() =>
    typeof window === "undefined" ? ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN"] : loadWatchlist(),
  );
  const [cmdOpen, setCmdOpen] = useState(false);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [streamHealth, setStreamHealth] = useState<StreamHealth>("OFF");
  const [lastCacheHit, setLastCacheHit] = useState(false);
  const [lastProvider, setLastProvider] = useState<string | null>(null);
  const [macroSeries, setMacroSeries] = useState("CPIAUCSL");
  const dockRef = useRef<DockviewApi | null>(null);
  const [, bump] = useState(0);

  const setDockApi = useCallback((api: DockviewApi | null) => {
    dockRef.current = api;
    bump((n) => n + 1);
  }, []);

  const setActiveTicker = useCallback((ticker: string) => {
    setActiveTickerState(ticker.toUpperCase());
  }, []);

  const setWatchlist = useCallback((tickers: string[]) => {
    const next = tickers.map((t) => t.toUpperCase());
    setWatchlistState(next);
    saveWatchlist(next);
  }, []);

  const addToWatchlist = useCallback((ticker: string) => {
    const t = ticker.toUpperCase();
    setWatchlistState((prev) => {
      if (prev.includes(t)) return prev;
      const next = [...prev, t];
      saveWatchlist(next);
      return next;
    });
  }, []);

  const openCmd = useCallback(() => setCmdOpen(true), []);

  const focusPanel = useCallback(
    (mnemonic: Mnemonic, ticker?: string | null, args?: string[]) => {
      if (mnemonic === "CMD") {
        setCmdOpen(true);
        return;
      }
      // Expansion / desk modules that are not equity-security focused skip active ticker
      if (ticker && !NO_ACTIVE_TICKER.has(mnemonic)) {
        setActiveTickerState(ticker.toUpperCase());
        addToWatchlist(ticker);
      }
      if (mnemonic === "MACRO" && args?.[0]) {
        setMacroSeries(args[0].toUpperCase());
      }

      const api = dockRef.current;
      if (!api) return;

      const id = PANEL_IDS[mnemonic];
      const resolvedTicker = (ticker || activeTicker).toUpperCase();
      const titleTicker =
        mnemonic === "NEWS" && args?.[0]?.toUpperCase() !== "MARKET" && args?.[0] !== "*"
          ? resolvedTicker
          : mnemonic === "OB"
            ? ticker || (args?.[0] ? null : resolvedTicker)
            : ticker || null;
      const title = panelTitle(mnemonic, titleTicker, args);
      const params = panelParams(mnemonic, resolvedTicker, args, macroSeries);
      let panel = api.getPanel(id);

      if (!panel) {
        const reference =
          api.getPanel("gp") || api.getPanel("wl") || api.panels[0];

        panel = api.addPanel({
          id,
          component: id,
          title,
          params,
          position: reference
            ? { referencePanel: reference.id, direction: "within" }
            : undefined,
        });
      } else {
        panel.api.setTitle(title);
        panel.api.updateParameters(params);
        panel.api.setActive();
      }
    },
    [activeTicker, addToWatchlist, macroSeries],
  );

  const value = useMemo<ShellContextValue>(
    () => ({
      activeTicker,
      setActiveTicker,
      watchlist,
      setWatchlist,
      addToWatchlist,
      cmdOpen,
      setCmdOpen,
      openCmd,
      dockApi: dockRef.current,
      setDockApi,
      focusPanel,
      providerStatus,
      setProviderStatus,
      streamHealth,
      setStreamHealth,
      lastCacheHit,
      setLastCacheHit,
      lastProvider,
      setLastProvider,
      macroSeries,
      setMacroSeries,
    }),
    [
      activeTicker,
      setActiveTicker,
      watchlist,
      setWatchlist,
      addToWatchlist,
      cmdOpen,
      openCmd,
      setDockApi,
      focusPanel,
      providerStatus,
      streamHealth,
      lastCacheHit,
      lastProvider,
      macroSeries,
    ],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used within ShellProvider");
  return ctx;
}
