export function fmtNum(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toFixed(digits);
}

export function fmtCompact(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(digits)}T`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(digits)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(digits)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(digits)}K`;
  return n.toFixed(digits);
}

export function fmtPct(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

export function fmtVol(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}

export function chgColor(n: number | null | undefined): string {
  if (n == null || n === 0) return "var(--semantic-flat)";
  return n > 0 ? "var(--semantic-up)" : "var(--semantic-down)";
}

export function fmtTs(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    return d.toISOString().replace("T", " ").slice(0, 16) + "Z";
  } catch {
    return iso.slice(0, 16);
  }
}

export function sentimentLabel(score: number | null | undefined): {
  text: string;
  color: string;
} {
  if (score == null) return { text: "—", color: "var(--text-muted)" };
  if (score >= 0.6) return { text: "BULL", color: "var(--semantic-up)" };
  if (score <= 0.4) return { text: "BEAR", color: "var(--semantic-down)" };
  return { text: "NEUT", color: "var(--text-muted)" };
}
