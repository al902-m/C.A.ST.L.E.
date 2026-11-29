"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AirAircraft, AirResponse } from "@castle/shared";
import { useEffect, useMemo, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { OledWorldMap, type OledMapMarker } from "@/components/maps/OledWorldMap";
import { useShell } from "@/components/shell/ShellContext";
import { fetchAir } from "@/lib/api";
import { enrichAirClient, roleLabel } from "@/lib/airMeta";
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
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
    timer = window.setInterval(() => void load(false), gfx.airRefreshMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bbox, cargo, gfx.airRefreshMs, setLastCacheHit, setLastProvider]);

  const aircraft = useMemo(
    () =>
      (data?.aircraft ?? [])
        .slice(0, gfx.airRowLimit)
        .map(enrichAirClient),
    [data?.aircraft, gfx.airRowLimit],
  );

  const selected = useMemo(
    () => aircraft.find((a) => a.icao24 === selectedId) ?? null,
    [aircraft, selectedId],
  );

  const markers: OledMapMarker[] = useMemo(
    () =>
      aircraft
        .filter((a) => a.lat != null && a.lon != null)
        .map((a) => ({
          id: a.icao24,
          lat: a.lat!,
          lon: a.lon!,
          color: a.cargo || a.role === "cargo" ? "var(--risk-maritime)" : "var(--accent-amber)",
          label: a.callsign || a.icao24,
          r: selectedId === a.icao24 ? 1.9 : 1.25,
        })),
    [aircraft, selectedId],
  );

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
            className="px-2 py-1 border-b text-[10px] text-[var(--text-muted)] tracking-[0.14em] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            ADS-B · track plot · cargo/pax heuristic · {aircraft.length}/{gfx.airRowLimit} ·{" "}
            {Math.round(gfx.airRefreshMs / 1000)}s
            {gpuCompositing ? " · GPU" : ""}
            {loading ? " · UPDATING" : ""}
          </div>

          <div
            className="border-b min-h-[160px] h-[38%] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <OledWorldMap
              markers={markers}
              selectedId={selectedId}
              onSelect={setSelectedId}
              label="AIR aircraft map"
              hint="AIR · OLED"
              markerLimit={gfx.mapMarkerLimit}
            />
          </div>

          {selected ? <FlightDetail aircraft={selected} onClose={() => setSelectedId(null)} /> : null}

          <div
            className="grid grid-cols-[72px_56px_1fr_48px_56px_48px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>CS</span>
            <span>ROLE</span>
            <span>OPERATOR</span>
            <span className="text-right">TYPE</span>
            <span className="text-right">ALT</span>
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
              renderRow={(a: AirAircraft) => {
                const on = selectedId === a.icao24;
                return (
                  <button
                    type="button"
                    className="grid grid-cols-[72px_56px_1fr_48px_56px_48px] gap-0 px-2 py-1 border-b h-full items-center tabular w-full text-left hover:bg-[var(--bg-elevated)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      boxShadow: on ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                    }}
                    onClick={() => setSelectedId(a.icao24)}
                  >
                    <span className="text-[var(--accent-amber)] truncate">{a.callsign ?? "—"}</span>
                    <span
                      className="truncate text-[11px] tracking-wider"
                      style={{
                        color:
                          a.role === "cargo" || a.cargo
                            ? "var(--risk-maritime)"
                            : a.role === "passenger"
                              ? "var(--text-muted)"
                              : "var(--text-muted)",
                      }}
                    >
                      {roleLabel(a.role, a.cargo)}
                    </span>
                    <span className="text-[var(--text-muted)] truncate pr-2">
                      {a.operator ?? a.origin_country ?? "—"}
                    </span>
                    <span className="text-right truncate">{a.aircraft_type ?? "—"}</span>
                    <span className="text-right">{fmtNum(a.altitude_m, 0)}</span>
                    <span className="text-right">{fmtNum(a.heading, 0)}</span>
                  </button>
                );
              }}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}

function FlightDetail({
  aircraft: a,
  onClose,
}: {
  aircraft: AirAircraft;
  onClose: () => void;
}) {
  const role = roleLabel(a.role, a.cargo);
  return (
    <div
      className="border-b shrink-0 px-2.5 py-2 space-y-1.5"
      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
    >
      <div className="flex items-center gap-2 text-[10px] tracking-[0.14em]">
        <span className="text-[var(--text-muted)]">FLIGHT · selected track</span>
        <span
          className="px-1.5 py-0.5 border tracking-wider"
          style={{
            borderColor: "var(--border-subtle)",
            color:
              a.role === "cargo" || a.cargo
                ? "var(--risk-maritime)"
                : a.role === "passenger"
                  ? "var(--accent-amber)"
                  : "var(--text-muted)",
          }}
        >
          {role}
        </span>
        <button
          type="button"
          className="ml-auto text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
          onClick={onClose}
        >
          CLOSE
        </button>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
        <div>
          <span className="text-[var(--text-muted)] tracking-wider text-[10px]">CALLSIGN </span>
          <span className="text-[var(--accent-amber)]">{a.callsign ?? "—"}</span>
        </div>
        <div>
          <span className="text-[var(--text-muted)] tracking-wider text-[10px]">ICAO24 </span>
          <span className="tabular">{a.icao24}</span>
        </div>
        <div className="col-span-2">
          <span className="text-[var(--text-muted)] tracking-wider text-[10px]">OPERATOR </span>
          <span>{a.operator ?? a.origin_country ?? "—"}</span>
          {a.designator ? (
            <span className="text-[var(--text-muted)]"> · {a.designator}</span>
          ) : null}
        </div>
        <div>
          <span className="text-[var(--text-muted)] tracking-wider text-[10px]">TYPE </span>
          <span>{a.aircraft_type ?? "—"}</span>
        </div>
        <div>
          <span className="text-[var(--text-muted)] tracking-wider text-[10px]">ROLE </span>
          <span>
            {a.role === "cargo"
              ? "Cargo freighter"
              : a.role === "passenger"
                ? "Passenger"
                : a.role === "mixed"
                  ? "Mixed / cargo-capable"
                  : a.cargo
                    ? "Cargo (prefix heuristic)"
                    : "Unknown"}
          </span>
        </div>
        {(a.shipping_purpose || a.role === "cargo" || a.cargo) && (
          <div className="col-span-2">
            <span className="text-[var(--text-muted)] tracking-wider text-[10px]">
              SHIPPING · purpose{" "}
            </span>
            <span className="text-[var(--text-primary)]">
              {a.shipping_purpose || "Freighter ops (prefix heuristic)"}
            </span>
          </div>
        )}
        <div className="col-span-2 text-[11px] text-[var(--text-muted)] tabular tracking-wide">
          ALT {fmtNum(a.altitude_m, 0)} m · GS {fmtNum(a.velocity_ms, 1)} m/s · HDG{" "}
          {fmtNum(a.heading, 0)}
          {a.on_ground ? " · GND" : ""}
          {a.lat != null && a.lon != null
            ? ` · ${fmtNum(a.lat, 3)},${fmtNum(a.lon, 3)}`
            : ""}
        </div>
      </div>
    </div>
  );
}
