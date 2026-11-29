"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { HazardEvent, HazardsResponse } from "@castle/shared";
import { useEffect, useRef, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { useShell } from "@/components/shell/ShellContext";
import { fetchHazards } from "@/lib/api";
import { isAlertSeverity, playDesktopCue } from "@/lib/desktopAudio";
import { fmtTs } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps;

export function HazardsPanel(_props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const [data, setData] = useState<HazardsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alertedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    alertedRef.current = false;
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchHazards();
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
        const critical = d.events.some((ev) => isAlertSeverity(ev.severity));
        if (critical && !alertedRef.current) {
          alertedRef.current = true;
          playDesktopCue("alert");
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "HAZ failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setLastCacheHit, setLastProvider]);

  const events = (data?.events ?? []).slice(0, 80);

  return (
    <PanelChrome title="HAZ" meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="grid grid-cols-[56px_minmax(0,110px)_minmax(0,1fr)_64px_88px] gap-x-2 px-2 py-1 text-[11px] text-[var(--text-muted)] tracking-wider border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>SRC</span>
            <span>CAT</span>
            <span>EVENT{loading ? " · UPDATING" : ""}</span>
            <span className="text-right">SEV</span>
            <span className="text-right">WHEN</span>
          </div>
          <div className="flex-1 min-h-0">
            <VirtualList
              items={events}
              rowHeight={32}
              empty={
                <div className="px-3 py-4 text-[var(--text-muted)]">No hazard events</div>
              }
              renderRow={(ev: HazardEvent) => (
                <div
                  className="grid grid-cols-[56px_minmax(0,110px)_minmax(0,1fr)_64px_88px] gap-x-2 px-2 py-1 border-b h-full items-center min-w-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-[var(--accent-amber)] uppercase truncate min-w-0" title={ev.source}>
                    {ev.source}
                  </span>
                  <span className="text-[var(--text-muted)] truncate min-w-0" title={ev.category}>
                    {ev.category}
                  </span>
                  <span className="truncate min-w-0" title={ev.title}>
                    {ev.url ? (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:text-[var(--accent-amber)]"
                      >
                        {ev.title}
                      </a>
                    ) : (
                      ev.title
                    )}
                  </span>
                  <span className="text-right tabular">{ev.severity ?? "—"}</span>
                  <span className="text-right text-[var(--text-muted)] tabular">
                    {fmtTs(ev.occurred_at)}
                  </span>
                </div>
              )}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
