"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { CompareResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchCompare } from "@/lib/api";
import { chgColor, fmtCompact, fmtNum, fmtPct } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

export function CompPanel(props: Props) {
  const { activeTicker, setActiveTicker, focusPanel, setLastCacheHit, setLastProvider } =
    useShell();
  const ticker = (props.params?.ticker || activeTicker || "AAPL").toUpperCase();
  const [data, setData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchCompare(ticker);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "COMP failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title={`COMP · ${ticker}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={8} />
      ) : (
        <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
          {data?.fmp_budget_remaining != null && (
            <div
              className="px-2 py-1 text-[11px] text-[var(--text-muted)] border-b shrink-0"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              Peers {(data.peers ?? []).join(" · ") || "—"} · FMP rem {data.fmp_budget_remaining}
              /250 · peer FA from cache only
            </div>
          )}
          <div className="flex-1 overflow-auto">
            <table className="w-full tabular">
              <thead>
                <tr className="text-[var(--text-muted)] text-left text-[11px] tracking-wider">
                  <th className="px-2 py-1">TICKER</th>
                  <th className="px-2 py-1 text-right">LAST</th>
                  <th className="px-2 py-1 text-right">% CHG</th>
                  <th className="px-2 py-1 text-right">MCAP</th>
                  <th className="px-2 py-1 text-right">PE</th>
                  <th className="px-2 py-1 text-right">EPS</th>
                  <th className="px-2 py-1 text-right">REV</th>
                  <th className="px-2 py-1 text-right">BETA</th>
                  <th className="px-2 py-1 text-right">MARGIN</th>
                </tr>
              </thead>
              <tbody>
                {(data?.rows ?? []).map((r) => (
                  <tr
                    key={r.ticker}
                    className="border-t cursor-pointer hover:bg-[var(--bg-elevated)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      background: r.is_subject ? "rgba(245,166,35,0.08)" : undefined,
                      boxShadow: r.is_subject ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                    }}
                    onClick={() => {
                      setActiveTicker(r.ticker);
                      focusPanel("FA", r.ticker);
                    }}
                  >
                    <td
                      className="px-2 py-1.5"
                      style={{ color: r.is_subject ? "var(--accent-amber)" : undefined }}
                    >
                      {r.ticker}
                      {r.is_subject ? " ★" : ""}
                    </td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.last)}</td>
                    <td className="px-2 py-1.5 text-right" style={{ color: chgColor(r.change_pct) }}>
                      {fmtPct(r.change_pct)}
                    </td>
                    <td className="px-2 py-1.5 text-right">{fmtCompact(r.market_cap, 1)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.pe)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.eps)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtCompact(r.revenue_ttm, 1)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.beta)}</td>
                    <td className="px-2 py-1.5 text-right">
                      {r.profit_margin == null
                        ? "—"
                        : Math.abs(r.profit_margin) <= 1.5
                          ? `${(r.profit_margin * 100).toFixed(1)}%`
                          : `${r.profit_margin.toFixed(1)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
