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

export interface FundamentalRatios {
  pe: number | null;
  eps: number | null;
  beta: number | null;
  dividend_yield: number | null;
  price_to_book: number | null;
  roe: number | null;
  roa: number | null;
  debt_to_equity: number | null;
  current_ratio: number | null;
  profit_margin: number | null;
}

export interface StatementRow {
  period: string | null;
  revenue: number | null;
  gross_profit: number | null;
  operating_income: number | null;
  net_income: number | null;
  eps: number | null;
}

export interface FilingLink {
  form: string | null;
  filed_at: string | null;
  url: string | null;
  title: string | null;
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
  cik?: string | null;
  ratios?: FundamentalRatios | null;
  statements?: StatementRow[] | null;
  filings?: FilingLink[] | null;
  meta: ProviderMeta;
}

export interface NewsItem {
  id: string;
  headline: string;
  source: string | null;
  url: string | null;
  published_at: string | null;
  summary: string | null;
  sentiment?: number | null;
}

export interface NewsResponse {
  ticker: string | null;
  items: NewsItem[];
  sentiment?: number | null;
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

export interface YieldCurvePoint {
  tenor: string;
  series_id: string;
  date: string | null;
  value: number | null;
}

export interface YieldCurveResponse {
  curve: string;
  points: YieldCurvePoint[];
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
