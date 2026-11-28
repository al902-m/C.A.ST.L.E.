"use client";

import type { IDockviewPanelProps } from "dockview-react";
import type { CryptoResponse } from "@castle/shared";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { fetchCrypto } from "@/lib/api";
import { fmtNum } from "@/lib/format";
import { PanelChrome, Skeleton } from "./PanelChrome";

type Props = IDockviewPanelProps<{ ids?: string }>;

export function CryptoPanel(props: Props) {
  const { setLastCacheHit, setLastProvider } = useShell();
  const ids = props.params?.ids;
  const [data, setData] = useState<CryptoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const d = await fetchCrypto(ids);
        if (cancelled) return;
        setData(d);
        setLastCacheHit(Boolean(d.meta.cached));
        setLastProvider(d.meta.provider);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "CRYPTO failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ids, setLastCacheHit, setLastProvider]);

  return (
    <PanelChrome title="CRYPTO · SPOT" meta={data?.meta} error={error}>
      {loading ? (
        <Skeleton rows={8} />
      ) : (
        <table className="w-full text-[13px] font-mono tabular">
          <thead>
            <tr
              className="text-[11px] text-[var(--text-muted)] tracking-wider border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <th className="text-left px-2 py-1 font-normal">SYM</th>
              <th className="text-left px-2 py-1 font-normal">NAME</th>
              <th className="text-right px-2 py-1 font-normal">USD</th>
              <th className="text-right px-2 py-1 font-normal">24H%</th>
              <th className="text-right px-2 py-1 font-normal">MCAP</th>
            </tr>
          </thead>
          <tbody>
            {(data?.quotes ?? []).map((q) => {
              const chg = q.change_24h_pct;
              const tone =
                chg == null
                  ? "var(--text-muted)"
                  : chg >= 0
                    ? "var(--semantic-up)"
                    : "var(--semantic-down)";
              return (
                <tr
                  key={q.id}
                  className="border-t hover:bg-[var(--bg-elevated)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <td className="px-2 py-1.5 text-[var(--accent-amber)]">{q.symbol}</td>
                  <td className="px-2 py-1.5">{q.name}</td>
                  <td className="px-2 py-1.5 text-right">{fmtNum(q.price_usd, 2)}</td>
                  <td className="px-2 py-1.5 text-right" style={{ color: tone }}>
                    {chg == null ? "—" : `${chg >= 0 ? "+" : ""}${fmtNum(chg, 2)}%`}
                  </td>
                  <td className="px-2 py-1.5 text-right text-[var(--text-muted)]">
                    {q.market_cap_usd == null
                      ? "—"
                      : q.market_cap_usd >= 1e9
                        ? `${fmtNum(q.market_cap_usd / 1e9, 1)}B`
                        : `${fmtNum(q.market_cap_usd / 1e6, 0)}M`}
                  </td>
                </tr>
              );
            })}
            {!data?.quotes?.length && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-[var(--text-muted)]">
                  No crypto quotes
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </PanelChrome>
  );
}
