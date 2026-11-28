"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { MacroSeriesResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { fetchMacroSeries } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ seriesId?: string }>;

export function MacroPanel(props: Props) {
  const { macroSeries, setLastCacheHit, setLastProvider } = useShell();
  const seriesId = (props.params?.seriesId || macroSeries || "CPIAUCSL").toUpperCase();
  const [data, setData] = useState<MacroSeriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchMacroSeries(seriesId);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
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

  const recent = (data?.points ?? []).slice(-12).reverse();

  return (
    <PanelChrome title={`MACRO · ${seriesId}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton />
      ) : (
        <div className="p-3 font-mono text-xs space-y-2">
          <div className="text-sm text-[var(--text-primary)]">{data?.title ?? seriesId}</div>
          <div className="text-[var(--text-muted)]">
            {[data?.units, data?.frequency].filter(Boolean).join(" · ")}
          </div>
          <table className="w-full tabular">
            <thead>
              <tr className="text-[var(--text-muted)] text-left">
                <th className="py-1 font-medium">Date</th>
                <th className="py-1 font-medium text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((p) => (
                <tr key={p.date} className="border-t" style={{ borderColor: "var(--border-subtle)" }}>
                  <td className="py-1">{p.date}</td>
                  <td className="py-1 text-right">{p.value != null ? p.value.toFixed(3) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PanelChrome>
  );
}
