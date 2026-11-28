"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { AwareResponse } from "@castle/shared";
import { useEffect, useState, startTransition } from "react";
import { Sparkline } from "@/components/charts/Sparkline";
import { useShell } from "@/components/shell/ShellContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchAware } from "@/lib/api";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string; q?: string }>;

const HEAT_COLOR: Record<string, string> = {
  Quiet: "var(--text-muted)",
  Elevated: "var(--accent-amber)",
  Hot: "var(--semantic-down)",
  Extreme: "var(--semantic-down)",
};

export function AwarePanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const tickerParam = props.params?.ticker;
  const ticker = (tickerParam || activeTicker || "").toUpperCase() || null;
  const debouncedTicker = useDebouncedValue(ticker, 280);
  const debouncedQ = useDebouncedValue(props.params?.q || "", 280);

  const [data, setData] = useState<AwareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchAware(debouncedTicker, debouncedQ || null, ac.signal);
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        if (!cancelled) setError(err instanceof Error ? err.message : "AWARE failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTicker, debouncedQ, setLastCacheHit, setLastProvider]);

  const title = debouncedTicker ? `AWARE · ${debouncedTicker}` : "AWARE";
  const heat = data?.heat ?? "Quiet";

  return (
    <PanelChrome title={title} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={8} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2.5 py-2.5 border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-end gap-4">
              <div>
                <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em]">INDEX</div>
                <div className="text-[28px] leading-none tabular mt-1" style={{ color: HEAT_COLOR[heat] }}>
                  {data?.score != null ? data.score.toFixed(0) : "—"}
                </div>
                <div
                  className="text-[11px] tracking-[0.16em] mt-1.5 uppercase"
                  style={{ color: HEAT_COLOR[heat] }}
                >
                  {heat}
                </div>
              </div>
              <div className="ml-auto pb-0.5">
                <Sparkline
                  values={data?.sparkline ?? []}
                  width={108}
                  height={26}
                  stroke="var(--text-muted)"
                />
              </div>
            </div>
            <div className="mt-2 text-[11px] text-[var(--text-muted)] tabular tracking-wide">
              1H {data?.velocity_1h?.toFixed(0) ?? "—"}
              <span className="opacity-40"> · </span>
              24H {data?.velocity_24h?.toFixed(0) ?? "—"}
              {loading ? <span className="opacity-60"> · UPDATING</span> : null}
            </div>
          </div>

          <div
            className="flex items-center gap-3 px-2.5 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>VECTORS</span>
            <button
              type="button"
              className="ml-auto hover:text-[var(--accent-amber)]"
              onClick={() => focusPanel("SOC", debouncedTicker)}
            >
              SOC
            </button>
            <button
              type="button"
              className="hover:text-[var(--accent-amber)]"
              onClick={() => focusPanel("THREAT", debouncedTicker)}
            >
              THREAT
            </button>
          </div>

          <ul className="flex-1 overflow-auto">
            {(data?.inputs ?? []).map((inp) => (
              <li
                key={inp.id}
                className="px-2.5 py-1.5 border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-baseline gap-2">
                  <span className="text-[var(--text-primary)] tracking-wide">{inp.label}</span>
                  <span className="ml-auto tabular text-[var(--text-primary)]">
                    {inp.available && inp.value != null ? inp.value.toFixed(0) : "—"}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)] w-9 text-right tabular">
                    {(inp.weight * 100).toFixed(0)}%
                  </span>
                  <span
                    className="text-[10px] tracking-[0.12em] w-8 text-right"
                    style={{
                      color: inp.available ? "var(--text-muted)" : "var(--semantic-down)",
                    }}
                  >
                    {inp.available ? "OK" : "N/A"}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 tracking-wide">
                  {inp.detail}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PanelChrome>
  );
}
