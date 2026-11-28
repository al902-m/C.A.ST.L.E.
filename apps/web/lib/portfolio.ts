import type { PortfolioLot } from "@castle/shared";

const KEY = "castle.portfolio.v1";

export function loadPortfolio(): PortfolioLot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is PortfolioLot => x && typeof x === "object" && typeof (x as PortfolioLot).ticker === "string")
      .map((x) => ({
        ticker: String(x.ticker).toUpperCase(),
        shares: typeof x.shares === "number" ? x.shares : null,
        avg_cost: typeof x.avg_cost === "number" ? x.avg_cost : null,
        notes: typeof x.notes === "string" ? x.notes : "",
        added_at: typeof x.added_at === "string" ? x.added_at : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function savePortfolio(lots: PortfolioLot[]): void {
  localStorage.setItem(KEY, JSON.stringify(lots));
}

export function upsertLot(
  lots: PortfolioLot[],
  lot: Omit<PortfolioLot, "added_at"> & { added_at?: string },
): PortfolioLot[] {
  const ticker = lot.ticker.toUpperCase();
  const next = lots.filter((l) => l.ticker !== ticker);
  next.push({
    ticker,
    shares: lot.shares,
    avg_cost: lot.avg_cost,
    notes: lot.notes ?? "",
    added_at: lot.added_at ?? new Date().toISOString(),
  });
  next.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return next;
}

export function removeLot(lots: PortfolioLot[], ticker: string): PortfolioLot[] {
  return lots.filter((l) => l.ticker !== ticker.toUpperCase());
}
