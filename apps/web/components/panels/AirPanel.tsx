"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AirAircraft, AirResponse } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { useShell } from "@/components/shell/ShellContext";
import { fetchAir } from "@/lib/api";
import {
  getHardwareState,
  graphicsFromState,
  prefersGpuCompositing,
  type GraphicsBudgets,
} from "@/lib/desktopHardware";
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
  const [gpuCompositing, setGpuCompositing] = useState(false);
  const [gfx, setGfx] = useState<GraphicsBudgets>(() => graphicsFromState(null));

  useEffect(() => {
    let cancelled = false;
    void getHardwareState().then((s) => {
      if (cancelled) return;
      setGpuCompositing(prefersGpuCompositing(s));
      setGfx(graphicsFromState(s));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;

    const load = async (showSkeleton: boolean) => {
      if (showSkeleton && !data) setLoading(true);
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
    };

    void load(true);
    // Graphics profile refresh — Max smoother AIR traffic, Efficiency slower
    timer = window.setInterval(() => void load(false), gfx.airRefreshMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // data intentionally omitted — interval cadence from gfx only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bbox, cargo, gfx.airRefreshMs, setLastCacheHit, setLastProvider]);

  const aircraft = (data?.aircraft ?? []).slice(0, gfx.airRowLimit);

  return (
    <PanelChrome title={`AIR · ${(data?.filter || "cargo").toUpperCase()}`} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div
          className="h-full flex flex-col font-mono text-[13px] min-h-0"
          style={
            gpuCompositing
              ? { transform: "translateZ(0)", willChange: "transform" }
              : undefined
          }
          data-castle-gpu={gpuCompositing ? "1" : "0"}
        >
          <div
            className="px-2 py-1 border-b text-[11px] text-[var(--text-muted)] tracking-wider shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            ADS-B · cargo callsign filter · {aircraft.length}/{gfx.airRowLimit} · refresh{" "}
            {Math.round(gfx.airRefreshMs / 1000)}s
            {gpuCompositing ? " · GPU" : ""}
            {loading ? " · UPDATING" : ""}
          </div>
          <div
            className="grid grid-cols-[72px_64px_1fr_56px_56px_48px] gap-0 px-2 py-1 text-[11px] text-[var(--text-muted)] tracking-wider border-b shrink-0"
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
