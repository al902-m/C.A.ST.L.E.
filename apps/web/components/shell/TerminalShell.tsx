"use client";

import dynamic from "next/dynamic";
import { ShellProvider } from "./ShellContext";
import { CommandPalette } from "./CommandPalette";
import { BottomStrip, TopStrip } from "./StatusBar";

const DockWorkspace = dynamic(
  () => import("@/components/dock/DockWorkspace").then((m) => m.DockWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center font-mono text-xs text-[var(--text-muted)]">
        Loading dock…
      </div>
    ),
  },
);

function ShellInner() {
  return (
    <div className="h-full min-h-0 max-h-full flex flex-col overflow-hidden w-full">
      <TopStrip />
      <DockWorkspace />
      <BottomStrip />
      <CommandPalette />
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
