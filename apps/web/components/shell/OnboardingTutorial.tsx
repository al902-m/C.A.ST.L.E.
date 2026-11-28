"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "castle.onboarding.dismissed";

const STEPS: { title: string; body: string }[] = [
  {
    title: "Workstation orientation",
    body: "C.A.S.T.L.E. is a personal institutional-style research desk. Panels dock like a terminal workspace. Data may be open-source, delayed, or stubbed — treat freshness badges as authoritative. This is not investment advice and not a brokerage.",
  },
  {
    title: "Command entry",
    body: "Press Ctrl+K (⌘K) to open the command palette. Enter mnemonics such as AAPL DES, NEWS, GEO, RISK, WL, or MACRO. The active ticker appears in the top strip; many panels inherit it automatically.",
  },
  {
    title: "Maps & overlays",
    body: "GEO and RISK plot events on an equirectangular world basemap. Category toggles (NAT / GEO / MRT / WX) filter markers. Select a marker to highlight the corresponding row in the event list below.",
  },
  {
    title: "Status & preferences",
    body: "The bottom strip reports stream health, AUDIO, and GFX profiles. Desktop builds keep keys and prefs under your local AppData folder. You can reopen this briefing anytime via HELP in the bottom strip.",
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
          <span className="text-[var(--accent-amber)]">BRIEFING · {step + 1}/{STEPS.length}</span>
          <button
            type="button"
            className="text-[var(--text-muted)] hover:text-[var(--accent-amber)] tracking-wider"
            onClick={() => close(true)}
            aria-label="Dismiss briefing"
          >
            DISMISS
          </button>
        </div>
        <div className="px-4 py-4 space-y-3">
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
