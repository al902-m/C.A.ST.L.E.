"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { QuoteResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { fetchQuote } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
import { PanelChrome, Skeleton } from "./PanelChrome";

export function WatchlistPanel(_props: IDockviewPanelProps) {
  const { watchlist, activeTicker, setActiveTicker, focusPanel, setLastCacheHit, setLastProvider } =
    useShell();
  const [quotes, setQuotes] = useState<Record<string, QuoteResponse | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const entries = await Promise.all(
          watchlist.map(async (t) => {
            try {
              const q = await fetchQuote(t);
              return [t, q] as const;
            } catch {
              return [t, null] as const;
            }
          }),
        );
        if (cancelled) return;
        const map: Record<string, QuoteResponse | null> = {};
        for (const [t, q] of entries) map[t] = q;
        setQuotes(map);
        const first = entries.find(([, q]) => q)?.[1];
        if (first?.meta) {
          setLastCacheHit(Boolean(first.meta.cached));
          setLastProvider(first.meta.provider);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "watchlist failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [watchlist, setLastCacheHit, setLastProvider]);

  const anyMeta = Object.values(quotes).find((q) => q)?.meta ?? null;

  return (
    <PanelChrome title="WL" meta={anyMeta} error={error}>
      {loading ? (
        <Skeleton rows={8} />
      ) : (
        <table className="w-full text-xs font-mono tabular">
          <thead>
            <tr className="text-[var(--text-muted)] text-left">
              <th className="px-2 py-1 font-medium">T</th>
              <th className="px-2 py-1 font-medium text-right">LAST</th>
              <th className="px-2 py-1 font-medium text-right">CHG%</th>
            </tr>
          </thead>
          <tbody>
            {watchlist.map((t) => {
              const q = quotes[t];
              const chg = q?.change_pct;
              const chgColor =
                chg == null
                  ? "var(--semantic-flat)"
                  : chg > 0
                    ? "var(--semantic-up)"
                    : chg < 0
                      ? "var(--semantic-down)"
                      : "var(--semantic-flat)";
              const active = t === activeTicker;
              return (
                <tr
                  key={t}
                  className="cursor-pointer border-t hover:bg-[var(--bg-elevated)] transition-colors duration-150"
                  style={{
                    borderColor: "var(--border-subtle)",
                    background: active ? "rgba(245,166,35,0.08)" : undefined,
                    boxShadow: active ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                  }}
                  onClick={() => {
                    setActiveTicker(t);
                    focusPanel("GP", t);
                  }}
                >
                  <td
                    className="px-2 py-1.5"
                    style={{ color: active ? "var(--accent-amber)" : "var(--text-primary)" }}
                  >
                    {t}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {q?.last != null ? q.last.toFixed(2) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right" style={{ color: chgColor }}>
                    {chg != null ? `${chg > 0 ? "+" : ""}${chg.toFixed(2)}%` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </PanelChrome>
  );
}
