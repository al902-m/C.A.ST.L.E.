import type {
  BarsResponse,
  FundamentalsResponse,
  MacroSeriesResponse,
  NewsResponse,
  ProviderStatusResponse,
  QuoteResponse,
  YieldCurveResponse,
} from "@castle/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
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

export function fetchNews(ticker?: string | null) {
  const q = ticker ? `?ticker=${encodeURIComponent(ticker)}` : "";
  return getJson<NewsResponse>(`/v1/news${q}`);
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

export function wsQuotesUrl(tickers: string[]): string {
  const base = API_URL.replace(/^http/, "ws");
  return `${base}/v1/stream/quotes?tickers=${encodeURIComponent(tickers.join(","))}`;
}
