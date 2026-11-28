"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { FundamentalsResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { fetchFundamentals } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

function fmt(n: number | null | undefined, digits = 2): string {
  if (n == null) return "—";
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return n.toFixed(digits);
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

  const rows: [string, string][] = [
    ["PE", fmt(data?.pe)],
    ["EPS", fmt(data?.eps)],
    ["Rev TTM", fmt(data?.revenue_ttm, 0)],
    ["Mkt cap", fmt(data?.market_cap, 0)],
    ["Employees", data?.employees != null ? data.employees.toLocaleString() : "—"],
  ];

  return (
    <PanelChrome title={`FA · ${ticker}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <table className="w-full text-xs font-mono tabular">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k} className="border-t" style={{ borderColor: "var(--border-subtle)" }}>
                <td className="px-3 py-1.5 text-[var(--text-muted)]">{k}</td>
                <td className="px-3 py-1.5 text-right">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PanelChrome>
  );
}
