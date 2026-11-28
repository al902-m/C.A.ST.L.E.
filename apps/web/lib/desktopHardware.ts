/**
 * Phase 12 — thin bridge to Electron hardware / graphics-profile IPC.
 * No-ops in browser / when desktop bridge is absent.
 */

export type PerfMode = "auto" | "efficiency" | "balanced" | "performance" | "max";
export type GraphicsProfileId = "efficiency" | "balanced" | "performance" | "max";

export type GraphicsBudgets = {
  id: GraphicsProfileId;
  label: string;
  mapDensity: "sparse" | "standard" | "dense" | "max";
  mapMarkerLimit: number;
  mapOverlapLimit: number;
  airRowLimit: number;
  airRefreshMs: number;
  statusPollMs: number;
  pollMultiplier: number;
  gpuCompositing: boolean;
  hardwareAcceleration: boolean;
};

export type HardwareProfile = {
  mode: PerfMode;
  effective: GraphicsProfileId;
  recommended: GraphicsProfileId;
  hardwareAcceleration: boolean;
  gpuCompositing: boolean;
  fetchConcurrency: number;
  pollMultiplier: number;
  graphics: GraphicsBudgets;
  profiles: GraphicsProfileId[];
  cpu: {
    model: string;
    logicalCores: number;
    vendor: string;
    beefy?: boolean;
    hybridHint?: boolean;
  };
  gpu: {
    primary: string;
    hasNvidia: boolean;
    hasIntel: boolean;
    hasAmd: boolean;
    discreteHint?: boolean;
    adapterCount: number;
    adapters: string[];
  };
};

export type HardwareState = {
  prefs: { mode: PerfMode };
  profile: HardwareProfile;
  relaunchHint?: string;
  error?: string;
};

type DesktopBridge = {
  isDesktop?: boolean;
  hardware?: {
    get?: () => Promise<HardwareState | null>;
    setPrefs?: (patch: { mode?: PerfMode }) => Promise<HardwareState | null>;
  };
};

function bridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { castleDesktop?: DesktopBridge }).castleDesktop ?? null;
}

const FALLBACK_GRAPHICS: Record<GraphicsProfileId, GraphicsBudgets> = {
  efficiency: {
    id: "efficiency",
    label: "Efficiency",
    mapDensity: "sparse",
    mapMarkerLimit: 48,
    mapOverlapLimit: 24,
    airRowLimit: 40,
    airRefreshMs: 45_000,
    statusPollMs: 120_000,
    pollMultiplier: 2,
    gpuCompositing: false,
    hardwareAcceleration: false,
  },
  balanced: {
    id: "balanced",
    label: "Balanced",
    mapDensity: "standard",
    mapMarkerLimit: 96,
    mapOverlapLimit: 48,
    airRowLimit: 80,
    airRefreshMs: 20_000,
    statusPollMs: 60_000,
    pollMultiplier: 1.25,
    gpuCompositing: true,
    hardwareAcceleration: true,
  },
  performance: {
    id: "performance",
    label: "Performance",
    mapDensity: "dense",
    mapMarkerLimit: 160,
    mapOverlapLimit: 80,
    airRowLimit: 120,
    airRefreshMs: 10_000,
    statusPollMs: 45_000,
    pollMultiplier: 1,
    gpuCompositing: true,
    hardwareAcceleration: true,
  },
  max: {
    id: "max",
    label: "Max",
    mapDensity: "max",
    mapMarkerLimit: 280,
    mapOverlapLimit: 140,
    airRowLimit: 200,
    airRefreshMs: 5_000,
    statusPollMs: 30_000,
    pollMultiplier: 1,
    gpuCompositing: true,
    hardwareAcceleration: true,
  },
};

export function isCastleDesktopHardware(): boolean {
  return Boolean(bridge()?.isDesktop && bridge()?.hardware?.get);
}

export async function getHardwareState(): Promise<HardwareState | null> {
  try {
    return (await bridge()?.hardware?.get?.()) ?? null;
  } catch {
    return null;
  }
}

export async function setPerfMode(mode: PerfMode): Promise<HardwareState | null> {
  try {
    return (await bridge()?.hardware?.setPrefs?.({ mode })) ?? null;
  } catch {
    return null;
  }
}

export function prefersGpuCompositing(state: HardwareState | null | undefined): boolean {
  return Boolean(state?.profile?.gpuCompositing ?? state?.profile?.graphics?.gpuCompositing);
}

export function graphicsFromState(state: HardwareState | null | undefined): GraphicsBudgets {
  const g = state?.profile?.graphics;
  if (g?.id && FALLBACK_GRAPHICS[g.id]) {
    return { ...FALLBACK_GRAPHICS[g.id], ...g };
  }
  const eff = state?.profile?.effective;
  if (eff && FALLBACK_GRAPHICS[eff]) return FALLBACK_GRAPHICS[eff];
  return FALLBACK_GRAPHICS.balanced;
}

export const GRAPHICS_PROFILE_COPY: Record<
  GraphicsProfileId,
  { title: string; blurb: string }
> = {
  efficiency: {
    title: "EFFICIENCY",
    blurb: "Intel-friendly · sparse maps · longer poll · CPU compositing",
  },
  balanced: {
    title: "BALANCED",
    blurb: "Standard density · moderate AIR refresh · default desk load",
  },
  performance: {
    title: "PERFORMANCE",
    blurb: "Denser maps · faster AIR · detail without stalling the desk",
  },
  max: {
    title: "MAX",
    blurb: "Beefy NVIDIA+CPU · densest maps · smoothest AIR · highest refresh",
  },
};
