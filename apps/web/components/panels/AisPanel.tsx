"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AisResponse, AisVessel } from "@castle/shared";
import { useEffect, useMemo, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { OledWorldMap, type OledMapMarker } from "@/components/maps/OledWorldMap";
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
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchAis(bbox);
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "AIS failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bbox, setLastCacheHit, setLastProvider]);

  const vessels = data?.vessels ?? [];
  const selected = useMemo(
    () => vessels.find((v) => v.mmsi === selectedId) ?? null,
    [vessels, selectedId],
  );

  const markers: OledMapMarker[] = useMemo(
    () =>
      vessels
        .filter((v) => v.lat != null && v.lon != null)
        .map((v) => ({
          id: v.mmsi,
          lat: v.lat!,
          lon: v.lon!,
          color: "var(--risk-maritime)",
          label: v.name || v.mmsi,
          r: selectedId === v.mmsi ? 1.9 : 1.3,
        })),
    [vessels, selectedId],
  );

  return (
    <PanelChrome title="AIS" meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2 py-1 border-b text-[10px] text-[var(--text-muted)] tracking-[0.14em] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            MARITIME · vessel plot · bbox{" "}
            {data?.bbox?.map((n) => fmtNum(n, 2)).join(", ") ?? "—"} · {vessels.length}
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
              label="AIS vessel map"
              hint="AIS · OLED"
            />
          </div>

          {selected ? (
            <div
              className="border-b shrink-0 px-2.5 py-2 space-y-1"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
            >
              <div className="flex items-center gap-2 text-[10px] tracking-[0.14em]">
                <span className="text-[var(--text-muted)]">VESSEL · selected track</span>
                <button
                  type="button"
                  className="ml-auto text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
                  onClick={() => setSelectedId(null)}
                >
                  CLOSE
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
                <div>
                  <span className="text-[var(--text-muted)] text-[10px] tracking-wider">MMSI </span>
                  <span className="text-[var(--accent-amber)]">{selected.mmsi}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] text-[10px] tracking-wider">TYPE </span>
                  <span>{selected.ship_type ?? "—"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[var(--text-muted)] text-[10px] tracking-wider">NAME </span>
                  <span>{selected.name ?? "—"}</span>
                </div>
                <div className="col-span-2 text-[11px] text-[var(--text-muted)] tabular">
                  SOG {fmtNum(selected.sog, 1)} · COG {fmtNum(selected.cog, 0)} · HDG{" "}
                  {fmtNum(selected.heading, 0)} · {fmtNum(selected.lat, 3)},
                  {fmtNum(selected.lon, 3)}
                </div>
              </div>
            </div>
          ) : null}

          <div
            className="grid grid-cols-[72px_1fr_48px_48px_64px_64px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>MMSI</span>
            <span>NAME</span>
            <span className="text-right">SOG</span>
            <span className="text-right">COG</span>
            <span className="text-right">LAT</span>
            <span className="text-right">LON</span>
          </div>
          <div className="flex-1 min-h-0">
            <VirtualList
              items={vessels}
              rowHeight={28}
              empty={
                <div className="px-3 py-4 text-[var(--text-muted)]">No vessels in bbox</div>
              }
              renderRow={(v: AisVessel) => {
                const on = selectedId === v.mmsi;
                return (
                  <button
                    type="button"
                    className="grid grid-cols-[72px_1fr_48px_48px_64px_64px] gap-0 px-2 py-1 border-b h-full items-center tabular w-full text-left hover:bg-[var(--bg-elevated)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      boxShadow: on ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                    }}
                    onClick={() => setSelectedId(v.mmsi)}
                  >
                    <span className="text-[var(--accent-amber)] truncate">{v.mmsi}</span>
                    <span className="truncate pr-2">{v.name ?? "—"}</span>
                    <span className="text-right">{fmtNum(v.sog, 1)}</span>
                    <span className="text-right">{fmtNum(v.cog, 0)}</span>
                    <span className="text-right">{fmtNum(v.lat, 3)}</span>
                    <span className="text-right">{fmtNum(v.lon, 3)}</span>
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
