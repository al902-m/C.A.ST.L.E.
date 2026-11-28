"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { HazardsResponse } from "@castle/shared";
import { useEffect, useRef, useState } from "react";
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
      setLoading(true);
      setError(null);
      try {
        const d = await fetchHazards();
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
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
  }, [setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title="HAZ" meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <table className="w-full text-xs font-mono tabular">
          <thead>
            <tr
              className="text-[10px] text-[var(--text-muted)] tracking-wider border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <th className="text-left px-2 py-1 font-normal">SRC</th>
              <th className="text-left px-2 py-1 font-normal">CAT</th>
              <th className="text-left px-2 py-1 font-normal">EVENT</th>
              <th className="text-right px-2 py-1 font-normal">SEV</th>
              <th className="text-right px-2 py-1 font-normal">WHEN</th>
            </tr>
          </thead>
          <tbody>
            {(data?.events ?? []).slice(0, 60).map((ev) => (
              <tr
                key={`${ev.source}-${ev.id}`}
                className="border-t hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <td className="px-2 py-1 text-[var(--accent-amber)] uppercase">{ev.source}</td>
                <td className="px-2 py-1 text-[var(--text-muted)]">{ev.category}</td>
                <td className="px-2 py-1 max-w-[220px] truncate" title={ev.title}>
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
                </td>
                <td className="px-2 py-1 text-right">{ev.severity ?? "—"}</td>
                <td className="px-2 py-1 text-right text-[var(--text-muted)]">
                  {fmtTs(ev.occurred_at)}
                </td>
              </tr>
            ))}
            {!data?.events?.length && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-[var(--text-muted)]">
                  No hazard events
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </PanelChrome>
  );
}
