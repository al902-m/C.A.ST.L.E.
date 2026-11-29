"use client";

import { useCallback, useRef, useState } from "react";
import { WORLD_LAND_PATH } from "./worldLandPath";

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;

export type OledMapMarker = {
  id: string;
  lat: number;
  lon: number;
  color?: string;
  label?: string;
  /** Marker radius in viewBox units at 1× zoom. */
  r?: number;
};

type ViewState = { scale: number; tx: number; ty: number };

function project(lat: number, lon: number): { x: number; y: number } {
  return { x: lon + 180, y: 90 - lat };
}

type Props = {
  markers: OledMapMarker[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** aria / chrome */
  label?: string;
  hint?: string;
  markerLimit?: number;
};

export function OledWorldMap({
  markers,
  selectedId = null,
  onSelect,
  label = "World map",
  hint = "wheel / drag",
  markerLimit = 200,
}: Props) {
  const [view, setView] = useState<ViewState>({ scale: 1, tx: 0, ty: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
    moved: boolean;
  } | null>(null);

  const clampView = useCallback((next: ViewState): ViewState => {
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next.scale));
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
      const scaleFit = Math.min(rect.width / 360, rect.height / 180);
      const offsetX = (rect.width - 360 * scaleFit) / 2;
      const offsetY = (rect.height - 180 * scaleFit) / 2;
      const px = (clientX - rect.left - offsetX) / scaleFit;
      const py = (clientY - rect.top - offsetY) / scaleFit;
      setView((prev) => {
        const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.scale * factor));
        if (nextScale === prev.scale) return prev;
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

  const visible = markers.slice(0, markerLimit);
  const hover = hoverId ? markers.find((m) => m.id === hoverId) : null;

  return (
    <div className="relative w-full h-full min-h-[160px] font-mono">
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
        aria-label={`${label} · zoom ${view.scale.toFixed(1)}×`}
        onWheel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12);
        }}
        onPointerDown={(e) => {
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
        }}
        onPointerMove={(e) => {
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
            clampView({ scale: prev.scale, tx: d.origTx + dx, ty: d.origTy + dy }),
          );
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <rect x={0} y={0} width={360} height={180} fill="var(--bg-root)" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
          <path
            d={WORLD_LAND_PATH}
            fill="rgba(42, 45, 56, 0.72)"
            stroke="rgba(154, 160, 166, 0.28)"
            strokeWidth={0.35 / Math.sqrt(view.scale)}
            strokeLinejoin="round"
            pointerEvents="none"
          />
          {[-60, -30, 0, 30, 60].map((la) => (
            <line
              key={`la${la}`}
              x1={0}
              y1={project(la, 0).y}
              x2={360}
              y2={project(la, 0).y}
              stroke="var(--border-subtle)"
              strokeWidth={0.25 / Math.sqrt(view.scale)}
              opacity={0.5}
            />
          ))}
          {[-120, -60, 0, 60, 120].map((lo) => (
            <line
              key={`lo${lo}`}
              x1={project(0, lo).x}
              y1={0}
              x2={project(0, lo).x}
              y2={180}
              stroke="var(--border-subtle)"
              strokeWidth={0.25 / Math.sqrt(view.scale)}
              opacity={0.5}
            />
          ))}
          <line
            x1={0}
            y1={project(0, 0).y}
            x2={360}
            y2={project(0, 0).y}
            stroke="var(--border-subtle)"
            strokeWidth={0.4 / Math.sqrt(view.scale)}
            opacity={0.7}
          />
          <line
            x1={project(0, 0).x}
            y1={0}
            x2={project(0, 0).x}
            y2={180}
            stroke="var(--border-subtle)"
            strokeWidth={0.4 / Math.sqrt(view.scale)}
            opacity={0.7}
          />

          {visible.map((m) => {
            const { x, y } = project(m.lat, m.lon);
            const inv = 1 / view.scale;
            const selected = selectedId === m.id;
            const hovered = hoverId === m.id;
            const base = m.r ?? 1.35;
            const r = selected || hovered ? base + 0.7 : base;
            const color = m.color ?? "var(--accent-amber)";
            return (
              <g
                key={m.id}
                transform={`translate(${x},${y}) scale(${inv})`}
                style={{ cursor: onSelect ? "pointer" : "default" }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragRef.current?.moved) return;
                  onSelect?.(m.id);
                }}
                onMouseEnter={() => setHoverId(m.id)}
                onMouseLeave={() => setHoverId(null)}
              >
                <circle
                  r={r}
                  fill={color}
                  stroke={selected ? "var(--text-primary)" : color}
                  strokeWidth={selected ? 0.5 : 0.15}
                  opacity={0.92}
                />
              </g>
            );
          })}
        </g>
      </svg>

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
        >
          +
        </button>
        <button
          type="button"
          className="px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onClick={() => zoomStep(-1)}
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
          onClick={() => setView({ scale: 1, tx: 0, ty: 0 })}
          aria-label="Reset map view"
        >
          1:1
        </button>
      </div>
      <div
        className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] tracking-wider tabular"
        style={{ color: "var(--text-muted)", background: "rgba(18,19,24,0.85)" }}
      >
        {view.scale.toFixed(1)}× · {hint}
      </div>

      {hover?.label ? (
        <div
          className="absolute left-1 bottom-1 right-1 px-2 py-1 text-[11px] tracking-wider truncate border"
          style={{
            borderColor: "var(--border-subtle)",
            background: "rgba(18,19,24,0.92)",
            color: "var(--text-muted)",
          }}
        >
          <span style={{ color: "var(--accent-amber)" }}>{hover.label}</span>
        </div>
      ) : null}
    </div>
  );
}
