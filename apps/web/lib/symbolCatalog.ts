/** Curated ticker ↔ company catalog for CMD autocomplete (TradingView-style).
 * Instant client-side matches; API can extend via /v1/symbols/search.
 */

export type SymbolHit = {
  ticker: string;
  name: string;
  exchange?: string;
};

/** Popular US / liquid names — keep lean for palette latency. */
export const SYMBOL_CATALOG: SymbolHit[] = [
  { ticker: "AAPL", name: "Apple Inc.", exchange: "NASDAQ" },
  { ticker: "MSFT", name: "Microsoft Corporation", exchange: "NASDAQ" },
  { ticker: "GOOGL", name: "Alphabet Inc. Class A", exchange: "NASDAQ" },
  { ticker: "GOOG", name: "Alphabet Inc. Class C", exchange: "NASDAQ" },
  { ticker: "AMZN", name: "Amazon.com Inc.", exchange: "NASDAQ" },
  { ticker: "META", name: "Meta Platforms Inc.", exchange: "NASDAQ" },
  { ticker: "NVDA", name: "NVIDIA Corporation", exchange: "NASDAQ" },
  { ticker: "TSLA", name: "Tesla Inc.", exchange: "NASDAQ" },
  { ticker: "BRK.B", name: "Berkshire Hathaway Class B", exchange: "NYSE" },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", exchange: "NYSE" },
  { ticker: "V", name: "Visa Inc.", exchange: "NYSE" },
  { ticker: "MA", name: "Mastercard Incorporated", exchange: "NYSE" },
  { ticker: "JNJ", name: "Johnson & Johnson", exchange: "NYSE" },
  { ticker: "WMT", name: "Walmart Inc.", exchange: "NYSE" },
  { ticker: "PG", name: "Procter & Gamble Co.", exchange: "NYSE" },
  { ticker: "UNH", name: "UnitedHealth Group Inc.", exchange: "NYSE" },
  { ticker: "HD", name: "The Home Depot Inc.", exchange: "NYSE" },
  { ticker: "XOM", name: "Exxon Mobil Corporation", exchange: "NYSE" },
  { ticker: "CVX", name: "Chevron Corporation", exchange: "NYSE" },
  { ticker: "LLY", name: "Eli Lilly and Company", exchange: "NYSE" },
  { ticker: "AVGO", name: "Broadcom Inc.", exchange: "NASDAQ" },
  { ticker: "COST", name: "Costco Wholesale Corporation", exchange: "NASDAQ" },
  { ticker: "NFLX", name: "Netflix Inc.", exchange: "NASDAQ" },
  { ticker: "AMD", name: "Advanced Micro Devices Inc.", exchange: "NASDAQ" },
  { ticker: "INTC", name: "Intel Corporation", exchange: "NASDAQ" },
  { ticker: "CRM", name: "Salesforce Inc.", exchange: "NYSE" },
  { ticker: "ORCL", name: "Oracle Corporation", exchange: "NYSE" },
  { ticker: "ADBE", name: "Adobe Inc.", exchange: "NASDAQ" },
  { ticker: "CSCO", name: "Cisco Systems Inc.", exchange: "NASDAQ" },
  { ticker: "PEP", name: "PepsiCo Inc.", exchange: "NASDAQ" },
  { ticker: "KO", name: "The Coca-Cola Company", exchange: "NYSE" },
  { ticker: "DIS", name: "The Walt Disney Company", exchange: "NYSE" },
  { ticker: "BAC", name: "Bank of America Corporation", exchange: "NYSE" },
  { ticker: "GS", name: "Goldman Sachs Group Inc.", exchange: "NYSE" },
  { ticker: "MS", name: "Morgan Stanley", exchange: "NYSE" },
  { ticker: "BA", name: "The Boeing Company", exchange: "NYSE" },
  { ticker: "CAT", name: "Caterpillar Inc.", exchange: "NYSE" },
  { ticker: "GE", name: "GE Aerospace", exchange: "NYSE" },
  { ticker: "IBM", name: "International Business Machines", exchange: "NYSE" },
  { ticker: "QCOM", name: "QUALCOMM Incorporated", exchange: "NASDAQ" },
  { ticker: "TXN", name: "Texas Instruments Incorporated", exchange: "NASDAQ" },
  { ticker: "AMAT", name: "Applied Materials Inc.", exchange: "NASDAQ" },
  { ticker: "MU", name: "Micron Technology Inc.", exchange: "NASDAQ" },
  { ticker: "UBER", name: "Uber Technologies Inc.", exchange: "NYSE" },
  { ticker: "ABNB", name: "Airbnb Inc.", exchange: "NASDAQ" },
  { ticker: "SHOP", name: "Shopify Inc.", exchange: "NYSE" },
  { ticker: "SQ", name: "Block Inc.", exchange: "NYSE" },
  { ticker: "PYPL", name: "PayPal Holdings Inc.", exchange: "NASDAQ" },
  { ticker: "COIN", name: "Coinbase Global Inc.", exchange: "NASDAQ" },
  { ticker: "PLTR", name: "Palantir Technologies Inc.", exchange: "NYSE" },
  { ticker: "SNOW", name: "Snowflake Inc.", exchange: "NYSE" },
  { ticker: "SPOT", name: "Spotify Technology S.A.", exchange: "NYSE" },
  { ticker: "ZM", name: "Zoom Video Communications", exchange: "NASDAQ" },
  { ticker: "NKE", name: "NIKE Inc.", exchange: "NYSE" },
  { ticker: "SBUX", name: "Starbucks Corporation", exchange: "NASDAQ" },
  { ticker: "MCD", name: "McDonald's Corporation", exchange: "NYSE" },
  { ticker: "T", name: "AT&T Inc.", exchange: "NYSE" },
  { ticker: "VZ", name: "Verizon Communications Inc.", exchange: "NYSE" },
  { ticker: "TMUS", name: "T-Mobile US Inc.", exchange: "NASDAQ" },
  { ticker: "SPY", name: "SPDR S&P 500 ETF Trust", exchange: "NYSE" },
  { ticker: "QQQ", name: "Invesco QQQ Trust", exchange: "NASDAQ" },
  { ticker: "IWM", name: "iShares Russell 2000 ETF", exchange: "NYSE" },
  { ticker: "DIA", name: "SPDR Dow Jones Industrial Average ETF", exchange: "NYSE" },
  { ticker: "GLD", name: "SPDR Gold Shares", exchange: "NYSE" },
  { ticker: "SLV", name: "iShares Silver Trust", exchange: "NYSE" },
  { ticker: "USO", name: "United States Oil Fund", exchange: "NYSE" },
  { ticker: "TLT", name: "iShares 20+ Year Treasury Bond ETF", exchange: "NASDAQ" },
  { ticker: "HYG", name: "iShares iBoxx High Yield Corporate Bond ETF", exchange: "NYSE" },
  { ticker: "EEM", name: "iShares MSCI Emerging Markets ETF", exchange: "NYSE" },
  { ticker: "VTI", name: "Vanguard Total Stock Market ETF", exchange: "NYSE" },
  { ticker: "ARKK", name: "ARK Innovation ETF", exchange: "NYSE" },
  { ticker: "GME", name: "GameStop Corp.", exchange: "NYSE" },
  { ticker: "AMC", name: "AMC Entertainment Holdings", exchange: "NYSE" },
  { ticker: "F", name: "Ford Motor Company", exchange: "NYSE" },
  { ticker: "GM", name: "General Motors Company", exchange: "NYSE" },
  { ticker: "RIVN", name: "Rivian Automotive Inc.", exchange: "NASDAQ" },
  { ticker: "LCID", name: "Lucid Group Inc.", exchange: "NASDAQ" },
  { ticker: "BABA", name: "Alibaba Group Holding", exchange: "NYSE" },
  { ticker: "JD", name: "JD.com Inc.", exchange: "NASDAQ" },
  { ticker: "PDD", name: "PDD Holdings Inc.", exchange: "NASDAQ" },
  { ticker: "NVO", name: "Novo Nordisk A/S", exchange: "NYSE" },
  { ticker: "ASML", name: "ASML Holding N.V.", exchange: "NASDAQ" },
  { ticker: "SAP", name: "SAP SE", exchange: "NYSE" },
  { ticker: "TM", name: "Toyota Motor Corporation", exchange: "NYSE" },
  { ticker: "SONY", name: "Sony Group Corporation", exchange: "NYSE" },
  { ticker: "BP", name: "BP p.l.c.", exchange: "NYSE" },
  { ticker: "SHEL", name: "Shell plc", exchange: "NYSE" },
  { ticker: "TSM", name: "Taiwan Semiconductor Manufacturing", exchange: "NYSE" },
  { ticker: "SMCI", name: "Super Micro Computer Inc.", exchange: "NASDAQ" },
  { ticker: "ARM", name: "Arm Holdings plc", exchange: "NASDAQ" },
  { ticker: "DELL", name: "Dell Technologies Inc.", exchange: "NYSE" },
  { ticker: "HPQ", name: "HP Inc.", exchange: "NYSE" },
  { ticker: "MRVL", name: "Marvell Technology Inc.", exchange: "NASDAQ" },
  { ticker: "PANW", name: "Palo Alto Networks Inc.", exchange: "NASDAQ" },
  { ticker: "CRWD", name: "CrowdStrike Holdings Inc.", exchange: "NASDAQ" },
  { ticker: "NET", name: "Cloudflare Inc.", exchange: "NYSE" },
  { ticker: "DDOG", name: "Datadog Inc.", exchange: "NASDAQ" },
  { ticker: "MDB", name: "MongoDB Inc.", exchange: "NASDAQ" },
];

