"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { ScreenerFilters, ScreenerResponse } from "@castle/shared";
import { useCallback, useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchScreener } from "@/lib/api";
import { fmtCompact, fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{
  sector?: string;
  industry?: string;
  minMarketCap?: number;
  maxPe?: number;
}>;

function parseNum(raw: string): number | null {
  const t = raw.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function EqsPanel(props: Props) {
  const { setActiveTicker, focusPanel, setLastCacheHit, setLastProvider } = useShell();
  const [sector, setSector] = useState(props.params?.sector || "");
  const [industry, setIndustry] = useState(props.params?.industry || "");
  const [minMcap, setMinMcap] = useState(
    props.params?.minMarketCap != null ? String(props.params.minMarketCap) : "",
  );
  const [maxPe, setMaxPe] = useState(
    props.params?.maxPe != null ? String(props.params.maxPe) : "",
  );
  const [data, setData] = useState<ScreenerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Sync CMD args into filters when panel params change
  useEffect(() => {
    if (props.params?.sector) setSector(props.params.sector);
    if (props.params?.industry) setIndustry(props.params.industry);
    if (props.params?.minMarketCap != null) setMinMcap(String(props.params.minMarketCap));
    if (props.params?.maxPe != null) setMaxPe(String(props.params.maxPe));
  }, [props.params?.sector, props.params?.industry, props.params?.minMarketCap, props.params?.maxPe]);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    const filters: ScreenerFilters = {
      sector: sector.trim() || null,
      industry: industry.trim() || null,
      min_market_cap: parseNum(minMcap),
      max_pe: parseNum(maxPe),
      limit: 50,
    };
    try {
      const d = await fetchScreener(filters);
      setData(d);
      setLastCacheHit(Boolean(d.meta.cached));
      setLastProvider(d.meta.provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : "EQS failed");
    } finally {
      setLoading(false);
    }
  }, [sector, industry, minMcap, maxPe, setLastCacheHit, setLastProvider]);

  useEffect(() => {
    void run();
  }, [run]);

  return (
    <PanelChrome title="EQS · SCREENER" meta={data?.meta} error={error}>
      <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
        <form
          className="shrink-0 grid grid-cols-2 lg:grid-cols-5 gap-2 p-2 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">SECTOR</span>
            <input
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              placeholder="Technology"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">INDUSTRY</span>
            <input
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="Semiconductors"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">MIN MCAP</span>
            <input
              value={minMcap}
              onChange={(e) => setMinMcap(e.target.value)}
              placeholder="1e10"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border tabular"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">MAX PE</span>
            <input
              value={maxPe}
              onChange={(e) => setMaxPe(e.target.value)}
              placeholder="40"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border tabular"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full px-2 py-1 text-[var(--accent-amber)] border hover:bg-[var(--bg-elevated)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              RUN
            </button>
          </div>
        </form>

        {data?.fmp_budget_remaining != null && (
          <div className="px-2 py-1 text-[11px] text-[var(--text-muted)] border-b" style={{ borderColor: "var(--border-subtle)" }}>
            FMP remaining {data.fmp_budget_remaining}/250 · {data.rows.length} hits · cache-first
          </div>
        )}

        {loading ? (
          <Skeleton rows={10} />
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full tabular">
              <thead>
                <tr className="text-[var(--text-muted)] text-left text-[11px] tracking-wider">
                  <th className="px-2 py-1">TICKER</th>
                  <th className="px-2 py-1">NAME</th>
                  <th className="px-2 py-1">SECTOR</th>
                  <th className="px-2 py-1 text-right">MCAP</th>
                  <th className="px-2 py-1 text-right">PRICE</th>
                  <th className="px-2 py-1 text-right">PE</th>
                  <th className="px-2 py-1 text-right">SRC</th>
                </tr>
              </thead>
              <tbody>
                {(data?.rows ?? []).map((r) => (
                  <tr
                    key={r.ticker}
                    className="border-t cursor-pointer hover:bg-[var(--bg-elevated)]"
                    style={{ borderColor: "var(--border-subtle)" }}
                    onClick={() => {
                      setActiveTicker(r.ticker);
                      focusPanel("DES", r.ticker);
                    }}
                  >
                    <td className="px-2 py-1.5 text-[var(--accent-amber)]">{r.ticker}</td>
                    <td className="px-2 py-1.5 truncate max-w-[140px]">{r.name ?? "—"}</td>
                    <td className="px-2 py-1.5 text-[var(--text-muted)] truncate max-w-[120px]">
                      {r.sector ?? "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right">{fmtCompact(r.market_cap, 1)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.price)}</td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(r.pe)}</td>
                    <td className="px-2 py-1.5 text-right text-[var(--text-muted)] text-[11px]">
                      {(r.source || "").toUpperCase()}
                    </td>
                  </tr>
                ))}
                {(data?.rows?.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-[var(--text-muted)] text-center">
                      No matches — loosen filters or warm FA/DES cache
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PanelChrome>
  );
}
