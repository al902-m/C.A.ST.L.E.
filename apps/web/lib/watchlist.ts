const KEY = "castle.watchlist.v1";
const DEFAULT = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN"];

export function loadWatchlist(): string[] {
  if (typeof window === "undefined") return DEFAULT;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.every((t) => typeof t === "string")) {
      return parsed.map((t) => t.toUpperCase());
    }
  } catch {
    /* ignore */
  }
  return DEFAULT;
}

export function saveWatchlist(tickers: string[]): void {
  localStorage.setItem(KEY, JSON.stringify(tickers.map((t) => t.toUpperCase())));
}
