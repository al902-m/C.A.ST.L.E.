"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { Bar, BarRange, BarsResponse, QuoteResponse } from "@castle/shared";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type Time,
} from "lightweight-charts";
import { useEffect, useRef, useState, startTransition } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchBars, fetchQuote } from "@/lib/api";
import { chgColor, fmtNum, fmtPct, fmtVol } from "@/lib/format";
import { barTimeSec, ema, sma } from "@/lib/indicators";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ticker?: string }>;

const RANGES: BarRange[] = ["1D", "1W", "1M", "1Y", "5Y"];

type OhlcvHint = {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  t: string;
};

function toCandle(bars: Bar[]): CandlestickData<Time>[] {
  const out: CandlestickData<Time>[] = [];
  let last = 0;
  for (const b of bars) {
    let t = barTimeSec(b.t);
    if (t <= last) t = last + 1;
    last = t;
    out.push({
      time: t as Time,
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
    });
  }
  return out;
}

function toVolume(bars: Bar[]): HistogramData<Time>[] {
  const out: HistogramData<Time>[] = [];
  let last = 0;
  for (const b of bars) {
    let t = barTimeSec(b.t);
    if (t <= last) t = last + 1;
    last = t;
    const up = b.c >= b.o;
    out.push({
      time: t as Time,
      value: b.v,
      color: up ? "rgba(16,185,129,0.45)" : "rgba(239,68,68,0.45)",
    });
  }
  return out;
}

function toLine(bars: Bar[], values: (number | null)[]): LineData<Time>[] {
  const out: LineData<Time>[] = [];
  let last = 0;
  for (let i = 0; i < bars.length; i++) {
    const v = values[i];
    if (v == null) continue;
    let t = barTimeSec(bars[i]!.t);
    if (t <= last) t = last + 1;
    last = t;
    out.push({ time: t as Time, value: v });
  }
  return out;
}

