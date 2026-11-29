/** C.A.S.T.L.E. mnemonic codes (shared contract). */
export const MNEMONICS = [
  "CMD",
  "WL",
  "GP",
  "DES",
  "FA",
  "MACRO",
  "NEWS",
  "HAZ",
  "WX",
  "AIS",
  "AIR",
  "CRYPTO",
  "EQS",
  "COMP",
  "PORT",
  "GEO",
  "CONFLICT",
  "RISK",
  "OVERLAP",
  "SOC",
  "AWARE",
  "THREAT",
  "ASM",
  "EXCH",
  "IDX",
  "FX",
  "OB",
  "NET",
  "OUTAGE",
  "RADAR",
] as const;

export type Mnemonic = (typeof MNEMONICS)[number];

/** Phase 8 risk overlay categories (menus/maps are category-scoped). */
export const RISK_CATEGORIES = [
  "NATURAL",
  "GEOPOLITICAL",
  "MARITIME",
  "WEATHER",
] as const;

export type RiskCategory = (typeof RISK_CATEGORIES)[number];

export const RISK_CATEGORY_LABELS: Record<RiskCategory, string> = {
  NATURAL: "Natural disaster",
  GEOPOLITICAL: "Geopolitical / conflict",
  MARITIME: "Shipping / chokepoints",
  WEATHER: "Extreme weather",
};

/** Primary mnemonic that opens each risk category pane. */
export const RISK_CATEGORY_MNEMONIC: Record<RiskCategory, Mnemonic> = {
  NATURAL: "HAZ",
  GEOPOLITICAL: "GEO",
  MARITIME: "AIS",
  WEATHER: "WX",
};

export const MNEMONIC_ALIASES: Record<string, Mnemonic> = {
  G: "GP",
  D: "DES",
  N: "NEWS",
  CN: "NEWS",
  ECO: "MACRO",
  H: "CMD",
  HELP: "CMD",
  WEATHER: "WX",
  HAZARD: "HAZ",
  HAZARDS: "HAZ",
  NATURAL: "HAZ",
  SHIP: "AIS",
  VESSEL: "AIS",
  MARITIME: "AIS",
  ADSB: "AIR",
  FLIGHT: "AIR",
  XBT: "CRYPTO",
  COIN: "CRYPTO",
  SCREEN: "EQS",
  SCREENER: "EQS",
  PEERS: "COMP",
  COMPARE: "COMP",
  PORTFOLIO: "PORT",
  PF: "PORT",
  GEOPOLITICAL: "GEO",
  GEOINT: "GEO",
  WAR: "CONFLICT",
  OVERLAY: "RISK",
  OVERLAPS: "OVERLAP",
  // Phase 11 — social / awareness / threat (X + ASM are aliases)
  X: "SOC",
  SOCIAL: "SOC",
  HEAT: "AWARE",
  AWARENESS: "AWARE",
  ASSESS: "THREAT",
  ASSESSMENT: "THREAT",
  EXCHANGE: "EXCH",
  EXCHANGES: "EXCH",
  INDEX: "IDX",
  INDICES: "IDX",
  INDEXES: "IDX",
  WEI: "IDX",
  FOREX: "FX",
  CURRENCY: "FX",
  CCY: "FX",
  BOOK: "OB",
  ORDERBOOK: "OB",
  TAPE: "OB",
  TRADES: "OB",
  OUTAGES: "NET",
  CONNECTIVITY: "NET",
  CF: "NET",
};

