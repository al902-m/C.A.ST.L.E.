"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type {
  OrderBookExchangeResponse,
  OrderBookLevel,
  OrderBookTickerResponse,
  OrderBookVenuesResponse,
  TradePrint,
  VolumeBar,
} from "@castle/shared";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useShell } from "@/components/shell/ShellContext";
import {
  fetchOrderBookExchange,
  fetchOrderBookTicker,
  fetchOrderBookVenues,
} from "@/lib/api";
import { chgColor, fmtNum, fmtPct, fmtTs, fmtVol } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{
  ticker?: string;
  exchange?: string;
  scope?: "ticker" | "exchange" | "venues";
}>;

type Board =
  | OrderBookTickerResponse
  | OrderBookExchangeResponse
  | OrderBookVenuesResponse;

const VENUE_CODES = new Set([
  "NYSE",
  "NASDAQ",
  "TSX",
  "B3",
  "BMV",
  "LSE",
  "XETRA",
  "EPA",
  "SIX",
  "BME",
  "TSE",
  "HKEX",
  "SSE",
  "KRX",
  "BSE",
  "ASX",
]);

function isVenuesScope(arg?: string | null): boolean {
  const a = (arg || "").toUpperCase();
  return a === "EXCH" || a === "EXCHANGES" || a === "VENUES" || a === "*";
}

function VolumeBars({ bars }: { bars: VolumeBar[] }) {
  const max = useMemo(() => Math.max(1, ...bars.map((b) => b.v || 0)), [bars]);
  if (!bars.length) {
    return (
      <div className="px-2 py-2 text-[11px] text-[var(--text-muted)] font-mono">
        Volume bars unavailable
      </div>
    );
  }
  return (
    <div className="flex items-end gap-px h-14 px-2 py-1">
      {bars.slice(-40).map((b, i) => {
        const h = Math.max(2, Math.round(((b.v || 0) / max) * 48));
        return (
          <div
            key={`${b.t}-${i}`}
            title={`${fmtTs(b.t)} · vol ${fmtVol(b.v)}${b.c != null ? ` · ${fmtNum(b.c, 2)}` : ""}`}
            className="flex-1 min-w-[2px] max-w-[8px] rounded-sm"
            style={{
              height: h,
              background: "var(--accent-amber)",
              opacity: 0.35 + (h / 48) * 0.55,
            }}
          />
        );
      })}
    </div>
  );
}

function BookLadder({ levels }: { levels: OrderBookLevel[] }) {
  const bids = levels
    .filter((l) => l.side === "bid")
    .sort((a, b) => b.price - a.price)
    .slice(0, 12);
  const asks = levels
    .filter((l) => l.side === "ask")
    .sort((a, b) => a.price - b.price)
    .slice(0, 12);
  const maxSz = Math.max(
    1,
    ...bids.map((l) => l.size || 0),
    ...asks.map((l) => l.size || 0),
  );

  if (!bids.length && !asks.length) {
    return (
      <div className="px-2 py-3 text-[12px] font-mono text-[var(--text-muted)]">
        Depth unavailable on free tier
      </div>
    );
  }

  const row = (l: OrderBookLevel, side: "bid" | "ask") => {
    const pct = Math.min(100, ((l.size || 0) / maxSz) * 100);
    const tone = side === "bid" ? "var(--semantic-up)" : "var(--semantic-down)";
    return (
      <div
        key={`${side}-${l.price}`}
        className="relative grid grid-cols-[1fr_72px_72px] gap-1 px-2 py-0.5 text-[12px] font-mono tabular"
      >
        <div
          className="absolute inset-y-0 opacity-20"
          style={{
            background: tone,
            width: `${pct}%`,
            [side === "bid" ? "right" : "left"]: 0,
          }}
        />
        <span style={{ color: tone }} className="relative text-right pr-1">
          {side === "ask" ? fmtNum(l.price, l.price < 10 ? 4 : 2) : ""}
        </span>
        <span className="relative text-right text-[var(--text-muted)]">
          {fmtVol(l.size)}
        </span>
        <span style={{ color: tone }} className="relative text-right">
          {side === "bid" ? fmtNum(l.price, l.price < 10 ? 4 : 2) : ""}
        </span>
      </div>
    );
  };

  return (
    <div className="font-mono">
      <div
        className="grid grid-cols-[1fr_72px_72px] gap-1 px-2 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="text-right">ASK</span>
        <span className="text-right">SIZE</span>
        <span className="text-right">BID</span>
      </div>
      <div className="flex flex-col-reverse">{asks.map((l) => row(l, "ask"))}</div>
      <div
        className="my-1 border-y px-2 py-1 text-[10px] tracking-[0.12em] text-[var(--text-muted)]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        TOUCH
      </div>
      <div>{bids.map((l) => row(l, "bid"))}</div>
    </div>
  );
}

