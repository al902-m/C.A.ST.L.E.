"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { FundamentalsResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { fetchFundamentals } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

export function DesPanel(props: Props) {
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
        if (!cancelled) setError(err instanceof Error ? err.message : "DES failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title={`DES · ${ticker}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <div className="p-3 font-mono text-xs space-y-2">
          <div className="text-sm text-[var(--text-primary)]">{data?.name ?? ticker}</div>
          <div className="text-[var(--text-muted)]">
            {[data?.sector, data?.industry, data?.exchange].filter(Boolean).join(" · ") || "—"}
          </div>
          <p className="leading-relaxed text-[var(--text-primary)] line-clamp-8">
            {data?.description ?? "No description"}
          </p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular pt-2">
            <dt className="text-[var(--text-muted)]">Mkt cap</dt>
            <dd>{data?.market_cap != null ? data.market_cap.toLocaleString() : "—"}</dd>
            <dt className="text-[var(--text-muted)]">Website</dt>
            <dd className="truncate">{data?.website ?? "—"}</dd>
          </dl>
        </div>
      )}
    </PanelChrome>
  );
}
