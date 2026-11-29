"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { NetOutageEvent, NetResponse } from "@castle/shared";
import { useEffect, useMemo, useRef, useState, startTransition } from "react";
import { OledWorldMap, type OledMapMarker } from "@/components/maps/OledWorldMap";
import { useShell } from "@/components/shell/ShellContext";
import { fetchNet } from "@/lib/api";
import { isAlertSeverity, playDesktopCue } from "@/lib/desktopAudio";
import { fmtTs } from "@/lib/format";
import { ModeBadge, PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps;

function sevColor(sev: string | null | undefined): string {
  const s = (sev || "").toUpperCase();
  if (s === "ALERT") return "var(--accent-danger, #ff5c5c)";
  if (s === "ELEVATED") return "var(--accent-amber)";
  return "var(--text-muted)";
}

export function NetPanel(_props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const [data, setData] = useState<NetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const alertedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    alertedRef.current = false;
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchNet();
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
        const hot = d.events.some((ev) => isAlertSeverity(ev.severity));
        if (hot && !alertedRef.current) {
          alertedRef.current = true;
          playDesktopCue("alert");
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "NET failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setLastCacheHit, setLastProvider]);

  const markers: OledMapMarker[] = useMemo(() => {
    return (data?.events ?? [])
      .filter((e): e is NetOutageEvent & { lat: number; lon: number } => e.lat != null && e.lon != null)
      .map((e) => ({
        id: e.id,
        lat: e.lat,
        lon: e.lon,
        color: sevColor(e.severity),
        label: e.location_code || e.location_name || undefined,
        r: e.severity === "ALERT" ? 2.4 : e.severity === "ELEVATED" ? 1.8 : 1.4,
      }));
  }, [data?.events]);

  const selected = data?.events.find((e) => e.id === selectedId) ?? null;
  const missingToken = data && !data.configured && data.meta.mode === "UNAVAILABLE";

  return (
    <PanelChrome title="NET · OUTAGE · RADAR" meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={12} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2 py-1 border-b text-[10px] tracking-[0.12em] text-[var(--text-muted)] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            Connectivity stress · internet outages · cyber-adjacent infrastructure · Cloudflare Radar
            {loading ? " · UPDATING" : ""}
          </div>

          {missingToken ? (
            <div className="px-3 py-4 text-[var(--text-muted)] space-y-2">
              <div className="text-[var(--accent-amber)] tracking-wide">TOKEN MISSING</div>
              <div>
                Set <code className="text-[var(--text-primary)]">CLOUDFLARE_API_TOKEN</code> in{" "}
                <code>%APPDATA%\C.A.S.T.L.E.\.env</code>, or Cloud Agent Secret named{" "}
                <code className="text-[var(--text-primary)]">cloudflare</code> (Radar Read). Desk stays
                available — no ACLED / FIRMS / UCDP required.
              </div>
              <div className="text-[11px]">{data?.meta.detail}</div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 grid grid-rows-[minmax(150px,40%)_minmax(0,1fr)]">
              <div
                className="border-b min-h-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <OledWorldMap
                  markers={markers}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  label="NET outage map"
                  hint="country / region outages · wheel/drag"
                />
              </div>

              <div className="min-h-0 overflow-auto">
                <div
                  className="grid grid-cols-[44px_minmax(0,1fr)_72px_56px_88px] gap-x-2 px-2 py-1 text-[11px] text-[var(--text-muted)] tracking-wider border-b sticky top-0 bg-[var(--bg-panel)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span>CC</span>
                  <span>REGION / EVENT</span>
                  <span>CAUSE</span>
                  <span className="text-right">SEV</span>
                  <span className="text-right">WHEN</span>
                </div>
                {(data?.events ?? []).slice(0, 60).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="w-full text-left grid grid-cols-[44px_minmax(0,1fr)_72px_56px_88px] gap-x-2 px-2 py-1 border-b items-center hover:bg-[var(--bg-elevated)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      boxShadow:
                        selectedId === ev.id ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                    }}
                    onClick={() => setSelectedId(ev.id)}
                  >
                    <span className="text-[var(--accent-amber)] tabular truncate">
                      {ev.location_code || "—"}
                    </span>
                    <span className="truncate min-w-0" title={ev.title}>
                      {ev.title}
                    </span>
                    <span className="text-[var(--text-muted)] truncate text-[11px]" title={ev.outage_cause || ""}>
                      {ev.outage_cause || "—"}
                    </span>
                    <span className="text-right tabular" style={{ color: sevColor(ev.severity) }}>
                      {ev.severity ?? "—"}
                    </span>
                    <span className="text-right text-[var(--text-muted)] tabular">
                      {fmtTs(ev.started_at)}
                    </span>
                  </button>
                ))}
                {!data?.events?.length && (
                  <div className="px-3 py-4 text-[var(--text-muted)]">
                    No Radar outages in window · {data?.meta.detail || "quiet"}
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            className="border-t shrink-0 px-2 py-1.5 text-[11px] flex items-start justify-between gap-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="min-w-0 text-[var(--text-muted)]">
              {selected ? (
                <>
                  <div className="text-[var(--text-primary)] truncate">{selected.title}</div>
                  <div className="mt-0.5">
                    {selected.provenance || "open-source / delayed · Cloudflare Radar"}
                    {selected.outage_type ? ` · ${selected.outage_type}` : ""}
                    {selected.scope ? ` · ${selected.scope}` : ""}
                  </div>
                </>
              ) : (
                <span>
                  {data?.purpose || "Connectivity desk"} · {(data?.countries ?? []).length} regions ·{" "}
                  {(data?.events ?? []).length} signals · not attribution
                </span>
              )}
            </div>
            <ModeBadge meta={data?.meta} />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
