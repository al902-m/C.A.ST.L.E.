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
};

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

  const addToWatchlist = useCallback(
    (ticker: string) => {
      const t = ticker.toUpperCase();
      setWatchlistState((prev) => {
        if (prev.includes(t)) return prev;
        const next = [...prev, t];
        saveWatchlist(next);
        return next;
      });
    },
    [],
  );

  const openCmd = useCallback(() => setCmdOpen(true), []);

  const focusPanel = useCallback(
    (mnemonic: Mnemonic, ticker?: string | null, args?: string[]) => {
      if (mnemonic === "CMD") {
        setCmdOpen(true);
        return;
      }
      if (ticker) {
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
      let panel = api.getPanel(id);

      if (!panel) {
        const title =
          mnemonic === "WL"
            ? "WL"
            : mnemonic === "MACRO"
              ? `MACRO · ${args?.[0] || macroSeries}`
              : mnemonic === "NEWS"
                ? ticker
                  ? `NEWS · ${resolvedTicker}`
                  : "NEWS"
                : `${mnemonic} · ${resolvedTicker}`;

        const reference =
          api.getPanel("gp") ||
          api.getPanel("wl") ||
          api.panels[0];

        panel = api.addPanel({
          id,
          component: id,
          title,
          params: {
            ticker: resolvedTicker,
            seriesId: args?.[0] || macroSeries,
          },
          position: reference
            ? { referencePanel: reference.id, direction: "within" }
            : undefined,
        });
      } else {
        const title =
          mnemonic === "WL"
            ? "WL"
            : mnemonic === "MACRO"
              ? `MACRO · ${args?.[0] || macroSeries}`
              : mnemonic === "NEWS"
                ? ticker
                  ? `NEWS · ${resolvedTicker}`
                  : "NEWS"
                : `${mnemonic} · ${resolvedTicker}`;
        panel.api.setTitle(title);
        panel.api.updateParameters({
          ticker: resolvedTicker,
          seriesId: args?.[0] || macroSeries,
        });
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
