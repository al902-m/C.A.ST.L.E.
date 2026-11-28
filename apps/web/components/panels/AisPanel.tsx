"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AisResponse, AisVessel } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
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

  return (
    <PanelChrome title="AIS" meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2 py-1 border-b text-[11px] text-[var(--text-muted)] tracking-wider shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            BBOX {data?.bbox?.map((n) => fmtNum(n, 2)).join(", ") ?? "—"} · {vessels.length} vessels
            {loading ? " · UPDATING" : ""}
          </div>
          <div
            className="grid grid-cols-[72px_1fr_48px_48px_64px_64px] gap-0 px-2 py-1 text-[11px] text-[var(--text-muted)] tracking-wider border-b shrink-0"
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
              renderRow={(v: AisVessel) => (
                <div className="grid grid-cols-[72px_1fr_48px_48px_64px_64px] gap-0 px-2 py-1 border-b h-full items-center tabular"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-[var(--accent-amber)] truncate">{v.mmsi}</span>
                  <span className="truncate pr-2">{v.name ?? "—"}</span>
                  <span className="text-right">{fmtNum(v.sog, 1)}</span>
                  <span className="text-right">{fmtNum(v.cog, 0)}</span>
                  <span className="text-right">{fmtNum(v.lat, 3)}</span>
                  <span className="text-right">{fmtNum(v.lon, 3)}</span>
                </div>
              )}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
