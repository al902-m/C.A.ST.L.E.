"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { ForexPairRow, ForexResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchForex } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ base?: string }>;

const BASES = ["USD", "EUR", "GBP", "JPY"] as const;

export function FxPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const [base, setBase] = useState((props.params?.base || "USD").toUpperCase());
  const [data, setData] = useState<ForexResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"tape" | "ecb">("tape");

  useEffect(() => {
    if (props.params?.base) setBase(props.params.base.toUpperCase());
  }, [props.params?.base]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchForex(base);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "FX failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base, setLastCacheHit, setLastProvider]);

  const tape = data?.pairs ?? [];
  const ecb = data?.ecb_reference?.pairs ?? [];

  return (
    <PanelChrome title={`FX · ${base}`} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={12} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="flex items-center border-b shrink-0 text-[10px] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {BASES.map((b) => {
              const on = base === b;
              return (
                <button
                  key={b}
                  type="button"
                  className="px-2.5 py-1.5 border-r"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: on ? "var(--accent-amber)" : "var(--text-muted)",
                    boxShadow: on ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                  }}
                  onClick={() => setBase(b)}
                >
                  {b}
                </button>
              );
            })}
            <button
              type="button"
              className="ml-2 px-2 py-1.5 border-r"
              style={{
                borderColor: "var(--border-subtle)",
                color: tab === "tape" ? "var(--accent-amber)" : "var(--text-muted)",
              }}
              onClick={() => setTab("tape")}
            >
              TAPE
            </button>
            <button
              type="button"
              className="px-2 py-1.5"
              style={{
                color: tab === "ecb" ? "var(--accent-amber)" : "var(--text-muted)",
              }}
              onClick={() => setTab("ecb")}
            >
              ECB
            </button>
            <span className="ml-auto px-2 text-[var(--text-muted)] truncate">
              {tab === "tape"
                ? "Stooq majors · delayed"
                : `ECB ref · ${data?.ecb_reference?.date ?? "—"}`}
            </span>
          </div>

          {tab === "tape" ? (
            <>
              <div
                className="grid grid-cols-[88px_1fr_72px_64px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span>PAIR</span>
                <span>BASE/QUOTE</span>
                <span className="text-right">RATE</span>
                <span className="text-right">CHG%</span>
              </div>
              <div className="flex-1 overflow-auto min-h-0">
                {tape.map((p: ForexPairRow) => {
                  const chg = p.change_pct;
                  const tone =
                    chg == null
                      ? "var(--text-muted)"
                      : chg >= 0
                        ? "var(--semantic-up)"
                        : "var(--semantic-down)";
                  return (
                    <div
                      key={p.pair}
                      className="grid grid-cols-[88px_1fr_72px_64px] gap-0 px-2 py-1.5 border-b tabular"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span className="text-[var(--accent-amber)]">{p.pair}</span>
                      <span className="text-[var(--text-muted)]">
                        {p.base}/{p.quote}
                      </span>
                      <span className="text-right">{fmtNum(p.rate, 4)}</span>
                      <span className="text-right" style={{ color: tone }}>
                        {chg == null ? "—" : `${chg >= 0 ? "+" : ""}${fmtNum(chg, 2)}`}
                      </span>
                    </div>
                  );
                })}
                {!tape.length && (
                  <div className="px-3 py-4 text-[var(--text-muted)]">No Stooq FX quotes</div>
                )}
              </div>
            </>
          ) : (
            <>
              <div
                className="grid grid-cols-[88px_1fr_88px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span>PAIR</span>
                <span>QUOTE</span>
                <span className="text-right">ECB RATE</span>
              </div>
              <div className="flex-1 overflow-auto min-h-0">
                {ecb.map((p: ForexPairRow) => (
                  <div
                    key={p.pair}
                    className="grid grid-cols-[88px_1fr_88px] gap-0 px-2 py-1.5 border-b tabular"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <span className="text-[var(--accent-amber)]">{p.pair}</span>
                    <span className="text-[var(--text-muted)]">{p.quote}</span>
                    <span className="text-right">{fmtNum(p.rate, 6)}</span>
                  </div>
                ))}
                {!ecb.length && (
                  <div className="px-3 py-4 text-[var(--text-muted)]">No ECB reference rates</div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </PanelChrome>
  );
}
