"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { PortfolioLot, QuoteResponse } from "@castle/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchQuote } from "@/lib/api";
import { chgColor, fmtNum, fmtPct } from "@/lib/format";
import { loadPortfolio, removeLot, savePortfolio, upsertLot } from "@/lib/portfolio";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

export function PortPanel(props: Props) {
  const { activeTicker, setActiveTicker, focusPanel, addToWatchlist } = useShell();
  const [lots, setLots] = useState<PortfolioLot[]>([]);
  const [quotes, setQuotes] = useState<Record<string, QuoteResponse | null>>({});
  const [loading, setLoading] = useState(true);
  const [tickerIn, setTickerIn] = useState(
    (props.params?.ticker || activeTicker || "").toUpperCase(),
  );
  const [sharesIn, setSharesIn] = useState("");
  const [costIn, setCostIn] = useState("");
  const [notesIn, setNotesIn] = useState("");

  useEffect(() => {
    setLots(loadPortfolio());
  }, []);

  useEffect(() => {
    if (props.params?.ticker) setTickerIn(props.params.ticker.toUpperCase());
  }, [props.params?.ticker]);

  const persist = useCallback((next: PortfolioLot[]) => {
    setLots(next);
    savePortfolio(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!lots.length) {
        setQuotes({});
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const entries = await Promise.all(
          lots.map(async (l) => {
            try {
              return [l.ticker, await fetchQuote(l.ticker)] as const;
            } catch {
              return [l.ticker, null] as const;
            }
          }),
        );
        if (cancelled) return;
        const map: Record<string, QuoteResponse | null> = {};
        for (const [t, q] of entries) map[t] = q;
        setQuotes(map);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lots]);

  const totals = useMemo(() => {
    let mkt = 0;
    let cost = 0;
    for (const l of lots) {
      const last = quotes[l.ticker]?.last;
      if (l.shares != null && last != null) mkt += l.shares * last;
      if (l.shares != null && l.avg_cost != null) cost += l.shares * l.avg_cost;
    }
    return { mkt, cost, pnl: mkt - cost };
  }, [lots, quotes]);

  const anyMeta = Object.values(quotes).find((q) => q)?.meta ?? null;

  return (
    <PanelChrome title="PORT · NOTEPAD" meta={anyMeta} error={null}>
      <div className="h-full flex flex-col min-h-0 font-mono text-[13px]">
        <div
          className="shrink-0 px-2 py-1 text-[11px] text-[var(--text-muted)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          Personal notepad · localStorage only · not a brokerage OMS / not a system of record
        </div>

        <form
          className="shrink-0 grid grid-cols-2 lg:grid-cols-6 gap-2 p-2 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onSubmit={(e) => {
            e.preventDefault();
            const t = tickerIn.trim().toUpperCase();
            if (!t) return;
            const shares = sharesIn.trim() ? Number(sharesIn) : null;
            const avg_cost = costIn.trim() ? Number(costIn) : null;
            const next = upsertLot(lots, {
              ticker: t,
              shares: Number.isFinite(shares as number) ? shares : null,
              avg_cost: Number.isFinite(avg_cost as number) ? avg_cost : null,
              notes: notesIn,
            });
            persist(next);
            addToWatchlist(t);
            setSharesIn("");
            setCostIn("");
            setNotesIn("");
          }}
        >
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">TICKER</span>
            <input
              value={tickerIn}
              onChange={(e) => setTickerIn(e.target.value.toUpperCase())}
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border"
              style={{ borderColor: "var(--border-subtle)" }}
              required
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">SHARES</span>
            <input
              value={sharesIn}
              onChange={(e) => setSharesIn(e.target.value)}
              placeholder="optional"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border tabular"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">AVG COST</span>
            <input
              value={costIn}
              onChange={(e) => setCostIn(e.target.value)}
              placeholder="optional"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border tabular"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="flex flex-col gap-0.5 col-span-2">
            <span className="text-[11px] text-[var(--text-muted)] tracking-wider">NOTES</span>
            <input
              value={notesIn}
              onChange={(e) => setNotesIn(e.target.value)}
              placeholder="thesis / reminder"
              className="bg-[var(--bg-elevated)] px-2 py-1 outline-none border"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full px-2 py-1 text-[var(--accent-amber)] border hover:bg-[var(--bg-elevated)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              SAVE
            </button>
          </div>
        </form>

        <div
          className="shrink-0 flex gap-4 px-3 py-1.5 text-[11px] tracking-wider border-b tabular"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span>
            MKT <span className="text-[var(--text-primary)]">{fmtNum(totals.mkt, 0)}</span>
          </span>
          <span>
            COST <span className="text-[var(--text-primary)]">{fmtNum(totals.cost, 0)}</span>
          </span>
          <span style={{ color: chgColor(totals.pnl) }}>
            P&L {totals.pnl >= 0 ? "+" : ""}
            {fmtNum(totals.pnl, 0)}
          </span>
        </div>

        {loading && lots.length > 0 ? (
          <Skeleton rows={6} />
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full tabular">
              <thead>
                <tr className="text-[var(--text-muted)] text-left text-[11px] tracking-wider">
                  <th className="px-2 py-1">TICKER</th>
                  <th className="px-2 py-1 text-right">SHARES</th>
                  <th className="px-2 py-1 text-right">AVG</th>
                  <th className="px-2 py-1 text-right">LAST</th>
                  <th className="px-2 py-1 text-right">% CHG</th>
                  <th className="px-2 py-1 text-right">MKT</th>
                  <th className="px-2 py-1 text-right">P&L</th>
                  <th className="px-2 py-1">NOTES</th>
                  <th className="px-2 py-1" />
                </tr>
              </thead>
              <tbody>
                {lots.map((l) => {
                  const q = quotes[l.ticker];
                  const last = q?.last ?? null;
                  const mkt =
                    l.shares != null && last != null ? l.shares * last : null;
                  const cost =
                    l.shares != null && l.avg_cost != null ? l.shares * l.avg_cost : null;
                  const pnl = mkt != null && cost != null ? mkt - cost : null;
                  return (
                    <tr
                      key={l.ticker}
                      className="border-t hover:bg-[var(--bg-elevated)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <td
                        className="px-2 py-1.5 text-[var(--accent-amber)] cursor-pointer"
                        onClick={() => {
                          setActiveTicker(l.ticker);
                          focusPanel("GP", l.ticker);
                        }}
                      >
                        {l.ticker}
                      </td>
                      <td className="px-2 py-1.5 text-right">{fmtNum(l.shares, 2)}</td>
                      <td className="px-2 py-1.5 text-right">{fmtNum(l.avg_cost)}</td>
                      <td className="px-2 py-1.5 text-right">{fmtNum(last)}</td>
                      <td
                        className="px-2 py-1.5 text-right"
                        style={{ color: chgColor(q?.change_pct) }}
                      >
                        {fmtPct(q?.change_pct)}
                      </td>
                      <td className="px-2 py-1.5 text-right">{fmtNum(mkt, 0)}</td>
                      <td className="px-2 py-1.5 text-right" style={{ color: chgColor(pnl) }}>
                        {pnl == null ? "—" : `${pnl >= 0 ? "+" : ""}${fmtNum(pnl, 0)}`}
                      </td>
                      <td className="px-2 py-1.5 truncate max-w-[160px] text-[var(--text-muted)]">
                        {l.notes || "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          className="text-[var(--semantic-down)] hover:underline"
                          onClick={() => persist(removeLot(lots, l.ticker))}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {lots.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-3 py-6 text-center text-[var(--text-muted)]">
                      Empty — add a ticker notepad row (shares/cost optional)
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PanelChrome>
  );
}
