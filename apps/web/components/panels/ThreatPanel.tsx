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

type AssessTab = "overview" | "factors" | "method" | "modes";

const CONTEXTS: {
  id: ThreatContext;
  label: string;
  purpose: string;
  metric: string;
}[] = [
  {
    id: "equity",
    label: "EQUITY",
    purpose: "Ticker pressure · quote/vol/news heat",
    metric: "PRESSURE",
  },
  {
    id: "natural",
    label: "NATURAL",
    purpose: "Disaster density · energy/shipping beta",
    metric: "DISRUPTION",
  },
  {
    id: "maritime",
    label: "MARITIME",
    purpose: "AIS friction · chokepoint overlays",
    metric: "FRICTION",
  },
  {
    id: "geopolitical",
    label: "GEO",
    purpose: "Conflict stress · FX/energy watch",
    metric: "STRESS",
  },
  {
    id: "weather",
    label: "WX",
    purpose: "Alert load · crop/energy sensitivity",
    metric: "SENSITIVITY",
  },
];

export function ThreatPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const tickerParam = props.params?.ticker;
  const ticker = (tickerParam || activeTicker || "").toUpperCase() || null;
  const initialCtx = (props.params?.context as ThreatContext) || "equity";
  const [context, setContext] = useState<ThreatContext>(initialCtx);
  const [tab, setTab] = useState<AssessTab>("overview");
  const debouncedTicker = useDebouncedValue(ticker, 300);
  const debouncedCtx = useDebouncedValue(context, 200);
  const debouncedSubject = useDebouncedValue(props.params?.subject || "", 300);

  const [data, setData] = useState<ThreatResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const ctxMeta = CONTEXTS.find((c) => c.id === context) ?? CONTEXTS[0]!;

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
          {/* Context modes */}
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
                  title={c.purpose}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <div
            className="px-2.5 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            MODE · {ctxMeta.purpose}
          </div>

          {/* Assessment menu */}
          <div
            className="flex items-center border-b shrink-0 text-[10px] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {(
              [
                { id: "overview", label: "OVERVIEW", why: "Score · summary" },
                { id: "factors", label: "FACTORS", why: "Weighted inputs" },
                { id: "method", label: "METHOD", why: "Ensemble weights" },
                { id: "modes", label: "MODES", why: "Context catalog" },
              ] as const
            ).map((t) => {
              const on = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className="px-2.5 py-1.5 border-r"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: on ? "var(--accent-amber)" : "var(--text-muted)",
                    boxShadow: on ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                  }}
                  title={t.why}
                >
                  {t.label}
                </button>
              );
            })}
            <span className="ml-auto px-2 text-[var(--text-muted)] truncate hidden sm:inline">
              Assessment · heuristic desk tool
            </span>
          </div>

          {tab === "overview" ? (
            <div
              className="px-2.5 py-2.5 border-b shrink-0"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em]">
                {metricLabel}
                <span className="opacity-40"> · </span>
                HEURISTIC · not a forecast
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
          ) : null}

          {tab === "factors" ? (
            <div className="flex-1 overflow-auto min-h-0">
              <div className="px-2.5 py-1.5 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                FACTORS · live inputs · coverage drives confidence
              </div>
              <ul>
                {(data?.inputs ?? []).map((inp) => (
                  <li
                    key={inp.id}
                    className="px-2.5 py-1.5 border-b"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="tracking-wide">{inp.label}</span>
                      <span className="text-[10px] text-[var(--text-muted)] tabular">
                        w{(inp.weight * 100).toFixed(0)}%
                      </span>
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
            </div>
          ) : null}

          {tab === "method" ? (
            <div className="flex-1 overflow-auto min-h-0 px-2.5 py-2 space-y-2">
              <div className="text-[10px] tracking-[0.14em] text-[var(--text-muted)]">
                METHOD · weighted ensemble · cache-first open sources
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                Metric = coverage-weighted mean of available factors. Confidence scales with
                input coverage (≤85%). Equity uses quote change, bar-range vol, AWARE heat, and
                headline tone when present. Non-equity modes pull RISK / HAZ / AIS / WX overlays.
              </p>
              <div className="text-[10px] tracking-[0.14em] text-[var(--text-muted)] pt-1">
                WEIGHTS · {ctxMeta.label}
              </div>
              {(data?.methodology ?? []).map((w) => (
                <div key={w.id} className="flex gap-2 py-0.5 leading-snug text-[12px]">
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

          {tab === "modes" ? (
            <div className="flex-1 overflow-auto min-h-0">
              <div
                className="px-2.5 py-1.5 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                MODES · context switches metric kind
              </div>
              <ul>
                {CONTEXTS.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="w-full text-left px-2.5 py-2 border-b hover:bg-[var(--bg-elevated)]"
                      style={{
                        borderColor: "var(--border-subtle)",
                        boxShadow:
                          context === c.id ? "inset 2px 0 0 var(--accent-amber)" : undefined,
                      }}
                      onClick={() => {
                        setContext(c.id);
                        setTab("overview");
                      }}
                    >
                      <div className="flex items-baseline gap-2">
                        <span
                          className="tracking-[0.14em] text-[11px]"
                          style={{
                            color:
                              context === c.id ? "var(--accent-amber)" : "var(--text-primary)",
                          }}
                        >
                          {c.label}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)] tracking-wider">
                          → {c.metric}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{c.purpose}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {tab === "overview" ? (
            <>
              <div
                className="flex items-center gap-3 px-2.5 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span>INPUTS · cross-link</span>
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
                <button
                  type="button"
                  className="hover:text-[var(--accent-amber)]"
                  onClick={() => setTab("factors")}
                >
                  FACTORS
                </button>
              </div>
              <ul className="flex-1 overflow-auto min-h-0">
                {(data?.inputs ?? []).slice(0, 6).map((inp) => (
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
                  </li>
                ))}
              </ul>
            </>
          ) : null}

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
