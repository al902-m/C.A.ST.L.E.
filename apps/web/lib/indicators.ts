import type { Bar } from "@castle/shared";

/** Simple moving average of closes. */
export function sma(bars: Bar[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i]!.c;
    if (i >= period) sum -= bars[i - period]!.c;
    out.push(i >= period - 1 ? sum / period : null);
  }
  return out;
}

/** Exponential moving average of closes. */
export function ema(bars: Bar[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  const k = 2 / (period + 1);
  let prev: number | null = null;
  for (let i = 0; i < bars.length; i++) {
    const c = bars[i]!.c;
    if (i < period - 1) {
      out.push(null);
      continue;
    }
    if (prev == null) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += bars[j]!.c;
      prev = sum / period;
    } else {
      prev = c * k + prev * (1 - k);
    }
    out.push(prev);
  }
  return out;
}

export function barTimeSec(t: string): number {
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
}
