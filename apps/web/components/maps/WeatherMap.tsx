"use client";

import type { RiskEvent } from "@castle/shared";
import { useCallback, useRef, useState } from "react";
import { WORLD_LAND_PATH } from "./worldLandPath";

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;

type ViewState = { scale: number; tx: number; ty: number };

export type WxCity = {
  id: string;
  label: string;
  lat: number;
  lon: number;
};

export const WX_CITIES: WxCity[] = [
  { id: "halifax", label: "HAL", lat: 44.65, lon: -63.58 },
  { id: "nyc", label: "NYC", lat: 40.71, lon: -74.01 },
  { id: "lon", label: "LON", lat: 51.51, lon: -0.13 },
  { id: "fra", label: "FRA", lat: 50.11, lon: 8.68 },
  { id: "dxb", label: "DXB", lat: 25.2, lon: 55.27 },
  { id: "sin", label: "SIN", lat: 1.35, lon: 103.82 },
  { id: "hkg", label: "HKG", lat: 22.32, lon: 114.17 },
  { id: "tyo", label: "TYO", lat: 35.68, lon: 139.69 },
  { id: "syd", label: "SYD", lat: -33.87, lon: 151.21 },
  { id: "sao", label: "SAO", lat: -23.55, lon: -46.63 },
  { id: "chi", label: "CHI", lat: 41.88, lon: -87.63 },
  { id: "lax", label: "LAX", lat: 34.05, lon: -118.24 },
];

function project(lat: number, lon: number): { x: number; y: number } {
  return { x: lon + 180, y: 90 - lat };
}

type Props = {
  lat: number;
  lon: number;
  weatherEvents?: RiskEvent[];
  onPick: (lat: number, lon: number, label?: string) => void;
};

export function WeatherMap({ lat, lon, weatherEvents = [], onPick }: Props) {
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

  const clientToLatLon = useCallback(
    (clientX: number, clientY: number): { lat: number; lon: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const scaleFit = Math.min(rect.width / 360, rect.height / 180);
      if (!scaleFit) return null;
      const offsetX = (rect.width - 360 * scaleFit) / 2;
      const offsetY = (rect.height - 180 * scaleFit) / 2;
      const px = (clientX - rect.left - offsetX) / scaleFit;
      const py = (clientY - rect.top - offsetY) / scaleFit;
      const wx = (px - view.tx) / view.scale;
      const wy = (py - view.ty) / view.scale;
      const lon = Math.min(180, Math.max(-180, wx - 180));
      const lat = Math.min(90, Math.max(-90, 90 - wy));
      return { lat, lon };
    },
    [view],
  );

  const sel = project(lat, lon);

  return (
    <div className="relative w-full h-full min-h-[160px] font-mono">
      <svg
        ref={svgRef}
        viewBox="0 0 360 180"
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full touch-none"
        style={{
          background: "var(--bg-root)",
          cursor: dragRef.current ? "grabbing" : "crosshair",
        }}
        role="img"
        aria-label="Weather world map"
        onWheel={(e) => {
          e.preventDefault();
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
          if (Math.abs(dx) + Math.abs(dy) > 0.8) d.moved = true;
          setView((prev) =>
            clampView({ scale: prev.scale, tx: d.origTx + dx, ty: d.origTy + dy }),
          );
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          const moved = d.moved;
          dragRef.current = null;
          if (moved) return;
          const ll = clientToLatLon(e.clientX, e.clientY);
          if (ll) onPick(ll.lat, ll.lon);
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

          {weatherEvents
            .filter((ev) => ev.lat != null && ev.lon != null)
            .slice(0, 40)
            .map((ev) => {
              const { x, y } = project(ev.lat!, ev.lon!);
              const inv = 1 / view.scale;
              return (
                <g
                  key={ev.id}
                  transform={`translate(${x},${y}) scale(${inv})`}
                  style={{ cursor: "pointer" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPick(ev.lat!, ev.lon!, ev.title);
                  }}
                >
                  <circle r={1.6} fill="var(--risk-weather)" opacity={0.9} />
                </g>
              );
            })}

          {WX_CITIES.map((c) => {
            const { x, y } = project(c.lat, c.lon);
            const inv = 1 / view.scale;
            return (
              <g
                key={c.id}
                transform={`translate(${x},${y}) scale(${inv})`}
                style={{ cursor: "pointer" }}
                onClick={(e) => {
                  e.stopPropagation();
                  onPick(c.lat, c.lon, c.label);
                }}
              >
                <circle
                  r={1.35}
                  fill="transparent"
                  stroke="var(--text-muted)"
                  strokeWidth={0.35}
                  opacity={0.75}
                />
                <text
                  y={-2.2}
                  textAnchor="middle"
                  fontSize={2.8}
                  fill="var(--text-muted)"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {c.label}
                </text>
              </g>
            );
          })}

          <g transform={`translate(${sel.x},${sel.y}) scale(${1 / view.scale})`}>
            <circle
              r={3.2}
              fill="transparent"
              stroke="var(--accent-amber)"
              strokeWidth={0.55}
            />
            <circle r={1.2} fill="var(--accent-amber)" />
          </g>
        </g>
      </svg>

      <div
        className="absolute top-1 right-1 flex flex-col border text-[11px]"
        style={{
          borderColor: "var(--border-subtle)",
          background: "rgba(18,19,24,0.92)",
        }}
      >
        <button
          type="button"
          className="px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onClick={() => {
            const svg = svgRef.current;
            if (!svg) return;
            const r = svg.getBoundingClientRect();
            zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.25);
          }}
        >
          +
        </button>
        <button
          type="button"
          className="px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)] border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          onClick={() => {
            const svg = svgRef.current;
            if (!svg) return;
            const r = svg.getBoundingClientRect();
            zoomAt(r.left + r.width / 2, r.top + r.height / 2, 0.8);
          }}
        >
          −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
          onClick={() => setView({ scale: 1, tx: 0, ty: 0 })}
        >
          1:1
        </button>
      </div>
    </div>
  );
}
