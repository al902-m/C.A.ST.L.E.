"use client";

import type { RiskCategoryId, RiskEvent, RiskOverlapCell } from "@castle/shared";
import { useEffect, useMemo, useState } from "react";
import {
  getHardwareState,
  graphicsFromState,
  prefersGpuCompositing,
  type GraphicsBudgets,
} from "@/lib/desktopHardware";
import { WORLD_LAND_PATH } from "./worldLandPath";

const CAT_COLOR: Record<RiskCategoryId, string> = {
  NATURAL: "var(--risk-natural)",
  GEOPOLITICAL: "var(--risk-geopolitical)",
  MARITIME: "var(--risk-maritime)",
  WEATHER: "var(--risk-weather)",
};

const CAT_SHORT: Record<RiskCategoryId, string> = {
  NATURAL: "NAT",
  GEOPOLITICAL: "GEO",
  MARITIME: "MRT",
  WEATHER: "WX",
};

/** Equirectangular project → viewBox 0..360 × 0..180 (OLED sparse plot). */
function project(lat: number, lon: number): { x: number; y: number } {
  const x = lon + 180;
  const y = 90 - lat;
  return { x, y };
}

type Props = {
  events: RiskEvent[];
  overlaps: RiskOverlapCell[];
  activeCategories: Set<RiskCategoryId>;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function RiskMap({
  events,
  overlaps,
  activeCategories,
  selectedId,
  onSelect,
}: Props) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [gpuCompositing, setGpuCompositing] = useState(false);
  const [gfx, setGfx] = useState<GraphicsBudgets>(() => graphicsFromState(null));

  useEffect(() => {
    let cancelled = false;
    void getHardwareState().then((s) => {
      if (cancelled) return;
      setGpuCompositing(prefersGpuCompositing(s));
      setGfx(graphicsFromState(s));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const filtered = events.filter(
      (e) =>
        e.lat != null &&
        e.lon != null &&
        e.category.some((c) => activeCategories.has(c)),
    );
    // Graphics profile marker budget — Max denser, Efficiency sparse
    return filtered.slice(0, gfx.mapMarkerLimit);
  }, [events, activeCategories, gfx.mapMarkerLimit]);

  const visibleOverlaps = useMemo(() => {
    const filtered = overlaps.filter((o) =>
      o.categories.some((c) => activeCategories.has(c)),
    );
    return filtered.slice(0, gfx.mapOverlapLimit);
  }, [overlaps, activeCategories, gfx.mapOverlapLimit]);

  const hoverEv = hoverId ? events.find((e) => e.id === hoverId) : null;

  return (
    <div
      className="relative w-full h-full min-h-[180px] font-mono"
      style={
        gpuCompositing
          ? { transform: "translateZ(0)", willChange: "transform", isolation: "isolate" }
          : undefined
      }
      data-castle-gpu={gpuCompositing ? "1" : "0"}
      data-castle-map-density={gfx.mapDensity}
    >
      <svg
        viewBox="0 0 360 180"
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full"
        style={{ background: "var(--bg-root)" }}
        role="img"
        aria-label={`Risk overlap map · ${gfx.mapDensity}`}
      >
        {/* OLED ocean wash */}
        <rect x={0} y={0} width={360} height={180} fill="var(--bg-root)" />
        {/* Geographic basemap — Natural Earth 110m land (equirectangular) */}
        <path
          d={WORLD_LAND_PATH}
          fill="rgba(42, 45, 56, 0.72)"
          stroke="rgba(154, 160, 166, 0.28)"
          strokeWidth={0.35}
          strokeLinejoin="round"
          pointerEvents="none"
        />
        {/* Sparse lat/lon grid — thin hairlines over coasts */}
        {[-60, -30, 0, 30, 60].map((lat) => {
          const { y } = project(lat, 0);
          return (
            <line
              key={`la${lat}`}
              x1={0}
              y1={y}
              x2={360}
              y2={y}
              stroke="var(--border-subtle)"
              strokeWidth={0.25}
              opacity={0.55}
            />
          );
        })}
        {[-120, -60, 0, 60, 120].map((lon) => {
          const { x } = project(0, lon);
          return (
            <line
              key={`lo${lon}`}
              x1={x}
              y1={0}
              x2={x}
              y2={180}
              stroke="var(--border-subtle)"
              strokeWidth={0.25}
              opacity={0.55}
            />
          );
        })}
        {/* Equator / prime — slightly stronger */}
        <line
          x1={0}
          y1={project(0, 0).y}
          x2={360}
          y2={project(0, 0).y}
          stroke="var(--border-subtle)"
          strokeWidth={0.45}
          opacity={0.75}
        />
        <line
          x1={project(0, 0).x}
          y1={0}
          x2={project(0, 0).x}
          y2={180}
          stroke="var(--border-subtle)"
          strokeWidth={0.45}
          opacity={0.75}
        />

        {/* Overlap stacked badges (behind markers) */}
        {visibleOverlaps.map((o) => {
          const { x, y } = project(o.lat, o.lon);
          const primary = o.categories.find((c) => activeCategories.has(c)) ?? o.categories[0];
          const color = CAT_COLOR[primary!] ?? "var(--text-muted)";
          return (
            <g key={o.key} transform={`translate(${x},${y})`}>
              <circle
                r={3.2}
                fill="transparent"
                stroke={color}
                strokeWidth={0.55}
                opacity={0.85}
              />
              <text
                y={1.1}
                textAnchor="middle"
                fontSize={3.2}
                fill="var(--text-primary)"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {o.count}
              </text>
            </g>
          );
        })}

        {/* Sparse event markers */}
        {visible.map((ev) => {
          const { x, y } = project(ev.lat!, ev.lon!);
          const primary =
            ev.category.find((c) => activeCategories.has(c)) ?? ev.category[0]!;
          const color = CAT_COLOR[primary] ?? "var(--accent-amber)";
          const selected = selectedId === ev.id;
          const hovered = hoverId === ev.id;
          const base =
            gfx.mapDensity === "max" ? 1.55 : gfx.mapDensity === "dense" ? 1.45 : gfx.mapDensity === "sparse" ? 1.15 : 1.35;
          const r = selected || hovered ? base + 0.85 : base;
          return (
            <g
              key={ev.id}
              transform={`translate(${x},${y})`}
              style={{ cursor: "pointer" }}
              onClick={() => onSelect(ev.id)}
              onMouseEnter={() => setHoverId(ev.id)}
              onMouseLeave={() => setHoverId(null)}
            >
              <circle
                r={r}
                fill={color}
                stroke={selected ? "var(--text-primary)" : color}
                strokeWidth={selected ? 0.55 : 0.2}
                opacity={0.92}
              />
              {/* Multi-category tick: tiny ring segments as second color hint */}
              {ev.category.length > 1 && (
                <circle
                  r={r + 1.1}
                  fill="none"
                  stroke={CAT_COLOR[ev.category[1]!] ?? "var(--text-muted)"}
                  strokeWidth={0.35}
                  opacity={0.7}
                />
              )}
            </g>
          );
        })}
      </svg>

      {/* Mono hover strip — no floating consumer cards */}
      {hoverEv && (
        <div
          className="absolute left-1 bottom-1 right-1 px-2 py-1 text-[11px] tracking-wider truncate border"
          style={{
            borderColor: "var(--border-subtle)",
            background: "rgba(18,19,24,0.92)",
            color: "var(--text-muted)",
          }}
        >
          <span style={{ color: "var(--accent-amber)" }}>
            {hoverEv.category.map((c) => CAT_SHORT[c]).join("+")}
          </span>{" "}
          {hoverEv.title}
        </div>
      )}
    </div>
  );
}

export function categoryColor(cat: RiskCategoryId): string {
  return CAT_COLOR[cat];
}

export function categoryShort(cat: RiskCategoryId): string {
  return CAT_SHORT[cat];
}
