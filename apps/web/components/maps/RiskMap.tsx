"use client";

import type { RiskCategoryId, RiskEvent, RiskOverlapCell } from "@castle/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;

/** Equirectangular project → viewBox 0..360 × 0..180 (OLED sparse plot). */
function project(lat: number, lon: number): { x: number; y: number } {
  const x = lon + 180;
  const y = 90 - lat;
  return { x, y };
}

type ViewState = { scale: number; tx: number; ty: number };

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
  const [view, setView] = useState<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
    moved: boolean;
  } | null>(null);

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
    return filtered.slice(0, gfx.mapMarkerLimit);
  }, [events, activeCategories, gfx.mapMarkerLimit]);

  const visibleOverlaps = useMemo(() => {
    const filtered = overlaps.filter((o) =>
      o.categories.some((c) => activeCategories.has(c)),
    );
    return filtered.slice(0, gfx.mapOverlapLimit);
  }, [overlaps, activeCategories, gfx.mapOverlapLimit]);

  const hoverEv = hoverId ? events.find((e) => e.id === hoverId) : null;

  const clampView = useCallback((next: ViewState): ViewState => {
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next.scale));
    // Keep some basemap in frame while panning
    const maxTx = 180 * (scale - 1);
    const maxTy = 90 * (scale - 1);
    return {
      scale,
      tx: Math.min(maxTx, Math.max(-maxTx, next.tx)),
      ty: Math.min(maxTy, Math.max(-maxTy, next.ty)),
    };
  }, []);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      // Pointer in viewBox space (meet aspect)
      const vbW = 360;
      const vbH = 180;
      const scaleFit = Math.min(rect.width / vbW, rect.height / vbH);
      const offsetX = (rect.width - vbW * scaleFit) / 2;
      const offsetY = (rect.height - vbH * scaleFit) / 2;
      const px = (clientX - rect.left - offsetX) / scaleFit;
      const py = (clientY - rect.top - offsetY) / scaleFit;

      setView((prev) => {
        const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.scale * factor));
        if (nextScale === prev.scale) return prev;
        // Keep point under cursor stable: world = (screen - t) / s
        const wx = (px - prev.tx) / prev.scale;
        const wy = (py - prev.ty) / prev.scale;
        return clampView({
          scale: nextScale,
          tx: px - wx * nextScale,
          ty: py - wy * nextScale,
        });
      });
    },
    [clampView],
  );

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(e.clientX, e.clientY, factor);
    },
    [zoomAt],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origTx: view.tx,
        origTy: view.ty,
        moved: false,
      };
    },
    [view.tx, view.ty],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const scaleFit = Math.min(rect.width / 360, rect.height / 180) || 1;
      const dx = (e.clientX - d.startX) / scaleFit;
      const dy = (e.clientY - d.startY) / scaleFit;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) d.moved = true;
      setView((prev) =>
        clampView({
          scale: prev.scale,
          tx: d.origTx + dx,
          ty: d.origTy + dy,
        }),
      );
    },
    [clampView],
  );

  const endDrag = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (d && d.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  }, []);

  const zoomStep = useCallback(
    (dir: 1 | -1) => {
      const svg = svgRef.current;
      if (!svg) {
        setView((prev) =>
          clampView({
            scale: prev.scale * (dir > 0 ? 1.25 : 0.8),
            tx: prev.tx,
            ty: prev.ty,
          }),
        );
        return;
      }
      const rect = svg.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, dir > 0 ? 1.25 : 0.8);
    },
    [clampView, zoomAt],
  );

  const resetView = useCallback(() => {
    setView({ scale: 1, tx: 0, ty: 0 });
  }, []);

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
        ref={svgRef}
        viewBox="0 0 360 180"
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full touch-none"
        style={{
          background: "var(--bg-root)",
          cursor: dragRef.current ? "grabbing" : view.scale > 1 ? "grab" : "default",
        }}
        role="img"
        aria-label={`Risk overlap map · ${gfx.mapDensity} · zoom ${view.scale.toFixed(1)}×`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {/* OLED ocean wash — fixed, never swapped for light tiles */}
        <rect x={0} y={0} width={360} height={180} fill="var(--bg-root)" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
          {/* Geographic basemap — Natural Earth 110m land (equirectangular) */}
          <path
            d={WORLD_LAND_PATH}
            fill="rgba(42, 45, 56, 0.72)"
            stroke="rgba(154, 160, 166, 0.28)"
            strokeWidth={0.35 / Math.sqrt(view.scale)}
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
                strokeWidth={0.25 / Math.sqrt(view.scale)}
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
                strokeWidth={0.25 / Math.sqrt(view.scale)}
                opacity={0.55}
              />
            );
          })}
          <line
            x1={0}
            y1={project(0, 0).y}
            x2={360}
            y2={project(0, 0).y}
            stroke="var(--border-subtle)"
            strokeWidth={0.45 / Math.sqrt(view.scale)}
            opacity={0.75}
          />
          <line
            x1={project(0, 0).x}
            y1={0}
            x2={project(0, 0).x}
            y2={180}
            stroke="var(--border-subtle)"
            strokeWidth={0.45 / Math.sqrt(view.scale)}
            opacity={0.75}
          />

          {visibleOverlaps.map((o) => {
            const { x, y } = project(o.lat, o.lon);
            const primary = o.categories.find((c) => activeCategories.has(c)) ?? o.categories[0];
            const color = CAT_COLOR[primary!] ?? "var(--text-muted)";
            const inv = 1 / view.scale;
            return (
              <g key={o.key} transform={`translate(${x},${y}) scale(${inv})`}>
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

          {visible.map((ev) => {
            const { x, y } = project(ev.lat!, ev.lon!);
            const primary =
              ev.category.find((c) => activeCategories.has(c)) ?? ev.category[0]!;
            const color = CAT_COLOR[primary] ?? "var(--accent-amber)";
            const selected = selectedId === ev.id;
            const hovered = hoverId === ev.id;
            const base =
              gfx.mapDensity === "max"
                ? 1.55
                : gfx.mapDensity === "dense"
                  ? 1.45
                  : gfx.mapDensity === "sparse"
                    ? 1.15
                    : 1.35;
            const r = selected || hovered ? base + 0.85 : base;
            const inv = 1 / view.scale;
            return (
              <g
                key={ev.id}
                transform={`translate(${x},${y}) scale(${inv})`}
                style={{ cursor: "pointer" }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragRef.current?.moved) return;
                  onSelect(ev.id);
                }}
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
        </g>
      </svg>

      {/* Zoom / pan controls — OLED chrome only */}
      <div
        className="absolute top-1 right-1 flex flex-col border text-[11px] tracking-wider"
        style={{
          borderColor: "var(--border-subtle)",
          background: "rgba(18,19,24,0.92)",
        }}
      >
        <button
          type="button"
          className="px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onClick={() => zoomStep(1)}
          aria-label="Zoom in"
          title="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          className="px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onClick={() => zoomStep(-1)}
          aria-label="Zoom out"
          title="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
          onClick={resetView}
          aria-label="Reset map view"
          title="Reset"
        >
          1:1
        </button>
      </div>
      <div
        className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] tracking-wider tabular"
        style={{
          color: "var(--text-muted)",
          background: "rgba(18,19,24,0.85)",
        }}
      >
        {view.scale.toFixed(1)}× · wheel / drag
      </div>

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
