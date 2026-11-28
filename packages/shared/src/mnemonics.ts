/** C.A.S.T.L.E. mnemonic codes (Phase 1–2 shared contract). */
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

export function resolveMnemonic(token: string): Mnemonic | null {
  const upper = token.trim().toUpperCase();
  if ((MNEMONICS as readonly string[]).includes(upper)) {
    return upper as Mnemonic;
  }
  return MNEMONIC_ALIASES[upper] ?? null;
}
