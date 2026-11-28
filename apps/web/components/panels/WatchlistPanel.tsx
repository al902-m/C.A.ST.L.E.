"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { QuoteResponse } from "@castle/shared";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { Sparkline } from "@/components/charts/Sparkline";
import { useShell } from "@/components/shell/ShellContext";
import { useQuoteStream } from "@/hooks/useQuoteStream";
import { fetchBars, fetchQuote } from "@/lib/api";
import { chgColor, fmtNum, fmtPct, fmtVol } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Row = {
  ticker: string;
  last: number | null;
  change: number | null;
  change_pct: number | null;
  volume: number | null;
  spark: number[];
};

const colHelper = createColumnHelper<Row>();

export function WatchlistPanel(_props: IDockviewPanelProps) {
  const {
    watchlist,
    activeTicker,
    setActiveTicker,
    focusPanel,
    setLastCacheHit,
    setLastProvider,
    streamHealth,
  } = useShell();
  const { live, flashed } = useQuoteStream(watchlist);
  const [quotes, setQuotes] = useState<Record<string, QuoteResponse | null>>({});
  const [sparks, setSparks] = useState<Record<string, number[]>>({});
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
              // 1M bars for sparks — 1Y stampeded cold WL open (Al: lag = defect)
              const [q, bars] = await Promise.all([fetchQuote(t), fetchBars(t, "1M")]);
              const spark = (bars.bars ?? []).map((b) => b.c).filter((c) => c != null);
              // downsample for density
              const step = Math.max(1, Math.floor(spark.length / 48));
              const sampled = spark.filter((_, i) => i % step === 0);
              return [t, q, sampled] as const;
            } catch {
              return [t, null, [] as number[]] as const;
            }
          }),
        );
        if (cancelled) return;
        const qMap: Record<string, QuoteResponse | null> = {};
        const sMap: Record<string, number[]> = {};
        for (const [t, q, spark] of entries) {
          qMap[t] = q;
          sMap[t] = spark;
        }
        setQuotes(qMap);
        setSparks(sMap);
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

  const rows: Row[] = useMemo(
    () =>
      watchlist.map((t) => {
        const q = quotes[t];
        const liveQ = live[t];
        return {
          ticker: t,
          last: liveQ?.last ?? q?.last ?? null,
          change: q?.change ?? null,
          change_pct: liveQ?.change_pct ?? q?.change_pct ?? null,
          volume: liveQ?.volume ?? q?.volume ?? null,
          spark: sparks[t] ?? [],
        };
      }),
    [watchlist, quotes, live, sparks],
  );

  const columns = useMemo(
    () => [
      colHelper.accessor("ticker", {
        header: "Ticker",
        cell: (info) => info.getValue(),
        size: 64,
      }),
      colHelper.accessor("last", {
        header: "Last",
        cell: (info) => fmtNum(info.getValue()),
        size: 72,
      }),
      colHelper.accessor("change", {
        header: "Chg",
        cell: (info) => {
          const v = info.getValue();
          return (
            <span style={{ color: chgColor(v) }}>
              {v == null ? "—" : `${v > 0 ? "+" : ""}${fmtNum(v)}`}
            </span>
          );
        },
        size: 64,
      }),
      colHelper.accessor("change_pct", {
        header: "% Chg",
        cell: (info) => {
          const v = info.getValue();
          return <span style={{ color: chgColor(v) }}>{fmtPct(v)}</span>;
        },
        size: 64,
      }),
      colHelper.accessor("volume", {
        header: "Volume",
        cell: (info) => fmtVol(info.getValue()),
        size: 72,
      }),
      colHelper.accessor("spark", {
        header: "52W",
        cell: (info) => <Sparkline values={info.getValue()} />,
        size: 80,
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const anyMeta = Object.values(quotes).find((q) => q)?.meta ?? null;
  const badgeMode =
    streamHealth === "LIVE" ? "WS·LIVE" : streamHealth === "POLL" ? "POLL" : streamHealth;

  return (
    <PanelChrome
      title={`WL · ${badgeMode}`}
      meta={anyMeta}
      error={error}
    >
      {loading ? (
        <Skeleton rows={8} />
      ) : (
        <table className="w-full text-[13px] font-mono tabular">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="text-[var(--text-muted)] text-left">
                {hg.headers.map((h) => (
                  <th
                    key={h.id}
                    className={`px-2 py-1 font-medium ${h.id === "ticker" ? "" : "text-right"}`}
                    style={{ width: h.getSize() }}
                  >
                    {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => {
              const t = row.original.ticker;
              const active = t === activeTicker;
              const flash = flashed.has(t);
              const flashDir = (row.original.change_pct ?? 0) >= 0;
              return (
                <tr
                  key={row.id}
                  className="cursor-pointer border-t hover:bg-[var(--bg-elevated)] transition-colors duration-150"
                  style={{
                    borderColor: "var(--border-subtle)",
                    background: flash
                      ? flashDir
                        ? "rgba(16,185,129,0.22)"
                        : "rgba(239,68,68,0.22)"
                      : active
                        ? "rgba(245,166,35,0.08)"
                        : undefined,
                    boxShadow: active ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                    transition: "background-color 180ms ease-out",
                  }}
                  onClick={() => {
                    setActiveTicker(t);
                    focusPanel("GP", t);
                  }}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={`px-2 py-1.5 ${cell.column.id === "ticker" ? "" : "text-right"}`}
                      style={{
                        color:
                          cell.column.id === "ticker" && active
                            ? "var(--accent-amber)"
                            : undefined,
                      }}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </PanelChrome>
  );
}