export const MNEMONIC_LABELS: Record<Mnemonic, string> = {
  CMD: "Command / help",
  WL: "Watchlist",
  GP: "Graph / price",
  DES: "Description",
  FA: "Fundamentals",
  MACRO: "Macro",
  NEWS: "News",
  HAZ: "Hazards / disasters (NATURAL)",
  WX: "Weather (WEATHER)",
  AIS: "Maritime AIS (MARITIME)",
  AIR: "ADS-B / cargo",
  CRYPTO: "Crypto spot",
  EQS: "Equity screener",
  COMP: "Peer comparison",
  PORT: "Portfolio notepad",
  GEO: "Geopolitical / conflict",
  CONFLICT: "Conflict (GEO alias)",
  RISK: "Risk overlap map",
  OVERLAP: "Overlap map (RISK alias)",
  SOC: "Public headline proxies (research desk)",
  AWARE: "Open-vector awareness heat (0–100)",
  THREAT: "Context pressure / disruption assessment",
  ASM: "Assessment alias → THREAT",
  EXCH: "Exchanges · linked country indices",
  IDX: "Country / region equity indices",
  FX: "Forex majors + ECB reference",
  OB: "Order book / trade tape · venue activity",
  NET: "Connectivity / internet outages (Cloudflare Radar)",
  OUTAGE: "Outages alias → NET",
  RADAR: "Radar alias → NET",
};

/** Phase 1–4 equity/core modules (unchanged behaviour). */
export const CORE_MNEMONICS = ["CMD", "WL", "GP", "DES", "FA", "MACRO", "NEWS"] as const;

/** Phase 5+ expansion modules (plan §11). */
export const EXPANSION_MNEMONICS = ["HAZ", "WX", "AIS", "AIR", "CRYPTO"] as const;

/** Phase 6 desk tools (plan §11 leftovers that fit free APIs). */
export const DESK_MNEMONICS = ["EQS", "COMP", "PORT"] as const;

/** Phase 8 risk overlays (disasters & conflict). */
export const RISK_MNEMONICS = ["GEO", "CONFLICT", "RISK", "OVERLAP"] as const;

/** Phase 11 social awareness + threat (free/open sources only). */
export const SOCIAL_MNEMONICS = ["SOC", "AWARE", "THREAT", "ASM"] as const;

/** Market coverage boards (free delayed Stooq / Frankfurter + OB tape). */
export const MARKET_MNEMONICS = ["EXCH", "IDX", "FX", "OB"] as const;

/** Connectivity / internet infrastructure stress (Cloudflare Radar). */
export const NET_MNEMONICS = ["NET", "OUTAGE", "RADAR"] as const;

export function resolveMnemonic(token: string): Mnemonic | null {
  const upper = token.trim().toUpperCase();
  if ((MNEMONICS as readonly string[]).includes(upper)) {
    return upper as Mnemonic;
  }
  return MNEMONIC_ALIASES[upper] ?? null;
}

export type ParsedCommand = {
  ticker: string | null;
  mnemonic: Mnemonic | null;
  args: string[];
  raw: string;
};

const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,11}$/;

/** Parse `TICKER FN` / global mnemonic grammar (plan §6 + §11). */
export function parseCommand(input: string): ParsedCommand {
  const raw = input.trim();
  if (!raw) {
    return { ticker: null, mnemonic: "CMD", args: [], raw };
  }
  const tokens = raw.toUpperCase().split(/\s+/).filter(Boolean);
  const first = tokens[0] ?? "";
  const firstMnemonic = resolveMnemonic(first);

  // Leading mnemonic: WL / MACRO CPIAUCSL / GP / DES / HELP / HAZ …
  if (firstMnemonic) {
    return { ticker: null, mnemonic: firstMnemonic, args: tokens.slice(1), raw };
  }

  // TICKER FN [args…]
  if (tokens.length >= 2) {
    const secondMnemonic = resolveMnemonic(tokens[1]!);
    if (secondMnemonic && TICKER_RE.test(first)) {
      return { ticker: first, mnemonic: secondMnemonic, args: tokens.slice(2), raw };
    }
  }

  // Bare ticker → palette suggests DES/GP/FA/NEWS
  if (TICKER_RE.test(first)) {
    return { ticker: first, mnemonic: null, args: tokens.slice(1), raw };
  }

  return { ticker: null, mnemonic: null, args: tokens, raw };
}
