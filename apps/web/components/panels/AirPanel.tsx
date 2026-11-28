"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AirResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchAir } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ bbox?: string; cargo?: boolean }>;

export function AirPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const bbox = props.params?.bbox;
  const cargo = props.params?.cargo !== false;
  const [data, setData] = useState<AirResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchAir(bbox, cargo);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "AIR failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bbox, cargo, setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title={`AIR · ${(data?.filter || "cargo").toUpperCase()}`} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-xs">
          <div
            className="px-2 py-1 border-b text-[10px] text-[var(--text-muted)] tracking-wider"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            OpenSky · cargo callsign filter · {(data?.aircraft ?? []).length} tracks
          </div>
          <table className="w-full tabular">
            <thead>
              <tr className="text-[10px] text-[var(--text-muted)] tracking-wider">
                <th className="text-left px-2 py-1 font-normal">CS</th>
                <th className="text-left px-2 py-1 font-normal">ICAO</th>
                <th className="text-left px-2 py-1 font-normal">COUNTRY</th>
                <th className="text-right px-2 py-1 font-normal">ALT m</th>
                <th className="text-right px-2 py-1 font-normal">GS m/s</th>
                <th className="text-right px-2 py-1 font-normal">HDG</th>
              </tr>
            </thead>
            <tbody>
              {(data?.aircraft ?? []).slice(0, 80).map((a) => (
                <tr
                  key={a.icao24}
                  className="border-t hover:bg-[var(--bg-elevated)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <td className="px-2 py-1 text-[var(--accent-amber)]">{a.callsign ?? "—"}</td>
                  <td className="px-2 py-1">{a.icao24}</td>
                  <td className="px-2 py-1 text-[var(--text-muted)] truncate max-w-[100px]">
                    {a.origin_country ?? "—"}
                  </td>
                  <td className="px-2 py-1 text-right">{fmtNum(a.altitude_m, 0)}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(a.velocity_ms, 1)}</td>
                  <td className="px-2 py-1 text-right">{fmtNum(a.heading, 0)}</td>
                </tr>
              ))}
              {!data?.aircraft?.length && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-[var(--text-muted)]">
                    No aircraft (try AIR ALL or widen bbox)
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