export function GraphPanel(props: Props) {
  const { activeTicker, setLastCacheHit, setLastProvider } = useShell();
  const ticker = (props.params?.ticker || activeTicker || "AAPL").toUpperCase();
  const debouncedTicker = useDebouncedValue(ticker, 220);
  const [range, setRange] = useState<BarRange>("1M");
  const [showSma, setShowSma] = useState(true);
  const [showEma, setShowEma] = useState(true);
  const [bars, setBars] = useState<BarsResponse | null>(null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<OhlcvHint | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const smaRef = useRef<ISeriesApi<"Line"> | null>(null);
  const emaRef = useRef<ISeriesApi<"Line"> | null>(null);
  const barsRef = useRef<Bar[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!bars) setLoading(true);
      setError(null);
      try {
        const [b, q] = await Promise.all([
          fetchBars(debouncedTicker, range),
          fetchQuote(debouncedTicker),
        ]);
        if (cancelled) return;
        startTransition(() => {
          setBars(b);
          setQuote(q);
          setLastCacheHit(Boolean(b.meta.cached || q.meta.cached));
          setLastProvider(b.meta.provider || q.meta.provider);
          const last = b.bars[b.bars.length - 1];
          if (last) {
            setHint({ o: last.o, h: last.h, l: last.l, c: last.c, v: last.v, t: last.t });
          }
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "GP failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTicker, range, setLastCacheHit, setLastProvider]);

  // Chart lifecycle
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9AA0A6",
        fontFamily: "IBM Plex Mono, ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(42,45,56,0.55)" },
        horzLines: { color: "rgba(42,45,56,0.55)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#2A2D38" },
      timeScale: { borderColor: "#2A2D38", timeVisible: range === "1D" || range === "1W" },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candle = chart.addSeries(CandlestickSeries, {
      upColor: "#10B981",
      downColor: "#EF4444",
      borderUpColor: "#10B981",
      borderDownColor: "#EF4444",
      wickUpColor: "#10B981",
      wickDownColor: "#EF4444",
    });
    const vol = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    const smaLine = chart.addSeries(LineSeries, {
      color: "#F5A623",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const emaLine = chart.addSeries(LineSeries, {
      color: "#60A5FA",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chart.subscribeCrosshairMove((param) => {
      const seriesData = param.seriesData.get(candle) as CandlestickData<Time> | undefined;
      if (!seriesData || !param.time) {
        const last = barsRef.current[barsRef.current.length - 1];
        if (last) {
          setHint({ o: last.o, h: last.h, l: last.l, c: last.c, v: last.v, t: last.t });
        }
        return;
      }
      const tSec = typeof param.time === "number" ? param.time : 0;
      const match = barsRef.current.find((b) => barTimeSec(b.t) === tSec);
      setHint({
        o: seriesData.open,
        h: seriesData.high,
        l: seriesData.low,
        c: seriesData.close,
        v: match?.v ?? 0,
        t: match?.t ?? "",
      });
    });

    chartRef.current = chart;
    candleRef.current = candle;
    volRef.current = vol;
    smaRef.current = smaLine;
    emaRef.current = emaLine;

    const ro = new ResizeObserver(() => {
      if (!hostRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({
        width: hostRef.current.clientWidth,
        height: hostRef.current.clientHeight,
      });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volRef.current = null;
      smaRef.current = null;
      emaRef.current = null;
    };
  }, [range]);

  // Push data
  useEffect(() => {
    const list = bars?.bars ?? [];
    barsRef.current = list;
    if (!candleRef.current || !volRef.current || !smaRef.current || !emaRef.current) return;
    if (!list.length) {
      candleRef.current.setData([]);
      volRef.current.setData([]);
      smaRef.current.setData([]);
      emaRef.current.setData([]);
      return;
    }
    candleRef.current.setData(toCandle(list));
    volRef.current.setData(toVolume(list));
    smaRef.current.setData(showSma ? toLine(list, sma(list, 20)) : []);
    emaRef.current.setData(showEma ? toLine(list, ema(list, 12)) : []);
    chartRef.current?.timeScale().fitContent();
  }, [bars, showSma, showEma]);

  const chg = quote?.change_pct;

  return (
    <PanelChrome title={`GP · ${ticker}`} meta={bars?.meta ?? quote?.meta} error={error}>
      <div className="h-full flex flex-col min-h-0 relative">
        <div
          className="flex flex-wrap items-center gap-2 px-2 py-1.5 border-b text-[11px] font-mono shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span className="text-base tabular text-[var(--text-primary)]">
            {quote?.last != null ? quote.last.toFixed(2) : "—"}
          </span>
          <span className="tabular" style={{ color: chgColor(chg) }}>
            {fmtPct(chg)}
          </span>
          <div className="flex items-center gap-0.5 ml-2">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className="px-1.5 py-0.5 tracking-wider"
                style={{
                  color: range === r ? "var(--accent-amber)" : "var(--text-muted)",
                  boxShadow: range === r ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
                }}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowSma((v) => !v)}
            className="ml-auto px-1.5"
            style={{ color: showSma ? "#F5A623" : "var(--text-muted)" }}
          >
            SMA20
          </button>
          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className="px-1.5"
            style={{ color: showEma ? "#60A5FA" : "var(--text-muted)" }}
          >
            EMA12
          </button>
        </div>

        {hint && (
          <div
            className="flex flex-wrap gap-x-3 gap-y-0.5 px-2 py-1 text-[11px] font-mono tabular text-[var(--text-muted)] shrink-0 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span>O {fmtNum(hint.o)}</span>
            <span>H {fmtNum(hint.h)}</span>
            <span>L {fmtNum(hint.l)}</span>
            <span style={{ color: chgColor(hint.c - hint.o) }}>C {fmtNum(hint.c)}</span>
            <span>V {fmtVol(hint.v)}</span>
            <span className="ml-auto">{hint.t ? hint.t.slice(0, 16) : ""}</span>
          </div>
        )}

        {/* Host must stay mounted so lightweight-charts can init on first paint */}
        <div ref={hostRef} className="flex-1 min-h-[180px] w-full" />

        {loading && !bars?.bars?.length && (
          <div className="absolute inset-0 top-10 bg-[var(--bg-panel)]/80">
            <Skeleton rows={10} />
          </div>
        )}

        {(!loading && (!bars?.bars?.length || bars.meta.mode === "STUB")) && (
          <div className="px-2 py-1 text-[11px] font-mono text-[var(--text-muted)] shrink-0">
            {bars?.meta.mode === "STUB"
              ? "STUB bars — Alpaca empty; Finnhub/Twelve fallback unavailable"
              : "No bars"}
            {bars?.meta.detail ? ` · ${bars.meta.detail}` : ""}
          </div>
        )}
      </div>
    </PanelChrome>
  );
}
