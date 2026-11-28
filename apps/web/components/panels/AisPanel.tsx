"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AisResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchAis } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ bbox?: string }>;

export function AisPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const bbox = props.params?.bbox;
  const [data, setData] = useState<AisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchAis(bbox);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "AIS failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bbox, setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title="AIS" meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-xs">
          <div
            className="px-2 py-1 border-b text-[10px] text-[var(--text-muted)] tracking-wider"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            BBOX {data?.bbox?.map((n) => fmtNum(n, 2)).join(", ") ?? "—"} ·{" "}
            {(data?.vessels ?? []).length} vessels
          </div>
          <table className="w-full tabular">
            <thead>
              <tr className="text-[10px] text-[var(--text-muted)] tracking-wider">
                <th className="text-left px-2 py-1 font-normal">MMSI</th>
                <th className="text-left px-2 py-1 font-normal">NAME</th>
                <th className="text-right px-2 py-1 font-normal">SOG</th>
                <th className="text-right px-2 py-1 font-normal">COG</th>
                <th className="text-right px-2 py-1 font-normal">LAT</th>
                <th className="text-right px-2 py-1 font-normal">LON</th>
              </tr>
            </thead>
            <tbody>
              {(data?.vessels ?? []).slice(0, 80).map((v) => (
                <tr
                  key={v.mmsi}
                  className="border-t hover:bg-[var(--bg-elevated)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <td className="px-2 py-1 text-[var(--accent-amber)]">{v.mmsi}</td>
                  <td className="px-2 py-1 max-w-[140px] truncate">{v.name ?? "—"}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(v.sog, 1)}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(v.cog, 0)}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(v.lat, 3)}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(v.lon, 3)}</td>
                </tr>
              ))}
              {!data?.vessels?.length && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-[var(--text-muted)]">
                    No vessels in bbox
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </PanelChrome>
  );
}
