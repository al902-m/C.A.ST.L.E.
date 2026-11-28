"use client";

import type { DataMode, ProviderMeta } from "@castle/shared";
import { useEffect, useRef, type ReactNode } from "react";
import { playDesktopCue } from "@/lib/desktopAudio";

export function Skeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-3 animate-pulse" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-3 rounded-sm"
          style={{
            background: "var(--bg-elevated)",
            width: `${70 + ((i * 13) % 25)}%`,
          }}
        />
      ))}
    </div>
  );
}

export function ModeBadge({ meta }: { meta?: ProviderMeta | null }) {
  if (!meta) return null;
  const mode = meta.mode as DataMode;
  const tone =
    mode === "LIVE"
      ? "var(--semantic-up)"
      : mode === "STUB" || mode === "UNAVAILABLE"
        ? "var(--semantic-down)"
        : "var(--accent-amber)";
  return (
    <span className="font-mono text-[11px] tracking-wider tabular" style={{ color: tone }}>
      {meta.provider.toUpperCase()}·{mode}
      {meta.cached ? "·CACHE" : ""}
    </span>
  );
}

export function PanelChrome({
  title,
  meta,
  children,
  error,
}: {
  title: string;
  meta?: ProviderMeta | null;
  children: ReactNode;
  error?: string | null;
}) {
  const lastError = useRef<string | null>(null);
  useEffect(() => {
    if (error && error !== lastError.current) {
      playDesktopCue("error");
    }
    lastError.current = error ?? null;
  }, [error]);

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: "var(--bg-panel)" }}>
      <div
        className="flex items-center justify-between px-2 py-1 border-b text-[12px] font-mono shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span className="text-[var(--accent-amber)] tracking-wider">{title}</span>
        <ModeBadge meta={meta} />
      </div>
      {error ? (
        <div className="p-3 text-[13px] font-mono text-[var(--semantic-down)]">{error}</div>
      ) : (
        <div className="flex-1 overflow-auto">{children}</div>
      )}
    </div>
  );
}
