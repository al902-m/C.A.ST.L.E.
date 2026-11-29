"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { MarketIndexRow, MarketIndicesResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchIndices } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ region?: string }>;

const REGIONS = ["ALL", "AMERICAS", "EMEA", "APAC"] as const;

export function IdxPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const initial = (props.params?.region || "ALL").toUpperCase();
  const [region, setRegion] = useState(initial);
  const [data, setData] = useState<MarketIndicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (props.params?.region) setRegion(props.params.region.toUpperCase());
  }, [props.params?.region]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchIndices(region === "ALL" ? null : region);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "IDX failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [region, setLastCacheHit, setLastProvider]);

  const rows = data?.indices ?? [];

  return (
    <PanelChrome title={`IDX · ${region}`} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={12} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="flex items-center border-b shrink-0 text-[10px] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {REGIONS.map((r) => {
              const on = region === r;
              return (
                <button
                  key={r}
                  type="button"
                  className="px-2.5 py-1.5 border-r"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: on ? "var(--accent-amber)" : "var(--text-muted)",
                    boxShadow: on ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                  }}
                  onClick={() => setRegion(r)}
                >
                  {r}
                </button>
              );
            })}
            <span className="ml-auto px-2 text-[var(--text-muted)] truncate">
              Country equity totals · Stooq delayed
            </span>
          </div>
          <div
            className="grid grid-cols-[72px_1fr_40px_72px_64px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>ID</span>
            <span>INDEX</span>
            <span>CC</span>
            <span className="text-right">LAST</span>
            <span className="text-right">CHG%</span>
          </div>
          <div className="flex-1 overflow-auto min-h-0">
            {rows.map((r: MarketIndexRow) => {
              const chg = r.change_pct;
              const tone =
                chg == null
                  ? "var(--text-muted)"
                  : chg >= 0
                    ? "var(--semantic-up)"
                    : "var(--semantic-down)";
              return (
                <div
                  key={r.id}
                  className="grid grid-cols-[72px_1fr_40px_72px_64px] gap-0 px-2 py-1.5 border-b tabular"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-[var(--accent-amber)] truncate">{r.id}</span>
                  <span className="truncate pr-2">{r.label}</span>
                  <span className="text-[var(--text-muted)]">{r.country}</span>
                  <span className="text-right">{fmtNum(r.last, 2)}</span>
                  <span className="text-right" style={{ color: tone }}>
                    {chg == null ? "—" : `${chg >= 0 ? "+" : ""}${fmtNum(chg, 2)}`}
                  </span>
                </div>
              );
            })}
            {!rows.length && (
              <div className="px-3 py-4 text-[var(--text-muted)]">No index quotes</div>
            )}
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
