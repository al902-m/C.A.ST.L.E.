import type {
  AirResponse,
  AisResponse,
  AwareResponse,
  BarsResponse,
  CompareResponse,
  CryptoResponse,
  FundamentalsResponse,
  HazardsResponse,
  MacroSeriesResponse,
  NewsResponse,
  ProviderStatusResponse,
  QuoteResponse,
  ScreenerFilters,
  ScreenerResponse,
  RiskResponse,
  SocResponse,
  SymbolSearchResponse,
  ThreatResponse,
  WeatherResponse,
  YieldCurveResponse,
  MarketExchangesResponse,
  MarketIndicesResponse,
  ForexResponse,
  OrderBookTickerResponse,
  OrderBookExchangeResponse,
  OrderBookVenuesResponse,
  NetResponse,
} from "@castle/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, signal ? { signal } : undefined);
  if (!res.ok) {
    throw new Error(`${path} → HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function fetchHealth() {
  return getJson<{ status?: string; phase?: string; product?: string }>("/health");
}

export function fetchQuote(ticker: string) {
  return getJson<QuoteResponse>(`/v1/quotes/${encodeURIComponent(ticker)}`);
}

export function fetchBars(ticker: string, range = "1M") {
  return getJson<BarsResponse>(
    `/v1/bars/${encodeURIComponent(ticker)}?range=${encodeURIComponent(range)}`,
  );
}

export function fetchFundamentals(ticker: string) {
  return getJson<FundamentalsResponse>(`/v1/fundamentals/${encodeURIComponent(ticker)}`);
}

export function fetchNews(ticker?: string | null, signal?: AbortSignal) {
  const q = ticker ? `?ticker=${encodeURIComponent(ticker)}` : "";
  return getJson<NewsResponse>(`/v1/news${q}`, signal);
}

export function fetchMacroSeries(seriesId: string) {
  return getJson<MacroSeriesResponse>(`/v1/macro/series/${encodeURIComponent(seriesId)}`);
}

export function fetchYieldCurve() {
  return getJson<YieldCurveResponse>("/v1/macro/yield-curve");
}

export function fetchProviderStatus() {
  return getJson<ProviderStatusResponse>("/v1/provider-status");
}

export function fetchHazards() {
  return getJson<HazardsResponse>("/v1/hazards");
}

export function fetchWeather(lat?: number, lon?: number) {
  const params = new URLSearchParams();
  if (lat != null) params.set("lat", String(lat));
  if (lon != null) params.set("lon", String(lon));
  const q = params.toString();
  return getJson<WeatherResponse>(`/v1/weather${q ? `?${q}` : ""}`);
}

export function fetchAis(bbox?: string | null) {
  const q = bbox ? `?bbox=${encodeURIComponent(bbox)}` : "";
  return getJson<AisResponse>(`/v1/ais${q}`);
}

export function fetchAir(bbox?: string | null, cargo = true) {
  const params = new URLSearchParams();
  if (bbox) params.set("bbox", bbox);
  params.set("cargo", cargo ? "true" : "false");
  return getJson<AirResponse>(`/v1/air?${params.toString()}`);
}

export function fetchCrypto(ids?: string | null) {
  const q = ids ? `?ids=${encodeURIComponent(ids)}` : "";
  return getJson<CryptoResponse>(`/v1/crypto${q}`);
}

export function fetchScreener(filters: ScreenerFilters = {}) {
  const params = new URLSearchParams();
  if (filters.sector) params.set("sector", filters.sector);
  if (filters.industry) params.set("industry", filters.industry);
  if (filters.exchange) params.set("exchange", filters.exchange);
  if (filters.min_market_cap != null) params.set("min_market_cap", String(filters.min_market_cap));
  if (filters.max_market_cap != null) params.set("max_market_cap", String(filters.max_market_cap));
  if (filters.min_pe != null) params.set("min_pe", String(filters.min_pe));
  if (filters.max_pe != null) params.set("max_pe", String(filters.max_pe));
  if (filters.min_price != null) params.set("min_price", String(filters.min_price));
  if (filters.max_price != null) params.set("max_price", String(filters.max_price));
  if (filters.limit != null) params.set("limit", String(filters.limit));
  const q = params.toString();
  return getJson<ScreenerResponse>(`/v1/screener${q ? `?${q}` : ""}`);
}

export function fetchCompare(ticker: string, maxPeers = 5) {
  return getJson<CompareResponse>(
    `/v1/compare/${encodeURIComponent(ticker)}?max_peers=${maxPeers}`,
  );
}

export function fetchRisk(categories?: string[] | null) {
  const params = new URLSearchParams();
  if (categories?.length) params.set("categories", categories.join(","));
  const q = params.toString();
  return getJson<RiskResponse>(`/v1/risk${q ? `?${q}` : ""}`);
}

export function fetchSocial(ticker?: string | null, q?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (ticker) params.set("ticker", ticker);
  if (q) params.set("q", q);
  const qs = params.toString();
  return getJson<SocResponse>(`/v1/social${qs ? `?${qs}` : ""}`, signal);
}

export function fetchAware(ticker?: string | null, q?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (ticker) params.set("ticker", ticker);
  if (q) params.set("q", q);
  const qs = params.toString();
  return getJson<AwareResponse>(`/v1/aware${qs ? `?${qs}` : ""}`, signal);
}

export function fetchThreat(
  opts: {
    context?: string | null;
    ticker?: string | null;
    subject?: string | null;
  } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (opts.context) params.set("context", opts.context);
  if (opts.ticker) params.set("ticker", opts.ticker);
  if (opts.subject) params.set("subject", opts.subject);
  const qs = params.toString();
  return getJson<ThreatResponse>(`/v1/threat${qs ? `?${qs}` : ""}`, signal);
}

export function fetchSymbolSearch(q: string, limit = 12, signal?: AbortSignal) {
  const params = new URLSearchParams();
  params.set("q", q);
  params.set("limit", String(limit));
  return getJson<SymbolSearchResponse>(`/v1/symbols/search?${params.toString()}`, signal);
}

export function fetchExchanges() {
  return getJson<MarketExchangesResponse>("/v1/markets/exchanges");
}

export function fetchIndices(region?: string | null) {
  const q = region ? `?region=${encodeURIComponent(region)}` : "";
  return getJson<MarketIndicesResponse>(`/v1/markets/indices${q}`);
}

export function fetchForex(base = "USD") {
  return getJson<ForexResponse>(`/v1/markets/forex?base=${encodeURIComponent(base)}`);
}

export function fetchOrderBookTicker(ticker: string) {
  return getJson<OrderBookTickerResponse>(`/v1/book/${encodeURIComponent(ticker)}`);
}

export function fetchOrderBookExchange(code: string) {
  return getJson<OrderBookExchangeResponse>(
    `/v1/book/exchange/${encodeURIComponent(code)}`,
  );
}

export function fetchOrderBookVenues() {
  return getJson<OrderBookVenuesResponse>("/v1/book/venues");
}

export function fetchNet() {
  return getJson<NetResponse>("/v1/net");
}

export function wsQuotesUrl(tickers: string[]): string {
  const base = API_URL.replace(/^http/, "ws");
  return `${base}/v1/stream/quotes?tickers=${encodeURIComponent(tickers.join(","))}`;
}
