"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { FundamentalsResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchFundamentals } from "@/lib/api";
import { fmtCompact, fmtNum } from "@/lib/format";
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

  const ratios = data?.ratios;
  const edgarBrowse =
    data?.cik != null
      ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${data.cik}&type=10-&dateb=&owner=include&count=10`
      : null;

  return (
    <PanelChrome title={`DES · ${ticker}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <div className="p-3 font-mono text-[13px] space-y-3">
          <div>
            <div className="text-sm text-[var(--text-primary)]">{data?.name ?? ticker}</div>
            <div className="text-[var(--text-muted)]">
              {[data?.sector, data?.industry, data?.exchange].filter(Boolean).join(" · ") || "—"}
            </div>
          </div>

          <p className="leading-relaxed text-[var(--text-primary)] line-clamp-10">
            {data?.description ?? "No description"}
          </p>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular">
            <dt className="text-[var(--text-muted)]">Mkt cap</dt>
            <dd>{fmtCompact(data?.market_cap, 2)}</dd>
            <dt className="text-[var(--text-muted)]">PE / EPS</dt>
            <dd>
              {fmtNum(ratios?.pe ?? data?.pe)} / {fmtNum(ratios?.eps ?? data?.eps)}
            </dd>
            <dt className="text-[var(--text-muted)]">Employees</dt>
            <dd>{data?.employees != null ? data.employees.toLocaleString() : "—"}</dd>
            <dt className="text-[var(--text-muted)]">Website</dt>
            <dd className="truncate">
              {data?.website ? (
                <a
                  href={data.website.startsWith("http") ? data.website : `https://${data.website}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-[var(--accent-amber)]"
                >
                  {data.website}
                </a>
              ) : (
                "—"
              )}
            </dd>
            <dt className="text-[var(--text-muted)]">CIK</dt>
            <dd className="tabular">{data?.cik ?? "—"}</dd>
          </dl>

          {(data?.filings?.length || edgarBrowse) && (
            <div className="border-t pt-2 space-y-1" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] text-[var(--text-muted)] tracking-wider">SEC</div>
              {edgarBrowse && (
                <a
                  href={edgarBrowse}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-[var(--accent-amber)] hover:underline"
                >
                  EDGAR company filings →
                </a>
              )}
              {(data?.filings ?? []).slice(0, 4).map((f, i) => (
                <div key={`${f.form}-${i}`} className="flex gap-2">
                  <span className="text-[var(--accent-amber)] w-10">{f.form}</span>
                  <span className="text-[var(--text-muted)]">{f.filed_at}</span>
                  {f.url && (
                    <a href={f.url} target="_blank" rel="noreferrer" className="hover:text-[var(--accent-amber)]">
                      link
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </PanelChrome>
  );
}
