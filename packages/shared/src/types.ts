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
  /** ticker = company-scoped; market = general tape */
  scope?: "ticker" | "market";
  items: NewsItem[];
  sentiment?: number | null;
  meta: ProviderMeta;
}

/* ── Market boards (EXCH / IDX / FX) — free delayed ─────────────────────── */

export interface MarketIndexRow {
  id: string;
  label: string;
  country: string;
  region: string;
  last: number | null;
  change: number | null;
  change_pct: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  as_of?: string | null;
}

export interface MarketIndicesResponse {
  region: string | null;
  indices: MarketIndexRow[];
  meta: ProviderMeta;
}

export interface MarketExchangeRow {
  code: string;
  name: string;
  country: string;
  index: string;
  index_label: string;
  tz: string;
  last: number | null;
  change: number | null;
  change_pct: number | null;
  as_of?: string | null;
}

export interface MarketExchangesResponse {
  exchanges: MarketExchangeRow[];
  meta: ProviderMeta;
}

export interface ForexPairRow {
  pair: string;
  base: string;
  quote: string;
  rate: number | null;
  change?: number | null;
  change_pct?: number | null;
  source?: string;
  as_of?: string | null;
}

export interface ForexResponse {
  base: string;
  pairs: ForexPairRow[];
  ecb_reference: {
    date: string | null;
    pairs: ForexPairRow[];
  };
  meta: ProviderMeta;
}

/* ── Order book / trade tape (OB · BOOK) — free feeds, not OMS ──────────── */

export interface OrderBookLevel {
  price: number;
  size: number | null;
  side: "bid" | "ask";
}

export interface TradePrint {
  t: string;
  price: number;
  size: number | null;
  exchange?: string | null;
  conditions?: string | null;
}

export interface VolumeBar {
  t: string;
  v: number;
  c?: number | null;
}

export interface OrderBookTickerResponse {
  scope: "ticker";
  ticker: string;
  last: number | null;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  spread_bps: number | null;
  volume: number | null;
  /** True only when multi-level depth is present (crypto OKX / paid L2). */
  depth_available: boolean;
  depth_note: string | null;
  levels: OrderBookLevel[];
  trades: TradePrint[];
  volume_bars: VolumeBar[];
  meta: ProviderMeta;
}

export interface ExchangeActivityRow {
  ticker: string;
  last: number | null;
  change_pct: number | null;
  volume: number | null;
}

export interface OrderBookExchangeResponse {
  scope: "exchange";
  code: string;
  name: string;
  country: string;
  index: string;
  index_label: string;
  index_last: number | null;
  index_change_pct: number | null;
  index_volume: number | null;
  /** Proxy: count of liquid names with a printable last. */
  trade_count_proxy: number | null;
  volume_proxy: number | null;
  constituents: ExchangeActivityRow[];
  depth_note: string | null;
  meta: ProviderMeta;
}

