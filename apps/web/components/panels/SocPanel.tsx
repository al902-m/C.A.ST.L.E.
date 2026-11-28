"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { SocResponse, SocVectorStatus } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { useShell } from "@/components/shell/ShellContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchSocial } from "@/lib/api";
import { fmtTs } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string; q?: string }>;

function VectorBadge({ v }: { v: SocVectorStatus }) {
  const tone = v.available ? "var(--text-muted)" : "var(--semantic-down)";
  return (
    <span
      className="text-[10px] tracking-[0.12em] tabular"
      style={{ color: tone }}
      title={v.detail}
    >
      {v.id.toUpperCase()}
      <span className="opacity-60">·</span>
      {v.mode}
      {v.available ? <span className="opacity-60">·{v.item_count}</span> : null}
    </span>
  );
}

export function SocPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const tickerParam = props.params?.ticker;
  const ticker = (tickerParam || activeTicker || "").toUpperCase() || null;
  const qParam = props.params?.q;
  const debouncedTicker = useDebouncedValue(ticker, 280);
  const debouncedQ = useDebouncedValue(qParam || "", 280);

  const [data, setData] = useState<SocResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchSocial(debouncedTicker, debouncedQ || null, ac.signal);
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        if (!cancelled) setError(err instanceof Error ? err.message : "SOC failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce keys only
  }, [debouncedTicker, debouncedQ, setLastCacheHit, setLastProvider]);

  const title = debouncedTicker ? `SOC · ${debouncedTicker}` : "SOC";

  return (
    <PanelChrome title={title} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1 border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {(data?.vectors ?? []).map((v) => (
              <VectorBadge key={v.id} v={v} />
            ))}
            <span className="ml-auto flex items-center gap-2 text-[10px] tracking-[0.14em]">
              <button
                type="button"
                className="text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
                onClick={() => focusPanel("AWARE", debouncedTicker)}
              >
                AWARE
              </button>
              <button
                type="button"
                className="text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
                onClick={() => focusPanel("THREAT", debouncedTicker)}
              >
                THREAT
              </button>
            </span>
          </div>
          <div
            className="px-2.5 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] shrink-0 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            PUBLIC HEADLINE PROXIES
            {loading ? " · UPDATING" : ""}
          </div>
          <div className="flex-1 min-h-0">
            <VirtualList
              items={data?.items ?? []}
              rowHeight={52}
              empty={
                <div className="px-2.5 py-3 text-[var(--text-muted)] tracking-wide">
                  No public headlines in cache
                </div>
              }
              renderRow={(item) => (
                <div
                  className="px-2.5 py-1.5 border-b h-full"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex gap-2 items-start">
                    <span className="text-[10px] text-[var(--text-muted)] tracking-[0.12em] shrink-0 w-12 mt-0.5 uppercase tabular">
                      {item.vector}
                    </span>
                    <div className="min-w-0 flex-1">
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[var(--text-primary)] hover:text-[var(--accent-amber)] line-clamp-2 leading-snug"
                        >
                          {item.headline}
                        </a>
                      ) : (
                        <span className="font-mono line-clamp-2 leading-snug">{item.headline}</span>
                      )}
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular tracking-wide">
                        {[item.source, fmtTs(item.published_at)].filter(Boolean).join("  ·  ")}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
