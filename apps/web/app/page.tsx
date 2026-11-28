"use client";

import { useEffect, useState } from "react";

type Health = {
  status?: string;
  service?: string;
  product?: string;
  phase?: string;
  ts?: string;
  error?: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function HomePage() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/health`);
        const data = (await res.json()) as Health;
        if (!cancelled) setHealth(data);
      } catch (err) {
        if (!cancelled) {
          setHealth({
            status: "error",
            error: err instanceof Error ? err.message : "unreachable",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="min-h-screen flex flex-col">
      <header
        className="flex items-center justify-between px-4 py-2 border-b text-sm font-mono"
        style={{ borderColor: "var(--border-subtle)", background: "var(--bg-panel)" }}
      >
        <div className="flex items-center gap-3">
          <span className="tracking-[0.2em] text-[var(--accent-amber)] font-semibold">
            C.A.S.T.L.E.
          </span>
          <span className="text-[var(--text-muted)]">PHASE 1–2</span>
        </div>
        <div className="flex items-center gap-3 text-[var(--text-muted)] tabular">
          <span>API {API_URL.replace(/^https?:\/\//, "")}</span>
          <span
            className={
              health?.status === "ok" ? "text-[var(--semantic-up)]" : "text-[var(--semantic-down)]"
            }
          >
            {health?.status === "ok" ? "WS○ HEALTH●" : "HEALTH○"}
          </span>
        </div>
      </header>

      <section className="flex-1 flex items-center justify-center p-8">
        <div
          className="w-full max-w-xl p-6 font-mono text-sm"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <p className="text-[var(--accent-amber)] mb-2 tracking-widest">WORKBENCH STUB</p>
          <p className="text-[var(--text-muted)] mb-4">
            Dockview / CMD palette arrive in Phase 3 after backend confirmation. This page only
            probes <code className="text-[var(--text-primary)]">/health</code>.
          </p>
          <pre
            className="p-3 overflow-auto text-xs tabular"
            style={{ background: "var(--bg-elevated)", color: "var(--text-primary)" }}
          >
            {JSON.stringify(health ?? { status: "loading" }, null, 2)}
          </pre>
        </div>
      </section>

      <footer
        className="px-4 py-2 text-xs font-mono text-[var(--text-muted)] border-t flex justify-between"
        style={{ borderColor: "var(--border-subtle)", background: "var(--bg-panel)" }}
      >
        <span>Personal use · free-tier / delayed data · never Bloomberg-branded</span>
        <span className="text-[var(--accent-amber)]">/</span>
      </footer>
    </main>
  );
}