function TradeTape({ trades }: { trades: TradePrint[] }) {
  if (!trades.length) {
    return (
      <div className="px-2 py-2 text-[12px] font-mono text-[var(--text-muted)]">
        No recent prints on free feed
      </div>
    );
  }
  return (
    <div className="font-mono text-[12px]">
      <div
        className="grid grid-cols-[72px_1fr_64px_48px] gap-1 px-2 py-1 text-[10px] tracking-[0.14em] text-[var(--text-muted)] border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span>TIME</span>
        <span className="text-right">PX</span>
        <span className="text-right">SIZE</span>
        <span className="text-right">X</span>
      </div>
      <div className="max-h-48 overflow-auto">
        {trades.map((t, i) => (
          <div
            key={`${t.t}-${t.price}-${i}`}
            className="grid grid-cols-[72px_1fr_64px_48px] gap-1 px-2 py-0.5 border-b tabular"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span className="text-[var(--text-muted)] truncate">
              {(t.t || "").slice(11, 19) || "—"}
            </span>
            <span className="text-right text-[var(--accent-amber)]">
              {fmtNum(t.price, t.price < 10 ? 4 : 2)}
            </span>
            <span className="text-right">{fmtVol(t.size)}</span>
            <span className="text-right text-[var(--text-muted)] truncate">
              {t.exchange || "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrderBookPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const paramTicker = props.params?.ticker;
  const paramExchange = props.params?.exchange;
  const paramScope = props.params?.scope;

  const resolved = useMemo(() => {
    if (paramScope === "venues" || isVenuesScope(paramExchange)) {
      return { kind: "venues" as const };
    }
    if (paramScope === "exchange" || (paramExchange && VENUE_CODES.has(paramExchange.toUpperCase()))) {
      return { kind: "exchange" as const, code: (paramExchange || "").toUpperCase() };
    }
    // Ticker path — allow exchange code passed as ticker from CMD args
    const t = (paramTicker || activeTicker || "AAPL").toUpperCase();
    if (VENUE_CODES.has(t) && !paramTicker) {
      // Only when no explicit ticker: don't hijack AAPL etc.
    }
    if (paramExchange && VENUE_CODES.has(paramExchange.toUpperCase())) {
      return { kind: "exchange" as const, code: paramExchange.toUpperCase() };
    }
    if (VENUE_CODES.has(t) && props.params?.scope === "exchange") {
      return { kind: "exchange" as const, code: t };
    }
    // CMD: OB NYSE sets exchange via panel params; ticker-only uses symbol
    if (props.params?.exchange) {
      const ex = props.params.exchange.toUpperCase();
      if (isVenuesScope(ex)) return { kind: "venues" as const };
      if (VENUE_CODES.has(ex)) return { kind: "exchange" as const, code: ex };
    }
    return { kind: "ticker" as const, ticker: t };
  }, [paramTicker, paramExchange, paramScope, activeTicker, props.params?.exchange, props.params?.scope]);

  const [data, setData] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        let d: Board;
        if (resolved.kind === "venues") {
          d = await fetchOrderBookVenues();
        } else if (resolved.kind === "exchange") {
          d = await fetchOrderBookExchange(resolved.code);
        } else {
          d = await fetchOrderBookTicker(resolved.ticker);
        }
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "OB failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolved, setLastCacheHit, setLastProvider]);

  const title =
    resolved.kind === "venues"
      ? "OB · VENUES"
      : resolved.kind === "exchange"
        ? `OB · ${resolved.code}`
        : `OB · ${resolved.ticker}`;

  return (
    <PanelChrome title={title} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={14} />
      ) : resolved.kind === "venues" && data && data.scope === "venues" ? (
        <VenuesView data={data} onOpen={(code) => focusPanel("OB", null, [code])} />
      ) : resolved.kind === "exchange" && data && data.scope === "exchange" ? (
        <ExchangeView
          data={data}
          onOpenTicker={(t) => focusPanel("OB", t)}
          onVenues={() => focusPanel("OB", null, ["EXCH"])}
        />
      ) : data && data.scope === "ticker" ? (
        <TickerView
          data={data}
          onVenues={() => focusPanel("OB", null, ["EXCH"])}
        />
      ) : (
        <div className="p-3 text-[13px] font-mono text-[var(--text-muted)]">No OB data</div>
      )}
    </PanelChrome>
  );
}

function TickerView({
  data,
  onVenues,
}: {
  data: OrderBookTickerResponse;
  onVenues: () => void;
}) {
  return (
    <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
      <div
        className="px-2 py-1.5 border-b shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="text-[10px] tracking-[0.14em] text-[var(--text-muted)]">
          OB · tape / liquidity · research only
        </span>
        <button
          type="button"
          className="text-[10px] tracking-[0.12em] text-[var(--accent-amber)] hover:underline ml-auto"
          onClick={onVenues}
        >
          VENUES
        </button>
      </div>

      <div
        className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-2 py-2 border-b shrink-0 tabular"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <Metric label="LAST" value={fmtNum(data.last, data.last != null && data.last < 10 ? 4 : 2)} />
        <Metric label="BID" value={fmtNum(data.bid, data.bid != null && data.bid < 10 ? 4 : 2)} tone="var(--semantic-up)" />
        <Metric label="ASK" value={fmtNum(data.ask, data.ask != null && data.ask < 10 ? 4 : 2)} tone="var(--semantic-down)" />
        <Metric
          label="SPREAD"
          value={
            data.spread == null
              ? "—"
              : `${fmtNum(data.spread, 4)}${data.spread_bps != null ? ` · ${fmtNum(data.spread_bps, 1)}bps` : ""}`
          }
        />
        <Metric label="VOLUME" value={fmtVol(data.volume)} />
        <Metric label="PRINTS" value={String(data.trades.length)} />
        <Metric
          label="DEPTH"
          value={data.depth_available ? "L2" : "NBBO"}
          tone={data.depth_available ? "var(--semantic-up)" : "var(--accent-amber)"}
        />
      </div>

      {data.depth_note ? (
        <div
          className="px-2 py-1.5 text-[11px] text-[var(--accent-amber)] border-b shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {data.depth_note}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 flex-1 min-h-0">
        <div className="border-b lg:border-b-0 lg:border-r min-h-0 overflow-auto" style={{ borderColor: "var(--border-subtle)" }}>
          <SectionHead>BOOK</SectionHead>
          <BookLadder levels={data.levels} />
        </div>
        <div className="min-h-0 overflow-auto flex flex-col">
          <SectionHead>TAPE</SectionHead>
          <TradeTape trades={data.trades} />
          <SectionHead>VOLUME · INTRADAY</SectionHead>
          <VolumeBars bars={data.volume_bars} />
        </div>
      </div>
    </div>
  );
}

function ExchangeView({
  data,
  onOpenTicker,
  onVenues,
}: {
  data: OrderBookExchangeResponse;
  onOpenTicker: (t: string) => void;
  onVenues: () => void;
}) {
  return (
    <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
      <div
        className="px-2 py-1.5 border-b shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="text-[10px] tracking-[0.14em] text-[var(--text-muted)]">
          OB · venue activity · volume proxies
        </span>
        <button
          type="button"
          className="text-[10px] tracking-[0.12em] text-[var(--accent-amber)] hover:underline ml-auto"
          onClick={onVenues}
        >
          ALL VENUES
        </button>
      </div>

      <div
        className="px-2 py-2 border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="text-[var(--accent-amber)] tracking-wider">{data.code}</div>
        <div className="text-[12px] text-[var(--text-muted)]">{data.name}</div>
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 tabular">
          <Metric label="INDEX" value={`${data.index_label}`} />
          <Metric label="LAST" value={fmtNum(data.index_last, 2)} />
          <Metric
            label="CHG%"
            value={fmtPct(data.index_change_pct)}
            tone={chgColor(data.index_change_pct)}
          />
          <Metric label="IDX VOL" value={fmtVol(data.index_volume)} />
          <Metric label="PROXY N" value={String(data.trade_count_proxy ?? "—")} />
          <Metric label="PROXY VOL" value={fmtVol(data.volume_proxy)} />
        </div>
      </div>

      {data.depth_note ? (
        <div
          className="px-2 py-1.5 text-[11px] text-[var(--accent-amber)] border-b shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {data.depth_note}
        </div>
      ) : null}

      <SectionHead>LIQUID PROXIES</SectionHead>
      <div
        className="grid grid-cols-[72px_1fr_64px_72px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span>SYM</span>
        <span className="text-right">LAST</span>
        <span className="text-right">CHG%</span>
        <span className="text-right">VOL</span>
      </div>
      <div className="flex-1 overflow-auto min-h-0">
        {data.constituents.map((r) => (
          <button
            key={r.ticker}
            type="button"
            className="grid grid-cols-[72px_1fr_64px_72px] gap-0 px-2 py-1.5 border-b w-full text-left hover:bg-[var(--bg-elevated)] tabular"
            style={{ borderColor: "var(--border-subtle)" }}
            onClick={() => onOpenTicker(r.ticker)}
            title={`Open OB · ${r.ticker}`}
          >
            <span className="text-[var(--accent-amber)]">{r.ticker}</span>
            <span className="text-right">{fmtNum(r.last, 2)}</span>
            <span className="text-right" style={{ color: chgColor(r.change_pct) }}>
              {fmtPct(r.change_pct)}
            </span>
            <span className="text-right text-[var(--text-muted)]">{fmtVol(r.volume)}</span>
          </button>
        ))}
        {!data.constituents.length ? (
          <div className="px-2 py-3 text-[var(--text-muted)]">No proxy prints</div>
        ) : null}
      </div>
    </div>
  );
}

function VenuesView({
  data,
  onOpen,
}: {
  data: OrderBookVenuesResponse;
  onOpen: (code: string) => void;
}) {
  return (
    <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
      <div
        className="px-2 py-1.5 border-b text-[10px] tracking-[0.14em] text-[var(--text-muted)] shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        OB · venue board · index volume proxies (delayed)
      </div>
      {data.depth_note ? (
        <div
          className="px-2 py-1.5 text-[11px] text-[var(--accent-amber)] border-b shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {data.depth_note}
        </div>
      ) : null}
      <div
        className="grid grid-cols-[64px_1fr_40px_72px_64px_72px] gap-0 px-2 py-1 text-[10px] text-[var(--text-muted)] tracking-[0.14em] border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span>CODE</span>
        <span>NAME</span>
        <span>CC</span>
        <span className="text-right">INDEX</span>
        <span className="text-right">CHG%</span>
        <span className="text-right">VOL</span>
      </div>
      <div className="flex-1 overflow-auto min-h-0">
        {data.venues.map((v) => (
          <button
            key={v.code}
            type="button"
            className="grid grid-cols-[64px_1fr_40px_72px_64px_72px] gap-0 px-2 py-1.5 border-b w-full text-left hover:bg-[var(--bg-elevated)] tabular"
            style={{ borderColor: "var(--border-subtle)" }}
            onClick={() => onOpen(v.code)}
            title={`Open OB · ${v.code}`}
          >
            <span className="text-[var(--accent-amber)]">{v.code}</span>
            <span className="truncate pr-2">{v.name}</span>
            <span className="text-[var(--text-muted)]">{v.country}</span>
            <span className="text-right">{fmtNum(v.index_last, 2)}</span>
            <span className="text-right" style={{ color: chgColor(v.index_change_pct) }}>
              {fmtPct(v.index_change_pct)}
            </span>
            <span className="text-right text-[var(--text-muted)]">{fmtVol(v.index_volume)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SectionHead({ children }: { children: ReactNode }) {
  return (
    <div
      className="px-2 py-1 text-[10px] tracking-[0.16em] text-[var(--text-muted)] border-b shrink-0"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      {children}
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <div className="text-[10px] tracking-[0.14em] text-[var(--text-muted)]">{label}</div>
      <div className="text-[13px]" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
    </div>
  );
}
