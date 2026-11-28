"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { WeatherResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchWeather } from "@/lib/api";
import { fmtNum, fmtTs } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ lat?: number; lon?: number }>;

export function WeatherPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const lat = props.params?.lat;
  const lon = props.params?.lon;
  const [data, setData] = useState<WeatherResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchWeather(lat, lon);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "WX failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lat, lon, setLastCacheHit, setLastProvider]);

  const cur = data?.current;
  const hours = (data?.hourly ?? []).filter((_, i) => i % 3 === 0).slice(0, 8);

  return (
    <PanelChrome
      title={`WX · ${data?.location_label || `${fmtNum(data?.lat, 2)},${fmtNum(data?.lon, 2)}`}`}
      meta={data?.meta}
      error={error}
    >
      {loading ? (
        <Skeleton />
      ) : (
        <div className="font-mono text-[13px] h-full flex flex-col">
          <div
            className="px-3 py-3 border-b grid grid-cols-2 gap-2"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div>
              <div className="text-[11px] text-[var(--text-muted)] tracking-wider">TEMP</div>
              <div className="text-2xl tabular text-[var(--text-primary)]">
                {fmtNum(cur?.temperature_c, 1)}
                <span className="text-sm text-[var(--text-muted)]"> °C</span>
              </div>
              <div className="text-[var(--accent-amber)] mt-1">{cur?.weather_label ?? "—"}</div>
            </div>
            <div className="text-right space-y-1">
              <div>
                <span className="text-[var(--text-muted)]">WIND </span>
                <span className="tabular">{fmtNum(cur?.wind_speed_kmh, 0)} km/h</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">RH </span>
                <span className="tabular">{fmtNum(cur?.humidity_pct, 0)}%</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">{fmtTs(cur?.observed_at)}</div>
            </div>
          </div>

          <div className="px-2 py-2 border-b overflow-x-auto" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[11px] text-[var(--text-muted)] tracking-wider px-1 mb-1">HOURLY</div>
            <div className="flex gap-3 min-w-max">
              {hours.map((h) => (
                <div key={h.time} className="text-center w-14">
                  <div className="text-[11px] text-[var(--text-muted)] tabular">
                    {h.time.slice(11, 16)}
                  </div>
                  <div className="tabular">{fmtNum(h.temperature_c, 0)}°</div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular">
                    {fmtNum(h.precipitation_mm, 1)}mm
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            <div className="text-[11px] text-[var(--text-muted)] tracking-wider px-3 py-1">ALERTS</div>
            <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {(data?.alerts ?? []).map((a, i) => (
                <li
                  key={`${a.event}-${i}`}
                  className="px-3 py-2 border-t"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-[var(--accent-amber)]">{a.event}</div>
                  {a.headline && (
                    <div className="text-[var(--text-muted)] text-[11px] mt-0.5">{a.headline}</div>
                  )}
                </li>
              ))}
              {!data?.alerts?.length && (
                <li className="px-3 py-3 text-[var(--text-muted)]">No active alerts</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </PanelChrome>
  );
}
