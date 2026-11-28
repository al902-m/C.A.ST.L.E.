"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AirAircraft, AirResponse } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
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
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchAir(bbox, cargo);
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "AIR failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bbox, cargo, setLastCacheHit, setLastProvider]);

  const aircraft = data?.aircraft ?? [];

  return (
    <PanelChrome title={`AIR · ${(data?.filter || "cargo").toUpperCase()}`} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-xs min-h-0">
          <div
            className="px-2 py-1 border-b text-[10px] text-[var(--text-muted)] tracking-wider shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            ADS-B · cargo callsign filter · {aircraft.length} tracks
            {loading ? " · UPDATING" : ""}
          </div>
          <div
            className="grid grid-cols-[72px_64px_1fr_56px_56px_48px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-wider border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>CS</span>
            <span>ICAO</span>
            <span>COUNTRY</span>
            <span className="text-right">ALT m</span>
            <span className="text-right">GS m/s</span>
            <span className="text-right">HDG</span>
          </div>
          <div className="flex-1 min-h-0">
            <VirtualList
              items={aircraft}
              rowHeight={28}
              empty={
                <div className="px-3 py-4 text-[var(--text-muted)]">
                  No aircraft (try AIR ALL or widen bbox)
                </div>
              }
              renderRow={(a: AirAircraft) => (
                <div
                  className="grid grid-cols-[72px_64px_1fr_56px_56px_48px] gap-0 px-2 py-1 border-b h-full items-center tabular"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-[var(--accent-amber)] truncate">{a.callsign ?? "—"}</span>
                  <span className="truncate">{a.icao24}</span>
                  <span className="text-[var(--text-muted)] truncate pr-2">{a.origin_country ?? "—"}</span>
                  <span className="text-right">{fmtNum(a.altitude_m, 0)}</span>
                  <span className="text-right">{fmtNum(a.velocity_ms, 1)}</span>
                  <span className="text-right">{fmtNum(a.heading, 0)}</span>
                </div>
              )}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
