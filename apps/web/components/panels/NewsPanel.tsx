"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { NewsResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { fetchNews } from "@/lib/api";
import { useShell } from "@/components/shell/ShellContext";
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

  return (
    <PanelChrome title={ticker ? `NEWS · ${ticker}` : "NEWS"} meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={10} />
      ) : (
        <ul className="divide-y text-xs font-mono" style={{ borderColor: "var(--border-subtle)" }}>
          {(data?.items ?? []).slice(0, 40).map((item) => (
            <li
              key={item.id}
              className="px-3 py-2 hover:bg-[var(--bg-elevated)] transition-colors duration-150"
              style={{ borderColor: "var(--border-subtle)" }}
            >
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
                {[item.source, item.published_at?.slice(0, 16)].filter(Boolean).join(" · ")}
              </div>
            </li>
          ))}
          {!data?.items?.length && (
            <li className="px-3 py-4 text-[var(--text-muted)]">No headlines</li>
          )}
        </ul>
      )}
    </PanelChrome>
  );
}
