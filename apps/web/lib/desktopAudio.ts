/**
 * Phase 10 — thin bridge to Electron preload audio IPC.
 * No-ops in browser / when desktop bridge is absent.
 */

export type CastleCue = "welcome" | "affirm" | "tick" | "alert" | "error" | "updateReady";

export type AudioPrefs = {
  masterMute: boolean;
  welcomeEnabled: boolean;
  alertsEnabled: boolean;
  volume: number;
  tickEnabled: boolean;
};

type DesktopBridge = {
  isDesktop?: boolean;
  audio?: {
    play?: (cue: CastleCue) => Promise<{ played?: boolean; reason?: string } | null>;
    getPrefs?: () => Promise<AudioPrefs | null>;
    setPrefs?: (patch: Partial<AudioPrefs>) => Promise<AudioPrefs | null>;
  };
};

function bridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { castleDesktop?: DesktopBridge }).castleDesktop ?? null;
}

export function isCastleDesktop(): boolean {
  return Boolean(bridge()?.isDesktop);
}

export function playDesktopCue(cue: CastleCue): void {
  const audio = bridge()?.audio;
  if (!audio?.play) return;
  void audio.play(cue).catch(() => {});
}

export async function getAudioPrefs(): Promise<AudioPrefs | null> {
  try {
    return (await bridge()?.audio?.getPrefs?.()) ?? null;
  } catch {
    return null;
  }
}

export async function setAudioPrefs(patch: Partial<AudioPrefs>): Promise<AudioPrefs | null> {
  try {
    return (await bridge()?.audio?.setPrefs?.(patch)) ?? null;
  } catch {
    return null;
  }
}

/** RISK / HAZ severity strings that warrant the alert cue. */
export function isAlertSeverity(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const s = raw.trim().toUpperCase();
  if (!s) return false;
  if (/^(RED|ORANGE|CRITICAL|EXTREME|SEVERE|ALERT|HIGH|ELEVATED)$/.test(s)) return true;
  if (s.includes("CRITICAL") || s.includes("EXTREME") || s.includes("SEVERE")) return true;
  if (s.startsWith("RED") || s.startsWith("ORANGE")) return true;
  // USGS style M6.5+
  const m = /^M\s*([0-9]+(?:\.[0-9]+)?)$/i.exec(s);
  if (m && Number(m[1]) >= 6) return true;
  return false;
}
