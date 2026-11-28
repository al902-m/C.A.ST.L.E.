"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { ThreatContext, ThreatResponse } from "@castle/shared";
import { useEffect, useMemo, useState, startTransition } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchThreat } from "@/lib/api";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{
  ticker?: string;
  context?: string;
  subject?: string;
}>;

const CONTEXTS: { id: ThreatContext; label: string }[] = [
  { id: "equity", label: "EQUITY" },
  { id: "natural", label: "NATURAL" },
  { id: "maritime", label: "MARITIME" },
  { id: "geopolitical", label: "GEO" },
  { id: "weather", label: "WX" },
];

export function ThreatPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const tickerParam = props.params?.ticker;
  const ticker = (tickerParam || activeTicker || "").toUpperCase() || null;
  const initialCtx = (props.params?.context as ThreatContext) || "equity";
  const [context, setContext] = useState<ThreatContext>(initialCtx);
  const debouncedTicker = useDebouncedValue(ticker, 300);
  const debouncedCtx = useDebouncedValue(context, 200);
  const debouncedSubject = useDebouncedValue(props.params?.subject || "", 300);

  const [data, setData] = useState<ThreatResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showMethod, setShowMethod] = useState(false);

  useEffect(() => {
    if (props.params?.context) {
      setContext(props.params.context as ThreatContext);
    }
  }, [props.params?.context]);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      if (!data) setLoading(true);
      setError(null);
      try {
        const d = await fetchThreat(
          {
            context: debouncedCtx,
            ticker: debouncedCtx === "equity" ? debouncedTicker : null,
            subject:
              debouncedCtx === "equity"
                ? null
                : debouncedSubject || debouncedTicker || "MARKETS",
          },
          ac.signal,
        );
        if (cancelled) return;
        startTransition(() => {
          setData(d);
          setLastCacheHit(Boolean(d.meta.cached));
          setLastProvider(d.meta.provider);
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        if (!cancelled) setError(err instanceof Error ? err.message : "THREAT failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTicker, debouncedCtx, debouncedSubject, setLastCacheHit, setLastProvider]);

  const metricLabel = useMemo(() => {
    switch (data?.metric_kind) {
      case "disruption":
        return "DISRUPTION";
      case "friction":
        return "FRICTION";
      case "stress":
        return "STRESS";
      case "sensitivity":
        return "SENSITIVITY";
      default:
        return "PRESSURE";
    }
  }, [data?.metric_kind]);

  const title =
    debouncedCtx === "equity" && debouncedTicker
      ? `THREAT · ${debouncedTicker}`
      : `THREAT · ${debouncedCtx.toUpperCase()}`;

  return (
    <PanelChrome title={title} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={10} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="flex items-center border-b shrink-0 text-[10px] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {CONTEXTS.map((c) => {
              const on = context === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setContext(c.id)}
                  className="px-2.5 py-1.5 border-r"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: on ? "var(--accent-amber)" : "var(--text-muted)",
                    boxShadow: on ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                  }}
                >
                  {c.label}
                </button>
              );
            })}
            <button
              type="button"
              className="ml-auto px-2.5 py-1.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
              onClick={() => setShowMethod((v) => !v)}
            >
              METHOD
            </button>
          </div>

          <div
            className="px-2.5 py-2.5 border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em]">
              {metricLabel}
              <span className="opacity-40"> · </span>
              HEURISTIC
              {loading ? <span className="opacity-60"> · UPDATING</span> : null}
            </div>
            <div className="flex items-baseline gap-3 mt-1.5">
              <span className="text-[28px] leading-none tabular text-[var(--accent-amber)]">
                {data?.metric_pct != null ? `${data.metric_pct.toFixed(0)}%` : "—"}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] tabular tracking-wide">
                conf {data?.confidence_pct != null ? `${data.confidence_pct.toFixed(0)}%` : "—"}
              </span>
              {data?.direction ? (
                <span className="text-[11px] tracking-[0.12em] text-[var(--text-muted)] uppercase">
                  {data.direction.replace("_", " ")}
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-[var(--text-primary)] leading-snug tracking-wide">
              {data?.summary}
            </p>
          </div>

          {showMethod ? (
            <div
              className="px-2.5 py-2 border-b text-[11px] shrink-0 max-h-32 overflow-auto"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="tracking-[0.14em] text-[var(--text-muted)] mb-1.5">WEIGHTS</div>
              {(data?.methodology ?? []).map((w) => (
                <div key={w.id} className="flex gap-2 py-0.5 leading-snug">
                  <span className="w-8 tabular text-[var(--text-muted)] shrink-0">
                    {(w.weight * 100).toFixed(0)}%
                  </span>
                  <span>
                    {w.label}
                    <span className="text-[var(--text-muted)]"> — {w.rationale}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <div
            className="flex items-center gap-3 px-2.5 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>INPUTS</span>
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
              onClick={() => focusPanel("AWARE", debouncedTicker)}
            >
              AWARE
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
                  <span className="tracking-wide">{inp.label}</span>
                  <span className="ml-auto tabular">
                    {inp.available && inp.value != null ? inp.value.toFixed(0) : "—"}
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

          <div
            className="px-2.5 py-2 text-[10px] text-[var(--text-muted)] border-t shrink-0 leading-snug tracking-wide"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {data?.disclaimer ??
              "Personal research desk heuristic — not advice, not a forecast, not an order ticket."}
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
