"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { FundamentalsResponse } from "@castle/shared";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useShell } from "@/components/shell/ShellContext";
import { fetchFundamentals } from "@/lib/api";
import { fmtCompact, fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

function ratioPct(n: number | null | undefined): string {
  if (n == null) return "—";
  // FMP sometimes returns already-percent, sometimes fraction
  if (Math.abs(n) <= 1.5) return `${(n * 100).toFixed(1)}%`;
  return `${n.toFixed(1)}%`;
}

export function FaPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider } = useShell();
  const ticker = (props.params?.ticker || activeTicker || "AAPL").toUpperCase();
  const [data, setData] = useState<FundamentalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchFundamentals(ticker);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "FA failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, setLastCacheHit, setLastProvider]);

  const ratios = data?.ratios;
  const ratioRows: [string, string][] = [
    ["PE", fmtNum(ratios?.pe ?? data?.pe)],
    ["EPS", fmtNum(ratios?.eps ?? data?.eps)],
    ["P/B", fmtNum(ratios?.price_to_book)],
    ["ROE", ratioPct(ratios?.roe)],
    ["ROA", ratioPct(ratios?.roa)],
    ["D/E", fmtNum(ratios?.debt_to_equity)],
    ["Current", fmtNum(ratios?.current_ratio)],
    ["Margin", ratioPct(ratios?.profit_margin)],
    ["Beta", fmtNum(ratios?.beta)],
    ["Div", fmtNum(ratios?.dividend_yield)],
    ["Rev TTM", fmtCompact(data?.revenue_ttm, 0)],
    ["Mkt cap", fmtCompact(data?.market_cap, 0)],
  ];

  const chartData = useMemo(
    () =>
      (data?.statements ?? []).map((s) => ({
        period: String(s.period ?? ""),
        revenue: s.revenue ?? 0,
        net_income: s.net_income ?? 0,
      })),
    [data],
  );

  return (
    <PanelChrome title={`FA · ${ticker}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
          <table className="w-full tabular shrink-0">
            <tbody>
              {ratioRows.map(([k, v]) => (
                <tr key={k} className="border-t" style={{ borderColor: "var(--border-subtle)" }}>
                  <td className="px-3 py-1 text-[var(--text-muted)]">{k}</td>
                  <td className="px-3 py-1 text-right">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {chartData.length > 0 && (
            <div className="flex-1 min-h-[140px] px-1 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="px-2 text-[11px] text-[var(--text-muted)] tracking-wider mb-1">
                INCOME · REVENUE / NET
              </div>
              <ResponsiveContainer width="100%" height="85%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(42,45,56,0.7)" vertical={false} />
                  <XAxis dataKey="period" tick={{ fill: "#9AA0A6", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: "#9AA0A6", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    tickFormatter={(v) => fmtCompact(Number(v), 1)}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#1E2028",
                      border: "1px solid #2A2D38",
                      fontSize: 11,
                      fontFamily: "IBM Plex Mono, monospace",
                    }}
                    formatter={(value) => fmtCompact(Number(value), 2)}
                  />
                  <Legend wrapperStyle={{ fontSize: 10, color: "#9AA0A6" }} />
                  <Bar dataKey="revenue" name="Revenue" fill="#F5A623" radius={0} />
                  <Bar dataKey="net_income" name="Net income" fill="#10B981" radius={0} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {(data?.filings?.length ?? 0) > 0 && (
            <div className="shrink-0 border-t px-3 py-2" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] text-[var(--text-muted)] tracking-wider mb-1">SEC FILINGS</div>
              <ul className="space-y-1">
                {data!.filings!.slice(0, 5).map((f, i) => (
                  <li key={`${f.form}-${f.filed_at}-${i}`} className="flex gap-2">
                    <span className="text-[var(--accent-amber)] w-10 shrink-0">{f.form ?? "—"}</span>
                    <span className="text-[var(--text-muted)] tabular shrink-0">{f.filed_at ?? ""}</span>
                    {f.url ? (
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate hover:text-[var(--accent-amber)]"
                      >
                        open
                      </a>
                    ) : (
                      <span className="text-[var(--text-muted)]">—</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </PanelChrome>
  );
}
