"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { NewsItem, NewsResponse } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { VirtualList } from "@/components/lists/VirtualList";
import { useShell } from "@/components/shell/ShellContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchNews } from "@/lib/api";
import { fmtTs, sentimentLabel } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string; scope?: string }>;

export function NewsPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider } = useShell();
  const scopeParam = (props.params?.scope || "").toLowerCase();
  const marketMode = scopeParam === "market";
  // Ticker-scoped whenever an active symbol exists — unless NEWS MARKET
  const ticker = marketMode
    ? null
    : (activeTicker || props.params?.ticker || "").toUpperCase() || null;
  const debouncedTicker = useDebouncedValue(ticker, 280);
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchNews(debouncedTicker, ac.signal);
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        if (!cancelled) setError(err instanceof Error ? err.message : "NEWS failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce key only
  }, [debouncedTicker, setLastCacheHit, setLastProvider]);

  const companySent = sentimentLabel(data?.sentiment ?? null);
  const items = (data?.items ?? []).slice(0, 60);
  const scoped = Boolean(debouncedTicker);

  return (
    <PanelChrome
      title={scoped ? `NEWS · ${debouncedTicker}` : "NEWS · MARKET"}
      meta={data?.meta}
      error={error}
    >
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col min-h-0">
          <div
            className="flex items-center gap-2 px-3 py-1.5 border-b text-[10px] font-mono shrink-0 tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span className="text-[var(--text-muted)]">
              {scoped
                ? `SCOPE · ticker ${debouncedTicker} · company tape`
                : "SCOPE · market · general headlines"}
            </span>
            {scoped && (
              <>
                <span className="text-[var(--text-muted)]">SENT</span>
                <span style={{ color: companySent.color }}>{companySent.text}</span>
                {data?.sentiment != null && (
                  <span className="text-[var(--text-muted)] tabular">
                    {data.sentiment.toFixed(3)}
                  </span>
                )}
              </>
            )}
            {loading ? (
              <span className="ml-auto text-[var(--text-muted)] tracking-wider">UPDATING</span>
            ) : null}
          </div>
          <div className="flex-1 min-h-0">
            <VirtualList
              items={items}
              rowHeight={56}
              empty={
                <div className="px-3 py-4 text-[var(--text-muted)] font-mono text-[13px]">
                  No headlines
                </div>
              }
              renderRow={(item: NewsItem) => {
                const sent = sentimentLabel(item.sentiment);
                return (
                  <div
                    className="px-3 py-2 h-full border-b font-mono text-[13px]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex gap-2 items-start">
                      {item.sentiment != null && (
                        <span
                          className="text-[10px] tracking-wider shrink-0 mt-0.5 w-8"
                          style={{ color: sent.color }}
                          title={`sentiment ${item.sentiment.toFixed(3)}`}
                        >
                          {sent.text}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        {item.url ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--text-primary)] hover:text-[var(--accent-amber)] line-clamp-2 leading-snug"
                          >
                            {item.headline}
                          </a>
                        ) : (
                          <span className="line-clamp-2 leading-snug">{item.headline}</span>
                        )}
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular">
                          {[item.source, fmtTs(item.published_at)].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
