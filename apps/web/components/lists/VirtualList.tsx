"use client";

import { useMemo, useRef, useState, useEffect, type ReactNode, type UIEvent } from "react";

/**
 * Lightweight fixed-row virtualizer — keeps dense SOC/NEWS/AIS lists smooth without
 * mounting hundreds of DOM nodes (Al: sluggish UX = defect).
 * Scroll position updates are rAF-coalesced to avoid main-thread jank.
 */
export function VirtualList<T>({
  items,
  rowHeight = 56,
  overscan = 6,
  className,
  renderRow,
  empty,
}: {
  items: T[];
  rowHeight?: number;
  overscan?: number;
  className?: string;
  renderRow: (item: T, index: number) => ReactNode;
  empty?: ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(320);
  const rafRef = useRef<number | null>(null);
  const pendingScroll = useRef(0);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => setViewportH(el.clientHeight || 320);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    pendingScroll.current = e.currentTarget.scrollTop;
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setScrollTop(pendingScroll.current);
    });
  };

  const { start, end, offsetY, totalH } = useMemo(() => {
    const total = items.length * rowHeight;
    const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visible = Math.ceil(viewportH / rowHeight) + overscan * 2;
    const endIdx = Math.min(items.length, startIdx + visible);
    return {
      start: startIdx,
      end: endIdx,
      offsetY: startIdx * rowHeight,
      totalH: total,
    };
  }, [items.length, rowHeight, scrollTop, viewportH, overscan]);

  if (!items.length) {
    return <>{empty}</>;
  }

  const slice = items.slice(start, end);

  return (
    <div
      ref={scrollerRef}
      className={className}
      onScroll={onScroll}
      style={{ overflow: "auto", height: "100%", position: "relative" }}
    >
      <div style={{ height: totalH, position: "relative" }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {slice.map((item, i) => (
            <div key={start + i} style={{ height: rowHeight, overflow: "hidden" }}>
              {renderRow(item, start + i)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
