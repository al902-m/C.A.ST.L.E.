"use client";

import { useEffect, useRef, useState } from "react";
import { wsQuotesUrl } from "@/lib/api";
import { playDesktopCue } from "@/lib/desktopAudio";
import { useShell, type StreamHealth } from "@/components/shell/ShellContext";

export type LiveQuote = {
  ticker: string;
  last: number | null;
  change_pct: number | null;
  volume?: number | null;
  mode?: string;
  provider?: string;
  ts?: string;
};

/**
 * Subscribe to multiplexed quote frames for the watchlist.
 * Returns latest quote map + tickers that flashed on the last update.
 */
export function useQuoteStream(tickers: string[]): {
  live: Record<string, LiveQuote>;
  flashed: Set<string>;
  mode: StreamHealth;
} {
  const { setStreamHealth, streamHealth } = useShell();
  const [live, setLive] = useState<Record<string, LiveQuote>>({});
  const [flashed, setFlashed] = useState<Set<string>>(new Set());
  const flashTimer = useRef<number | null>(null);
  const key = tickers.join(",");

  useEffect(() => {
    if (!tickers.length) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let pollId: number | null = null;

    const applyBatch = (quotes: LiveQuote[]) => {
      setLive((prev) => {
        const next = { ...prev };
        const flashedNow = new Set<string>();
        for (const q of quotes) {
          const t = q.ticker.toUpperCase();
          const prevQ = prev[t];
          if (prevQ && prevQ.last != null && q.last != null && prevQ.last !== q.last) {
            flashedNow.add(t);
          }
          next[t] = q;
        }
        if (flashedNow.size) {
          // Defer flash/cue so we never nest setState inside this updater
          const flashCopy = flashedNow;
          queueMicrotask(() => {
            setFlashed(flashCopy);
            playDesktopCue("tick");
            if (flashTimer.current) window.clearTimeout(flashTimer.current);
            flashTimer.current = window.setTimeout(() => setFlashed(new Set()), 200);
          });
        }
        return next;
      });
    };

    try {
      ws = new WebSocket(wsQuotesUrl(tickers));
      ws.onopen = () => {
        if (!closed) setStreamHealth("LIVE");
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            mode?: string;
            quotes?: LiveQuote[];
          };
          if (msg.type === "hello" && msg.mode === "STUB") {
            setStreamHealth("STUB");
          }
          if (msg.type === "batch" && Array.isArray(msg.quotes)) {
            applyBatch(msg.quotes);
            if (!closed) {
              const modes = msg.quotes.map((q) => q.mode);
              if (modes.every((m) => m === "STUB")) setStreamHealth("STUB");
              else if (modes.some((m) => m === "POLL" || m === "CACHE" || m === "DELAYED")) {
                /* keep LIVE if socket is open — badge reflects transport */
              }
            }
          }
        } catch {
          /* ignore malformed */
        }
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
      if (pollId) window.clearInterval(pollId);
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setStreamHealth]);

  return { live, flashed, mode: streamHealth };
}
