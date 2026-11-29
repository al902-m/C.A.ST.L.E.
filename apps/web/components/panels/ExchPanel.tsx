"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { MarketExchangeRow, MarketExchangesResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchExchanges } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps;

export function ExchPanel(_props: Props) {
  const { setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const [data, setData] = useState<MarketExchangesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchExchanges();
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "EXCH failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setLastCacheHit, setLastProvider]);

  const rows = data?.exchanges ?? [];

  return (
    <PanelChrome title="EXCH · VENUES" meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={12} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2 py-1 border-b text-[10px] tracking-[0.14em] text-[var(--text-muted)] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            EXCH · major venues · linked country index (Stooq delayed)
          </div>
          <div
            className="grid grid-cols-[64px_1fr_40px_72px_64px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>CODE</span>
            <span>NAME</span>
            <span>CC</span>
            <span className="text-right">INDEX</span>
            <span className="text-right">CHG%</span>
          </div>
          <div className="flex-1 overflow-auto min-h-0">
            {rows.map((r: MarketExchangeRow) => {
              const chg = r.change_pct;
              const tone =
                chg == null
                  ? "var(--text-muted)"
                  : chg >= 0
                    ? "var(--semantic-up)"
                    : "var(--semantic-down)";
              return (
                <button
                  key={r.code}
                  type="button"
                  className="grid grid-cols-[64px_1fr_40px_72px_64px] gap-0 px-2 py-1.5 border-b w-full text-left hover:bg-[var(--bg-elevated)] tabular"
                  style={{ borderColor: "var(--border-subtle)" }}
                  onClick={() => focusPanel("IDX", null, [r.country])}
                  title={`${r.index_label} · open IDX`}
                >
                  <span className="text-[var(--accent-amber)]">{r.code}</span>
                  <span className="truncate pr-2">{r.name}</span>
                  <span className="text-[var(--text-muted)]">{r.country}</span>
                  <span className="text-right">{fmtNum(r.last, 2)}</span>
                  <span className="text-right" style={{ color: tone }}>
                    {chg == null ? "—" : `${chg >= 0 ? "+" : ""}${fmtNum(chg, 2)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