function scoreHit(hit: SymbolHit, q: string): number {
  const t = hit.ticker.toUpperCase();
  const n = hit.name.toUpperCase();
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800 - t.length;
  if (n.startsWith(q)) return 600;
  const words = n.split(/[\s,.&/-]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(q))) return 500;
  if (t.includes(q)) return 300;
  if (n.includes(q)) return 200 + (n.indexOf(q) === 0 ? 50 : 0);
  return 0;
}

/** Bidirectional ticker ↔ company name match (TradingView-style). */
export function searchSymbolCatalog(query: string, limit = 12): SymbolHit[] {
  const q = query.trim().toUpperCase();
  if (!q || q.length < 1) return [];
  // Skip pure mnemonic-ish tokens that aren't tickers in catalog sense when short
  const ranked = SYMBOL_CATALOG.map((h) => ({ h, s: scoreHit(h, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.h.ticker.localeCompare(b.h.ticker));
  return ranked.slice(0, limit).map((x) => x.h);
}

export function mergeSymbolHits(
  local: SymbolHit[],
  remote: SymbolHit[],
  limit = 12,
): SymbolHit[] {
  const seen = new Set<string>();
  const out: SymbolHit[] = [];
  for (const h of [...local, ...remote]) {
    const key = h.ticker.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ticker: key,
      name: h.name,
      exchange: h.exchange,
    });
    if (out.length >= limit) break;
  }
  return out;
}
