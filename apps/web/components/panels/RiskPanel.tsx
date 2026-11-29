"use client";

import type { IDockviewPanelProps } from "dockview-react";
import {
  RISK_CATEGORIES,
  RISK_CATEGORY_LABELS,
  RISK_CATEGORY_MNEMONIC,
  type RiskCategory,
  type RiskCategoryId,
  type RiskResponse,
} from "@castle/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RiskMap, categoryColor, categoryShort } from "@/components/maps/RiskMap";
import { useShell } from "@/components/shell/ShellContext";
import { fetchRisk } from "@/lib/api";
import { isAlertSeverity, playDesktopCue } from "@/lib/desktopAudio";
import { fmtTs } from "@/lib/format";
import { ModeBadge, PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{
  categories?: string;
  mode?: "overlap" | "geo";
}>;

const ALL = new Set<RiskCategoryId>([...RISK_CATEGORIES]);

function parseCats(raw?: string): Set<RiskCategoryId> {
  if (!raw) return new Set(ALL);
  const parts = raw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s): s is RiskCategoryId =>
      (RISK_CATEGORIES as readonly string[]).includes(s),
    );
  return parts.length ? new Set(parts) : new Set(ALL);
}

export function RiskPanel(props: Props) {
  const { setLastCacheHit, setLastProvider, focusPanel } = useShell();
  const mode = props.params?.mode === "geo" ? "geo" : "overlap";
  const initial = useMemo(
    () =>
      mode === "geo"
        ? new Set<RiskCategoryId>(["GEOPOLITICAL"])
        : parseCats(props.params?.categories),
    [mode, props.params?.categories],
  );
  const [active, setActive] = useState<Set<RiskCategoryId>>(initial);
  const [data, setData] = useState<RiskResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const alertedRef = useRef(false);

  useEffect(() => {
    setActive(initial);
  }, [initial]);

  // Fetch once per mode; category toggles filter client-side (snappy overlap UX)
  useEffect(() => {
    let cancelled = false;
    alertedRef.current = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const cats = mode === "geo" ? ["GEOPOLITICAL"] : undefined;
        const d = await fetchRisk(cats);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
        // Sparse alert: high-severity event or true multi-category overlap
        const hot =
          d.events.some((ev) => isAlertSeverity(ev.severity)) ||
          (mode === "overlap" && d.overlaps.some((c) => c.count >= 2 && c.categories.length >= 2));
        if (hot && !alertedRef.current) {
          alertedRef.current = true;
          playDesktopCue("alert");
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "RISK failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, setLastCacheHit, setLastProvider]);

  const toggle = useCallback((cat: RiskCategoryId) => {
    if (mode === "geo") return;
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) {
        if (next.size > 1) next.delete(cat);
      } else {
        next.add(cat);
      }
      return next;
    });
  }, [mode]);

  const selected = data?.events.find((e) => e.id === selectedId) ?? null;
  const title =
    mode === "geo"
      ? "GEO · CONFLICT"
      : `RISK · OVERLAP`;

  return (
    <PanelChrome title={title} meta={data?.meta} error={error}>
      {loading && !data ? (
        <Skeleton rows={12} />
      ) : (
        <div className="h-full flex flex-col font-mono text-[13px] min-h-0">
          <div
            className="px-2 py-1 border-b text-[10px] tracking-[0.14em] text-[var(--text-muted)] shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {mode === "geo"
              ? "GEO · structured + narrative feeds · OLED basemap · open-source / delayed"
              : "RISK · overlap plot · category filter · OLED basemap · open-source / delayed"}
          </div>
          {/* Category toggles — dense terminal strip, not pills */}
          <div
            className="flex items-center gap-0 border-b shrink-0 text-[11px] tracking-wider"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {(RISK_CATEGORIES as readonly RiskCategory[]).map((cat) => {
              const on = active.has(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggle(cat)}
                  className="px-2 py-1 border-r hover:bg-[var(--bg-elevated)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: on ? categoryColor(cat) : "var(--text-muted)",
                    boxShadow: on ? `inset 0 -1px 0 ${categoryColor(cat)}` : undefined,
                    opacity: mode === "geo" && cat !== "GEOPOLITICAL" ? 0.35 : 1,
                  }}
                  title={RISK_CATEGORY_LABELS[cat]}
                >
                  {categoryShort(cat)}
                </button>
              );
            })}
            <span className="ml-auto px-2 text-[var(--text-muted)] tabular">
              {(data?.events ?? []).filter((e) =>
                e.category.some((c) => active.has(c)),
              ).length}
              evt
              {(data?.overlaps?.length ?? 0) > 0
                ? ` · ${data!.overlaps.length}ovl`
                : ""}
            </span>
          </div>

          {/* Map + list split */}
          <div className="flex-1 min-h-0 grid grid-rows-[minmax(160px,42%)_1fr]">
            <div
              className="border-b min-h-0"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <RiskMap
                events={data?.events ?? []}
                overlaps={data?.overlaps ?? []}
                activeCategories={active}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            </div>

            <div className="min-h-0 overflow-auto">
              <table className="w-full tabular">
                <thead>
                  <tr className="text-[11px] text-[var(--text-muted)] tracking-wider sticky top-0 bg-[var(--bg-panel)]">
                    <th className="text-left px-2 py-1 font-normal">SRC</th>
                    <th className="text-left px-2 py-1 font-normal">CAT</th>
                    <th className="text-left px-2 py-1 font-normal">EVENT</th>
                    <th className="text-right px-2 py-1 font-normal">SEV</th>
                    <th className="text-right px-2 py-1 font-normal">WHEN</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.events ?? [])
                    .filter((e) => e.category.some((c) => active.has(c)))
                    .slice(0, 80)
                    .map((ev) => {
                      const primary = ev.category.find((c) => active.has(c)) ?? ev.category[0]!;
                      return (
                        <tr
                          key={ev.id}
                          className="border-t cursor-pointer hover:bg-[var(--bg-elevated)]"
                          style={{
                            borderColor: "var(--border-subtle)",
                            boxShadow:
                              selectedId === ev.id
                                ? "inset 2px 0 0 var(--accent-amber)"
                                : undefined,
                          }}
                          onClick={() => setSelectedId(ev.id)}
                        >
                          <td
                            className="px-2 py-1 whitespace-nowrap uppercase text-[var(--accent-amber)] max-w-[72px] truncate"
                            title={ev.source}
                          >
                            {ev.source}
                          </td>
                          <td
                            className="px-2 py-1 whitespace-nowrap"
                            style={{ color: categoryColor(primary) }}
                          >
                            {ev.category.map((c) => categoryShort(c)).join("+")}
                          </td>
                          <td className="px-2 py-1 max-w-[220px] truncate" title={ev.title}>
                            {ev.title}
                          </td>
                          <td className="px-2 py-1 text-right text-[var(--text-muted)]">
                            {ev.severity ?? "—"}
                          </td>
                          <td className="px-2 py-1 text-right text-[var(--text-muted)]">
                            {fmtTs(ev.started_at)}
                          </td>
                        </tr>
                      );
                    })}
                  {!data?.events?.length && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-[var(--text-muted)]">
                        No risk events
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detail + impact strip + provenance */}
          <div
            className="border-t shrink-0 px-2 py-1.5 space-y-1 text-[11px]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {selected ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[var(--text-primary)] truncate tracking-wide">
                      {selected.title}
                    </div>
                    <div className="text-[var(--text-muted)] mt-0.5">
                      {selected.provenance}
                      {selected.routes_hint?.length
                        ? ` · routes ${selected.routes_hint.join(",")}`
                        : ""}
                    </div>
                  </div>
                  <ModeBadge meta={data?.meta} />
                </div>
                <div className="flex flex-wrap gap-1 items-center text-[var(--text-muted)]">
                  <span>OPEN</span>
                  {selected.category.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="px-1 hover:text-[var(--accent-amber)]"
                      style={{ color: categoryColor(c) }}
                      onClick={() => {
                        const m = RISK_CATEGORY_MNEMONIC[c as RiskCategory];
                        focusPanel(m);
                      }}
                    >
                      [{c}→{RISK_CATEGORY_MNEMONIC[c as RiskCategory]}]
                    </button>
                  ))}
                  {selected.assets_hint?.length > 0 && (
                    <span className="ml-1">
                      IMPACT {selected.assets_hint.join(" ")}
                      <span className="text-[var(--text-muted)]"> · heuristic≠advice</span>
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span>
                  Select marker · open-source / delayed · no classified intel
                </span>
                {(data?.impact_strip ?? []).length > 0 && (
                  <span className="truncate max-w-[55%]">
                    {(data?.impact_strip ?? [])
                      .map((s) => `${s.label}:${s.tickers.slice(0, 3).join(",")}`)
                      .join(" · ")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </PanelChrome>
  );
}

/** GEO / CONFLICT — same chrome, geopolitical category scoped. */
export function GeoPanel(props: IDockviewPanelProps) {
  return (
    <RiskPanel
      {...props}
      params={{ ...props.params, mode: "geo", categories: "GEOPOLITICAL" }}
    />
  );
}
