/** Shared API envelope shapes for C.A.S.T.L.E. REST responses. */

export type DataMode = "LIVE" | "DELAYED" | "POLL" | "CACHE" | "STUB" | "UNAVAILABLE";

export interface ProviderMeta {
  provider: string;
  mode: DataMode;
  cached: boolean;
  fetched_at: string | null;
  ttl_seconds: number | null;
  detail?: string;
}

export interface QuoteResponse {
  ticker: string;
  last: number | null;
  bid: number | null;
  ask: number | null;
  change: number | null;
  change_pct: number | null;
  volume: number | null;
  as_of: string | null;
  meta: ProviderMeta;
}

export interface Bar {
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export type BarRange = "1D" | "1W" | "1M" | "1Y" | "5Y";

export interface BarsResponse {
  ticker: string;
  range: BarRange;
  bars: Bar[];
  meta: ProviderMeta;
}

export interface FundamentalsResponse {
  ticker: string;
  name: string | null;
  sector: string | null;
  industry: string | null;
  description: string | null;
  market_cap: number | null;
  pe: number | null;
  eps: number | null;
  revenue_ttm: number | null;
  employees: number | null;
  website: string | null;
  exchange: string | null;
  meta: ProviderMeta;
}

export interface NewsItem {
  id: string;
  headline: string;
  source: string | null;
  url: string | null;
  published_at: string | null;
  summary: string | null;
}

export interface NewsResponse {
  ticker: string | null;
  items: NewsItem[];
  meta: ProviderMeta;
}

export interface MacroPoint {
  date: string;
  value: number | null;
}

export interface MacroSeriesResponse {
  series_id: string;
  title: string | null;
  units: string | null;
  frequency: string | null;
  points: MacroPoint[];
  meta: ProviderMeta;
}

export interface ProviderStatusEntry {
  name: string;
  configured: boolean;
  role: string;
  status: "ready" | "stub" | "unavailable" | "budget";
  detail?: string;
  remaining_budget?: number | null;
}

export interface ProviderStatusResponse {
  providers: ProviderStatusEntry[];
  stream_mode: DataMode;
  cache_path: string;
}
