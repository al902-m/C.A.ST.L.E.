"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { NewsResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchNews } from "@/lib/api";
import { fmtTs, sentimentLabel } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

export function NewsPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider } = useShell();
  const tickerParam = props.params?.ticker;
  const ticker = (tickerParam || activeTicker || "").toUpperCase() || null;
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchNews(ticker);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "NEWS failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, setLastCacheHit, setLastProvider]);

  const companySent = sentimentLabel(data?.sentiment ?? null);

  return (
    <PanelChrome title={ticker ? `NEWS · ${ticker}` : "NEWS"} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col min-h-0">
          {ticker && (
            <div
              className="flex items-center gap-2 px-3 py-1.5 border-b text-[10px] font-mono shrink-0"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="text-[var(--text-muted)] tracking-wider">SENTIMENT</span>
              <span style={{ color: companySent.color }}>{companySent.text}</span>
              {data?.sentiment != null && (
                <span className="text-[var(--text-muted)] tabular">{data.sentiment.toFixed(3)}</span>
              )}
            </div>
          )}
          <ul className="divide-y text-xs font-mono overflow-auto flex-1" style={{ borderColor: "var(--border-subtle)" }}>
            {(data?.items ?? []).slice(0, 40).map((item) => {
              const sent = sentimentLabel(item.sentiment);
              return (
                <li
                  key={item.id}
                  className="px-3 py-2 hover:bg-[var(--bg-elevated)] transition-colors duration-150"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex gap-2 items-start">
                    {item.sentiment != null && (
                      <span
                        className="text-[9px] tracking-wider shrink-0 mt-0.5 w-8"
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
                          className="text-[var(--text-primary)] hover:text-[var(--accent-amber)]"
                        >
                          {item.headline}
                        </a>
                      ) : (
                        <span>{item.headline}</span>
                      )}
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular">
                        {[item.source, fmtTs(item.published_at)].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
            {!data?.items?.length && (
              <li className="px-3 py-4 text-[var(--text-muted)]">No headlines</li>
            )}
          </ul>
        </div>
      )}
    </PanelChrome>
  );
}
