"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { ShellProvider } from "./ShellContext";
import { CommandPalette } from "./CommandPalette";
import { OnboardingTutorial } from "./OnboardingTutorial";
import { BottomStrip, TopStrip } from "./StatusBar";

const DockWorkspace = dynamic(
  () => import("@/components/dock/DockWorkspace").then((m) => m.DockWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center font-mono text-[13px] text-[var(--text-muted)]">
        Loading dock…
      </div>
    ),
  },
);

function ShellInner() {
  const [briefingForced, setBriefingForced] = useState(false);
  const openBriefing = useCallback(() => setBriefingForced(true), []);
  const onBriefingClose = useCallback(() => setBriefingForced(false), []);

  return (
    <div className="h-full min-h-0 max-h-full flex flex-col overflow-hidden w-full">
      <TopStrip onOpenBriefing={openBriefing} />
      <DockWorkspace />
      <BottomStrip onOpenBriefing={openBriefing} />
      <CommandPalette />
      <OnboardingTutorial forceOpen={briefingForced} onClose={onBriefingClose} />
    </div>
  );
}

export function TerminalShell() {
  return (
    <ShellProvider>
      <ShellInner />
    </ShellProvider>
  );
}