export interface OrderBookVenuesResponse {
  scope: "venues";
  venues: Array<{
    code: string;
    name: string;
    country: string;
    index: string;
    index_label: string;
    index_last: number | null;
    index_change_pct: number | null;
    index_volume: number | null;
  }>;
  depth_note: string | null;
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

/* ── Phase 5 expansion envelopes (plan §11) ─────────────────────────────── */

export interface HazardEvent {
  id: string;
  source: "usgs" | "eonet" | "gdacs" | "firms" | string;
  category: string;
  title: string;
  severity: string | null;
  lat: number | null;
  lon: number | null;
  occurred_at: string | null;
  url: string | null;
  summary: string | null;
}

export interface HazardsResponse {
  events: HazardEvent[];
  meta: ProviderMeta;
}

export interface WeatherCurrent {
  temperature_c: number | null;
  wind_speed_kmh: number | null;
  weather_code: number | null;
  weather_label: string | null;
  humidity_pct: number | null;
  observed_at: string | null;
}

export interface WeatherHourly {
  time: string;
  temperature_c: number | null;
  precipitation_mm: number | null;
  weather_code: number | null;
}

export interface WeatherResponse {
  lat: number;
  lon: number;
  location_label: string | null;
  current: WeatherCurrent;
  hourly: WeatherHourly[];
  alerts: { event: string; headline: string | null; ends: string | null }[];
  meta: ProviderMeta;
}

/** CMD ticker ↔ company autocomplete hit. */
export interface SymbolSearchHit {
  ticker: string;
  name: string;
  exchange?: string | null;
}

export interface SymbolSearchResponse {
  query: string;
  results: SymbolSearchHit[];
  meta: ProviderMeta;
}

export interface AisVessel {
  mmsi: string;
  name: string | null;
  lat: number | null;
  lon: number | null;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  ship_type: string | null;
  seen_at: string | null;
}

export interface AisResponse {
  bbox: [number, number, number, number];
  vessels: AisVessel[];
  meta: ProviderMeta;
}

export type AirRole = "cargo" | "passenger" | "mixed" | "unknown";

export interface AirAircraft {
  icao24: string;
  callsign: string | null;
  origin_country: string | null;
  lat: number | null;
  lon: number | null;
  altitude_m: number | null;
  velocity_ms: number | null;
  heading: number | null;
  on_ground: boolean | null;
  cargo: boolean;
  /** Airline / operator from ICAO designator heuristic when known. */
  operator?: string | null;
  /** cargo | passenger | mixed | unknown */
  role?: AirRole | null;
  /** ADS-B type / ICAO type designator when present. */
  aircraft_type?: string | null;
  /** Brief shipping rationale when cargo-inferred. */
  shipping_purpose?: string | null;
  designator?: string | null;
}

export interface AirResponse {
  bbox: [number, number, number, number] | null;
  filter: "all" | "cargo";
  aircraft: AirAircraft[];
  meta: ProviderMeta;
}

export interface CryptoQuote {
  id: string;
  symbol: string;
  name: string;
  price_usd: number | null;
  change_24h_pct: number | null;
  market_cap_usd: number | null;
}

export interface CryptoResponse {
  quotes: CryptoQuote[];
  meta: ProviderMeta;
}

/* ── Phase 6 desk tools (EQS / COMP / PORT) ─────────────────────────────── */

export interface ScreenerFilters {
  sector?: string | null;
  industry?: string | null;
  exchange?: string | null;
  min_market_cap?: number | null;
  max_market_cap?: number | null;
  min_pe?: number | null;
  max_pe?: number | null;
  min_price?: number | null;
  max_price?: number | null;
  limit?: number | null;
}

export interface ScreenerRow {
  ticker: string;
  name: string | null;
  sector: string | null;
  industry: string | null;
  exchange: string | null;
  market_cap: number | null;
  price: number | null;
  pe: number | null;
  beta: number | null;
  volume: number | null;
  source: "fmp" | "cache" | "stub" | string;
}

export interface ScreenerResponse {
  filters: ScreenerFilters;
  rows: ScreenerRow[];
  meta: ProviderMeta;
  fmp_budget_remaining?: number | null;
}

export interface CompareRow {
  ticker: string;
  name: string | null;
  sector: string | null;
  industry: string | null;
  last: number | null;
  change_pct: number | null;
  market_cap: number | null;
  pe: number | null;
  eps: number | null;
  revenue_ttm: number | null;
  beta: number | null;
  profit_margin: number | null;
  is_subject: boolean;
}

export interface CompareResponse {
  ticker: string;
  peers: string[];
  rows: CompareRow[];
  meta: ProviderMeta;
  fmp_budget_remaining?: number | null;
}

/** Client-side PORT notepad entry (localStorage; not a brokerage OMS). */
export interface PortfolioLot {
  ticker: string;
  shares: number | null;
  avg_cost: number | null;
  notes: string;
  added_at: string;
}

/* ── Phase 8 risk overlays (normalized multi-category events) ───────────── */

export type RiskCategoryId = "NATURAL" | "GEOPOLITICAL" | "MARITIME" | "WEATHER";

export interface RiskEvent {
  id: string;
  category: RiskCategoryId[];
  title: string;
  severity: string | null;
  lat: number | null;
  lon: number | null;
  started_at: string | null;
  assets_hint: string[];
  routes_hint: string[];
  source: string;
  url: string | null;
  summary: string | null;
  /** Honest provenance: open-source / delayed / curated keywords */
  provenance: string;
}

export interface RiskOverlapCell {
  /** Coarse grid key for stacked badges (e.g. "n40e-70"). */
  key: string;
  lat: number;
  lon: number;
  count: number;
  categories: RiskCategoryId[];
  event_ids: string[];
}

export interface RiskResponse {
  events: RiskEvent[];
  overlaps: RiskOverlapCell[];
  categories: RiskCategoryId[];
  impact_strip: { label: string; tickers: string[] }[];
  meta: ProviderMeta;
}

/* ── NET / OUTAGE / RADAR — Cloudflare Radar connectivity desk ──────────── */

export interface NetOutageEvent {
  id: string;
  title: string;
  severity: string | null;
  lat: number | null;
  lon: number | null;
  started_at: string | null;
  ended_at?: string | null;
  source: string;
  url: string | null;
  summary: string | null;
  outage_cause?: string | null;
  outage_type?: string | null;
  location_code?: string | null;
  location_name?: string | null;
  scope?: string | null;
  asns?: number[];
  purpose?: string;
  provenance?: string;
}

export interface NetCountryRollup {
  code: string | null;
  name: string;
  count: number;
  severity: string | null;
  causes: string[];
  outage_types: string[];
  lat: number | null;
  lon: number | null;
}

export interface NetResponse {
  purpose: string;
  window: string;
  events: NetOutageEvent[];
  countries: NetCountryRollup[];
  configured: boolean;
  meta: ProviderMeta;
}

/* ── Phase 11 social / awareness / threat (free & open sources) ─────────── */

export type SocVectorId = "finnhub" | "rss" | "reddit" | "x";

export interface SocVectorStatus {
  id: SocVectorId;
  label: string;
  available: boolean;
  mode: DataMode;
  detail: string;
  item_count: number;
}

export interface SocItem {
  id: string;
  headline: string;
  source: string | null;
  url: string | null;
  published_at: string | null;
  summary: string | null;
  vector: SocVectorId;
}

export interface SocResponse {
  ticker: string | null;
  query: string;
  items: SocItem[];
  vectors: SocVectorStatus[];
  meta: ProviderMeta;
}

export type AwareHeatLabel = "Quiet" | "Elevated" | "Hot" | "Extreme";

export interface AwareInput {
  id: string;
  label: string;
  value: number | null;
  weight: number;
  available: boolean;
  detail: string;
}

export interface AwareResponse {
  ticker: string | null;
  query: string;
  score: number;
  heat: AwareHeatLabel;
  velocity_1h: number;
  velocity_24h: number;
  sparkline: number[];
  inputs: AwareInput[];
  meta: ProviderMeta;
}

export type ThreatContext =
  | "equity"
  | "natural"
  | "maritime"
  | "geopolitical"
  | "weather";

export type ThreatMetricKind = "pressure" | "disruption" | "friction" | "stress" | "sensitivity";

export interface ThreatWeight {
  id: string;
  label: string;
  weight: number;
  rationale: string;
}

export interface ThreatInput {
  id: string;
  label: string;
  value: number | null;
  weight: number;
  available: boolean;
  detail: string;
}

export interface ThreatResponse {
  context: ThreatContext;
  subject: string;
  metric_kind: ThreatMetricKind;
  /** Primary heuristic % (pressure / disruption / friction / …) — not a forecast. */
  metric_pct: number;
  /** Separate confidence in the ensemble given available inputs. */
  confidence_pct: number;
  /** up_pressure | down_pressure when equity; null otherwise */
  direction: "up_pressure" | "down_pressure" | null;
  summary: string;
  inputs: ThreatInput[];
  methodology: ThreatWeight[];
  disclaimer: string;
  meta: ProviderMeta;
}
