"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "castle.onboarding.dismissed";

const STEPS: { title: string; purpose: string; body: string }[] = [
  {
    title: "Workstation",
    purpose: "Desk shell · research layout",
    body: "C.A.S.T.L.E. is a personal institutional-style research desk. Panels dock like a terminal workspace. Data may be open-source, delayed, or stubbed — treat freshness badges as authoritative. Not investment advice; not a brokerage.",
  },
  {
    title: "Top header strip",
    purpose: "Module launch · active symbol context",
    body: "Brand + active ticker set context for inheriting panels. Header codes: DES · GP · FA · NEWS (ticker-scoped; NEWS MARKET for general) · WL · MACRO · HAZ · WX · AIS · AIR · CRYPTO · EQS · COMP · PORT · GEO · RISK · SOC · AWARE · THREAT · EXCH · IDX · FX · OB (BOOK) · NET (OUTAGE / RADAR). Right side: BRIEFING · stream / cache / provider / clock.",
  },
  {
    title: "Command entry",
    purpose: "Keyboard router · ticker ↔ issuer",
    body: "Ctrl+K (⌘K) or / opens CMD. Enter mnemonics (AAPL DES, GEO, RISK) or type a company name / ticker for autocomplete. Selecting a symbol sets the active ticker; pair with a mnemonic to open a panel.",
  },
  {
    title: "Maps & overlays",
    purpose: "Spatial risk · OLED basemap",
    body: "GEO, RISK, WX, AIS, and AIR use the same dark equirectangular OLED basemap (wheel / +/− / drag). Category toggles filter RISK. WX WORLD picks a site. AIS/AIR plot vessels and aircraft — click a track for a detail strip.",
  },
  {
    title: "Status & reopen",
    purpose: "Health strip · briefing access",
    body: "Bottom strip: stream health, AUDIO, GFX. Desktop keys/prefs stay under local AppData. Reopen this briefing via BRIEFING in the top strip or bottom strip — not only HELP.",
  },
];

export function readOnboardingDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeOnboardingDismissed(dismissed: boolean): void {
  try {
    if (dismissed) localStorage.setItem(STORAGE_KEY, "1");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore quota / private mode */
  }
}

type Props = {
  forceOpen?: boolean;
  onClose?: () => void;
};

export function OnboardingTutorial({ forceOpen = false, onClose }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (forceOpen) {
      setStep(0);
      setOpen(true);
      return;
    }
    if (!readOnboardingDismissed()) {
      setOpen(true);
    }
  }, [forceOpen]);

  const close = useCallback(
    (persist: boolean) => {
      if (persist) writeOnboardingDismissed(true);
      setOpen(false);
      onClose?.();
    },
    [onClose],
  );

  if (!open) return null;

  const last = step >= STEPS.length - 1;
  const current = STEPS[step]!;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 castle-cmd-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="castle-onboard-title"
    >
      <div
        className="w-full max-w-lg border font-mono shadow-none"
        style={{
          background: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex items-center justify-between gap-3 px-3 py-2 border-b text-[12px] tracking-wider"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span className="text-[var(--accent-amber)]">
            BRIEFING · {step + 1}/{STEPS.length}
          </span>
          <button
            type="button"
            className="text-[var(--text-muted)] hover:text-[var(--accent-amber)] tracking-wider"
            onClick={() => close(true)}
            aria-label="Dismiss briefing"
          >
            DISMISS
          </button>
        </div>
        <div className="px-4 py-4 space-y-2">
          <div className="text-[10px] tracking-[0.14em] text-[var(--text-muted)]">
            {current.purpose}
          </div>
          <h2
            id="castle-onboard-title"
            className="text-[14px] tracking-wider text-[var(--text-primary)]"
          >
            {current.title}
          </h2>
          <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">{current.body}</p>
        </div>
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 border-t text-[12px]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--accent-amber)] disabled:opacity-30"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            BACK
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--accent-amber)]"
              onClick={() => close(true)}
            >
              SKIP
            </button>
            {last ? (
              <button
                type="button"
                className="px-3 py-1 border text-[var(--accent-amber)] hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: "var(--border-subtle)" }}
                onClick={() => close(true)}
              >
                BEGIN
              </button>
            ) : (
              <button
                type="button"
                className="px-3 py-1 border text-[var(--accent-amber)] hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: "var(--border-subtle)" }}
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              >
                NEXT
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
