"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { BarsResponse, QuoteResponse } from "@castle/shared";
import { useEffect, useMemo, useState } from "react";
import { fetchBars, fetchQuote } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

export function GraphPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider } = useShell();
  const ticker = (props.params?.ticker || activeTicker || "AAPL").toUpperCase();
  const [bars, setBars] = useState<BarsResponse | null>(null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [b, q] = await Promise.all([fetchBars(ticker, "1M"), fetchQuote(ticker)]);
        if (cancelled) return;
        setBars(b);
        setQuote(q);
        setLastCacheHit(Boolean(b.meta.cached || q.meta.cached));
        setLastProvider(b.meta.provider || q.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "GP failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, setLastCacheHit, setLastProvider]);

  const spark = useMemo(() => {
    const pts = bars?.bars ?? [];
    if (pts.length < 2) return null;
    const closes = pts.map((p) => p.c);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = max - min || 1;
    const w = 280;
    const h = 80;
    const path = closes
      .map((c, i) => {
        const x = (i / (closes.length - 1)) * w;
        const y = h - ((c - min) / span) * h;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    return { path, w, h, min, max, last: closes[closes.length - 1] };
  }, [bars]);

  const chg = quote?.change_pct;
  const chgColor =
    chg == null
      ? "var(--text-muted)"
      : chg > 0
        ? "var(--semantic-up)"
        : chg < 0
          ? "var(--semantic-down)"
          : "var(--text-muted)";

  return (
    <PanelChrome title={`GP · ${ticker}`} meta={bars?.meta ?? quote?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <div className="p-3 font-mono text-xs space-y-3">
          <div className="flex items-baseline gap-3">
            <span className="text-2xl tabular text-[var(--text-primary)]">
              {quote?.last != null ? quote.last.toFixed(2) : "—"}
            </span>
            <span className="tabular" style={{ color: chgColor }}>
              {chg != null ? `${chg > 0 ? "+" : ""}${chg.toFixed(2)}%` : "chg n/a"}
            </span>
            <span className="text-[var(--text-muted)]">1M · Phase 3 stub viz</span>
          </div>
          {spark ? (
            <svg
              viewBox={`0 0 ${spark.w} ${spark.h}`}
              className="w-full h-24"
              preserveAspectRatio="none"
              aria-label={`${ticker} 1M spark`}
            >
              <path
                d={spark.path}
                fill="none"
                stroke="var(--accent-amber)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : (
            <p className="text-[var(--text-muted)]">No bars yet</p>
          )}
          <div className="text-[var(--text-muted)] tabular">
            n={bars?.bars.length ?? 0}
            {spark ? ` · ${spark.min.toFixed(2)}–${spark.max.toFixed(2)}` : ""}
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
