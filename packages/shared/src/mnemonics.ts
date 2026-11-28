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
] as const;

export type Mnemonic = (typeof MNEMONICS)[number];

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
  SHIP: "AIS",
  VESSEL: "AIS",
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
};

export const MNEMONIC_LABELS: Record<Mnemonic, string> = {
  CMD: "Command / help",
  WL: "Watchlist",
  GP: "Graph / price",
  DES: "Description",
  FA: "Fundamentals",
  MACRO: "Macro",
  NEWS: "News",
  HAZ: "Hazards / disasters",
  WX: "Weather",
  AIS: "Maritime AIS",
  AIR: "ADS-B / cargo",
  CRYPTO: "Crypto spot",
  EQS: "Equity screener",
  COMP: "Peer comparison",
  PORT: "Portfolio notepad",
};

/** Phase 1–4 equity/core modules (unchanged behaviour). */
export const CORE_MNEMONICS = ["CMD", "WL", "GP", "DES", "FA", "MACRO", "NEWS"] as const;

/** Phase 5+ expansion modules (plan §11). */
export const EXPANSION_MNEMONICS = ["HAZ", "WX", "AIS", "AIR", "CRYPTO"] as const;

/** Phase 6 desk tools (plan §11 leftovers that fit free APIs). */
export const DESK_MNEMONICS = ["EQS", "COMP", "PORT"] as const;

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
