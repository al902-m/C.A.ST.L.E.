"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { RiskEvent, WeatherResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { WeatherMap, WX_CITIES } from "@/components/maps/WeatherMap";
import { useShell } from "@/components/shell/ShellContext";
import { fetchRisk, fetchWeather } from "@/lib/api";
import { fmtNum, fmtTs } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ lat?: number; lon?: number }>;

type WxView = "local" | "world";

export function WeatherPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const paramLat = props.params?.lat;
  const paramLon = props.params?.lon;
  const [view, setView] = useState<WxView>("world");
  const [lat, setLat] = useState<number | undefined>(paramLat);
  const [lon, setLon] = useState<number | undefined>(paramLon);
  const [data, setData] = useState<WeatherResponse | null>(null);
  const [wxEvents, setWxEvents] = useState<RiskEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paramLat != null) setLat(paramLat);
    if (paramLon != null) setLon(paramLon);
  }, [paramLat, paramLon]);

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

  useEffect(() => {
    let cancelled = false;
    void fetchRisk(["WEATHER"])
      .then((r) => {
        if (!cancelled) setWxEvents(r.events ?? []);
      })
      .catch(() => {
        if (!cancelled) setWxEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cur = data?.current;
  const hours = (data?.hourly ?? []).filter((_, i) => i % 3 === 0).slice(0, 8);
  const mapLat = data?.lat ?? lat ?? 44.65;
  const mapLon = data?.lon ?? lon ?? -63.58;

  return (
    <PanelChrome
      title={`WX · ${data?.location_label || `${fmtNum(data?.lat, 2)},${fmtNum(data?.lon, 2)}`}`}
      meta={data?.meta}
      error={error}
    >
      {loading && !data ? (
        <Skeleton />
      ) : (
        <div className="font-mono text-[13px] h-full flex flex-col min-h-0">
          <div
            className="flex items-center border-b shrink-0 text-[10px] tracking-[0.14em]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <button
              type="button"
              className="px-2.5 py-1.5 border-r"
              style={{
                borderColor: "var(--border-subtle)",
                color: view === "world" ? "var(--accent-amber)" : "var(--text-muted)",
                boxShadow: view === "world" ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
              }}
              onClick={() => setView("world")}
              title="World map · pick location"
            >
              WORLD
            </button>
            <button
              type="button"
              className="px-2.5 py-1.5 border-r"
              style={{
                borderColor: "var(--border-subtle)",
                color: view === "local" ? "var(--accent-amber)" : "var(--text-muted)",
                boxShadow: view === "local" ? "inset 0 -1px 0 var(--accent-amber)" : undefined,
              }}
              onClick={() => setView("local")}
              title="Station detail · current + hourly"
            >
              STATION
            </button>
            <span className="ml-auto px-2 text-[var(--text-muted)] truncate">
              {view === "world"
                ? "Map · site select · OLED basemap"
                : "Obs · forecast strip · alerts"}
            </span>
          </div>

          {view === "world" ? (
            <>
              <div
                className="border-b min-h-[180px] h-[42%] shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <WeatherMap
                  lat={mapLat}
                  lon={mapLon}
                  weatherEvents={wxEvents}
                  onPick={(la, lo) => {
                    setLat(la);
                    setLon(lo);
                  }}
                />
              </div>
              <div
                className="px-2 py-1.5 border-b flex flex-wrap gap-1 shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span className="text-[10px] tracking-[0.14em] text-[var(--text-muted)] mr-1 self-center">
                  SITES
                </span>
                {WX_CITIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="px-1.5 py-0.5 text-[11px] tracking-wider hover:text-[var(--accent-amber)]"
                    style={{
                      color:
                        Math.abs(mapLat - c.lat) < 0.5 && Math.abs(mapLon - c.lon) < 0.5
                          ? "var(--accent-amber)"
                          : "var(--text-muted)",
                    }}
                    onClick={() => {
                      setLat(c.lat);
                      setLon(c.lon);
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          <div
            className="px-3 py-2.5 border-b grid grid-cols-2 gap-2 shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div>
              <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em]">
                TEMP · surface obs
              </div>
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

          <div
            className="px-2 py-2 border-b overflow-x-auto shrink-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em] px-1 mb-1">
              HOURLY · precip / temp
            </div>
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

          <div className="flex-1 overflow-auto min-h-0">
            <div className="text-[10px] text-[var(--text-muted)] tracking-[0.14em] px-3 py-1">
              ALERTS · NWS / ECCC / Open-Meteo
            </div>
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
