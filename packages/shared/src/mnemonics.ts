/** C.A.S.T.L.E. mnemonic codes (shared contract). */
export const MNEMONICS = ["CMD", "WL", "GP", "DES", "FA", "MACRO", "NEWS"] as const;

export type Mnemonic = (typeof MNEMONICS)[number];

export const MNEMONIC_ALIASES: Record<string, Mnemonic> = {
  G: "GP",
  D: "DES",
  N: "NEWS",
  CN: "NEWS",
  ECO: "MACRO",
  H: "CMD",
  HELP: "CMD",
};

export const MNEMONIC_LABELS: Record<Mnemonic, string> = {
  CMD: "Command / help",
  WL: "Watchlist",
  GP: "Graph / price",
  DES: "Description",
  FA: "Fundamentals",
  MACRO: "Macro",
  NEWS: "News",
};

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

/** Parse `TICKER FN` / global mnemonic grammar (plan §6). */
export function parseCommand(input: string): ParsedCommand {
  const raw = input.trim();
  if (!raw) {
    return { ticker: null, mnemonic: "CMD", args: [], raw };
  }
  const tokens = raw.toUpperCase().split(/\s+/).filter(Boolean);
  const first = tokens[0] ?? "";
  const firstMnemonic = resolveMnemonic(first);

  // Leading mnemonic: WL / MACRO CPIAUCSL / GP / DES / HELP …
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
