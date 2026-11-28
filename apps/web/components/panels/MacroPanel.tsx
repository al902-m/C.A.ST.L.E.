"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { MacroSeriesResponse, YieldCurveResponse } from "@castle/shared";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useShell } from "@/components/shell/ShellContext";
import { fetchMacroSeries, fetchYieldCurve } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ seriesId?: string }>;

const PRESETS: { id: string; label: string }[] = [
  { id: "CPIAUCSL", label: "CPI" },
  { id: "FEDFUNDS", label: "Fed" },
  { id: "DGS10", label: "10Y" },
  { id: "FXUSDCAD", label: "BoC FX" },
];

const CURVE_FOCUS = new Set(["2Y", "5Y", "10Y", "30Y"]);

export function MacroPanel(props: Props) {
  const { macroSeries, setMacroSeries, setLastCacheHit, setLastProvider } = useShell();
  // Prefer shell context so preset buttons re-fetch; CMD args seed via params once.
  const seriesId = (macroSeries || props.params?.seriesId || "CPIAUCSL").toUpperCase();
  const [data, setData] = useState<MacroSeriesResponse | null>(null);
  const [curve, setCurve] = useState<YieldCurveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (props.params?.seriesId && props.params.seriesId.toUpperCase() !== macroSeries) {
      setMacroSeries(props.params.seriesId.toUpperCase());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.params?.seriesId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [d, yc] = await Promise.all([fetchMacroSeries(seriesId), fetchYieldCurve()]);
        if (cancelled) return;
        setData(d);
        setCurve(yc);
        setLastCacheHit(Boolean(d.meta.cached || yc.meta.cached));
        setLastProvider(d.meta.provider || yc.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "MACRO failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seriesId, setLastCacheHit, setLastProvider]);

  const curvePoints = useMemo(() => {
    const pts = curve?.points ?? [];
    const focused = pts.filter((p) => CURVE_FOCUS.has(p.tenor));
    return (focused.length ? focused : pts).map((p) => ({
      tenor: p.tenor,
      value: p.value ?? 0,
    }));
  }, [curve]);

  const seriesChart = useMemo(
    () =>
      (data?.points ?? [])
        .filter((p) => p.value != null)
        .slice(-60)
        .map((p) => ({ date: p.date.slice(0, 7), value: p.value as number })),
    [data],
  );

  const recent = (data?.points ?? []).filter((p) => p.value != null).slice(-8).reverse();

  return (
    <PanelChrome title={`MACRO · ${seriesId}`} meta={data?.meta ?? curve?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
          <div
            className="flex flex-wrap gap-1 px-2 py-1.5 border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setMacroSeries(p.id)}
                className="px-1.5 py-0.5 tracking-wider"
                style={{
                  color: seriesId === p.id ? "var(--accent-amber)" : "var(--text-muted)",
                  boxShadow: seriesId === p.id ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                }}
              >
                {p.label}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-[var(--text-muted)] self-center">
              UST 2Y/5Y/10Y/30Y
            </span>
          </div>

          <div className="grid grid-rows-2 flex-1 min-h-0">
            <div className="min-h-[120px] border-b px-1 pt-1" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="px-2 text-[11px] text-[var(--text-muted)] tracking-wider">YIELD CURVE</div>
              <ResponsiveContainer width="100%" height="85%">
                <LineChart data={curvePoints} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(42,45,56,0.7)" />
                  <XAxis dataKey="tenor" tick={{ fill: "#9AA0A6", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={["auto", "auto"]}
                    tick={{ fill: "#9AA0A6", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    width={36}
                    tickFormatter={(v) => fmtNum(Number(v), 2)}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#1E2028",
                      border: "1px solid #2A2D38",
                      fontSize: 11,
                    }}
                    formatter={(v) => [`${fmtNum(Number(v), 3)}%`, "yield"]}
                  />
                  <Line type="monotone" dataKey="value" stroke="#F5A623" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="min-h-[120px] px-1 pt-1 flex flex-col">
              <div className="px-2 text-[11px] text-[var(--text-muted)] tracking-wider">
                {data?.title ?? seriesId}
                {data?.units ? ` · ${data.units}` : ""}
              </div>
              <div className="flex-1 min-h-[80px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={seriesChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(42,45,56,0.7)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: "#9AA0A6", fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: "#9AA0A6", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={40}
                      tickFormatter={(v) => fmtNum(Number(v), 1)}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#1E2028",
                        border: "1px solid #2A2D38",
                        fontSize: 11,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#10B981"
                      fill="rgba(16,185,129,0.15)"
                      strokeWidth={1.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <table className="w-full tabular px-2 shrink-0">
                <tbody>
                  {recent.slice(0, 4).map((p) => (
                    <tr key={p.date} className="border-t" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-0.5 px-2 text-[var(--text-muted)]">{p.date}</td>
                      <td className="py-0.5 px-2 text-right">{fmtNum(p.value, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
