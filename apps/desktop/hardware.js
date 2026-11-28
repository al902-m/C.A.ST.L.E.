"use strict";

/**
 * Phase 12 — runtime hardware + selectable graphics profiles.
 * Prefs in Electron userData (perf-prefs.json). Auto defaults from detected CPU/GPU.
 *
 * Profiles: Efficiency · Balanced · Performance · Max
 * (mode "auto" persists until the operator picks a fixed profile)
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

/** @typedef {"auto"|"efficiency"|"balanced"|"performance"|"max"} PerfMode */
/** @typedef {"efficiency"|"balanced"|"performance"|"max"} GraphicsProfile */

const DEFAULT_PREFS = {
  /** @type {PerfMode} */
  mode: "auto",
};

/** Concurrent upstream provider fetches (API sidecar). */
const CONCURRENCY = {
  efficiency: 2,
  balanced: 4,
  performance: 8,
  max: 12,
};

/**
 * Visual / refresh budgets per graphics profile (renderer + poll).
 * Max = beefy NVIDIA+CPU: denser maps, smoother AIR, higher refresh.
 * Performance = dial detail without killing responsiveness.
 */
const GRAPHICS = {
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

/**
 * @param {string} userDataPath
 */
function prefsPath(userDataPath) {
  return path.join(userDataPath || "", "perf-prefs.json");
}

/**
 * @param {string} userDataPath
 */
function profileCachePath(userDataPath) {
  return path.join(userDataPath || "", "hardware-profile.json");
}

/**
 * @param {string} userDataPath
 */
function loadPrefs(userDataPath) {
  const p = prefsPath(userDataPath);
  try {
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, "utf8"));
      const mode = normalizeMode(raw?.mode);
      return { ...DEFAULT_PREFS, ...raw, mode };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_PREFS };
}

/**
 * @param {unknown} mode
 * @returns {PerfMode}
 */
function normalizeMode(mode) {
  const m = String(mode || "").toLowerCase();
  if (
    m === "efficiency" ||
    m === "balanced" ||
    m === "performance" ||
    m === "max" ||
    m === "auto"
  ) {
    return m;
  }
  // Legacy alias from earlier Phase 12 draft
  if (m === "eff") return "efficiency";
  return "auto";
}

/**
 * @param {string} userDataPath
 * @param {Partial<typeof DEFAULT_PREFS>} patch
 */
function savePrefs(userDataPath, patch) {
  const next = { ...loadPrefs(userDataPath), ...patch };
  next.mode = normalizeMode(next.mode);
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(prefsPath(userDataPath), `${JSON.stringify(next, null, 2)}\n`, "utf8");
  } catch (err) {
    console.warn("[hardware] savePrefs failed (non-fatal):", err?.message || err);
  }
  return next;
}

/**
 * Best-effort CPU summary (no secrets).
 */
function detectCpu() {
  const cpus = os.cpus() || [];
  const model = cpus[0]?.model?.trim() || "Unknown CPU";
  const logical = cpus.length || 1;
  const lower = model.toLowerCase();
  const vendor =
    lower.includes("intel") || lower.includes("core(tm)")
      ? "intel"
      : lower.includes("amd") || lower.includes("ryzen")
        ? "amd"
        : lower.includes("apple")
          ? "apple"
          : "other";
  const beefy = logical >= 12 || /i[79]-|ryzen\s*[79]|ultra\s*[79]|threadripper|xeon/i.test(model);
  return {
    model,
    logicalCores: logical,
    vendor,
    beefy,
    /** Heuristic: Intel 12th+ / hybrid often advertise E-cores in model strings */
    hybridHint: /i[3579]-\d{4,5}[a-z]*|ultra\s*[3579]|core\(tm\)\s*ultra/i.test(model),
  };
}

/**
 * Parse Chromium GPU adapter list from app.getGPUInfo.
 * @param {unknown} gpuInfo
 */
function parseGpuAdapters(gpuInfo) {
  /** @type {{ name: string, vendorId?: number, deviceId?: number, driverVendor?: string, driverVersion?: string }[]} */
  const adapters = [];
  const info = gpuInfo && typeof gpuInfo === "object" ? /** @type {any} */ (gpuInfo) : {};
  const list = Array.isArray(info.gpuDevice) ? info.gpuDevice : [];
  for (const d of list) {
    if (!d || typeof d !== "object") continue;
    const name = String(d.deviceString || d.description || d.vendorString || "GPU").trim();
    adapters.push({
      name,
      vendorId: typeof d.vendorId === "number" ? d.vendorId : undefined,
      deviceId: typeof d.deviceId === "number" ? d.deviceId : undefined,
      driverVendor: d.driverVendor ? String(d.driverVendor) : undefined,
      driverVersion: d.driverVersion ? String(d.driverVersion) : undefined,
    });
  }
  return adapters;
}

/**
 * @param {{ name: string, vendorId?: number, driverVendor?: string }[]} adapters
 */
function classifyGpu(adapters) {
  let hasNvidia = false;
  let hasIntel = false;
  let hasAmd = false;
  let discreteHint = false;
  let primary = adapters[0]?.name || "Unknown GPU";
  for (const a of adapters) {
    const blob = `${a.name} ${a.driverVendor || ""}`.toLowerCase();
    // 0x10de = NVIDIA, 0x8086 = Intel, 0x1002 = AMD
    if (a.vendorId === 0x10de || blob.includes("nvidia") || blob.includes("geforce") || blob.includes("rtx") || blob.includes("gtx")) {
      hasNvidia = true;
      discreteHint = true;
      if (
        !primary.toLowerCase().includes("nvidia") &&
        !primary.toLowerCase().includes("geforce") &&
        !primary.toLowerCase().includes("rtx")
      ) {
        primary = a.name;
      }
    }
    if (a.vendorId === 0x8086 || blob.includes("intel")) hasIntel = true;
    if (a.vendorId === 0x1002 || blob.includes("amd") || blob.includes("radeon")) {
      hasAmd = true;
      if (blob.includes("radeon") && !blob.includes("graphics")) discreteHint = true;
    }
  }
  return { primary, hasNvidia, hasIntel, hasAmd, discreteHint, adapters };
}

/**
 * Auto-pick graphics profile from detected specs.
 * @param {{ cpu: ReturnType<typeof detectCpu>, gpu: ReturnType<typeof classifyGpu> }} input
 * @returns {GraphicsProfile}
 */
function recommendProfile(input) {
  const { cpu, gpu } = input;
  // Max: beefy NVIDIA + strong CPU
  if (gpu.hasNvidia && (cpu.beefy || cpu.logicalCores >= 8)) return "max";
  // Performance: discrete NVIDIA (or AMD discrete) without requiring top-end CPU
  if (gpu.hasNvidia || (gpu.discreteHint && gpu.hasAmd)) return "performance";
  // Efficiency: Intel-leaning / iGPU-only / light cores
  if (cpu.vendor === "intel" && !gpu.hasNvidia && cpu.logicalCores <= 8) return "efficiency";
  if (gpu.hasIntel && !gpu.hasNvidia && !gpu.hasAmd) return "efficiency";
  // Balanced: default middle path
  return "balanced";
}

/**
 * Cached profile from prior boot (used before app.ready for HW-accel decision).
 * @param {string} userDataPath
 */
function loadCachedProfile(userDataPath) {
  try {
    const p = profileCachePath(userDataPath);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8"));
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * @param {string} userDataPath
 * @param {object} profile
 */
function saveCachedProfile(userDataPath, profile) {
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(
      profileCachePath(userDataPath),
      `${JSON.stringify({ ...profile, savedAt: new Date().toISOString() }, null, 2)}\n`,
      "utf8",
    );
  } catch (err) {
    console.warn("[hardware] saveCachedProfile failed (non-fatal):", err?.message || err);
  }
}

/**
 * @param {{ cpu: ReturnType<typeof detectCpu>, gpu: ReturnType<typeof classifyGpu>, prefs: { mode: PerfMode } }} input
 */
function resolveEffective(input) {
  const { cpu, gpu, prefs } = input;
  const recommended = recommendProfile({ cpu, gpu });
  /** @type {GraphicsProfile} */
  const effective =
    prefs.mode === "auto" ? recommended : /** @type {GraphicsProfile} */ (prefs.mode);

  const g = GRAPHICS[effective] || GRAPHICS.balanced;
  const fetchConcurrency = CONCURRENCY[effective] || CONCURRENCY.balanced;

  // Prefer GPU compositing for maps/AIR when profile allows AND (NVIDIA or Performance+)
  const gpuCompositing = Boolean(
    g.gpuCompositing && (gpu.hasNvidia || effective === "performance" || effective === "max"),
  );

  return {
    mode: prefs.mode,
    effective,
    recommended,
    hardwareAcceleration: g.hardwareAcceleration,
    gpuCompositing,
    fetchConcurrency,
    pollMultiplier: g.pollMultiplier,
    graphics: { ...g, gpuCompositing },
    profiles: ["efficiency", "balanced", "performance", "max"],
    cpu,
    gpu: {
      primary: gpu.primary,
      hasNvidia: gpu.hasNvidia,
      hasIntel: gpu.hasIntel,
      hasAmd: gpu.hasAmd,
      discreteHint: Boolean(gpu.discreteHint),
      adapterCount: gpu.adapters.length,
      adapters: gpu.adapters.map((a) => a.name),
    },
  };
}

/**
 * Apply Chromium switches / disable HW accel BEFORE app.ready when Efficiency.
 * @param {{ app: import('electron').App, userDataPath: string }} opts
 */
function applyEarlyGpuPolicy(opts) {
  const prefs = loadPrefs(opts.userDataPath);
  const cached = loadCachedProfile(opts.userDataPath);
  const cpu = detectCpu();
  const gpu = cached?.gpu
    ? {
        primary: cached.gpu.primary || "Unknown GPU",
        hasNvidia: Boolean(cached.gpu.hasNvidia),
        hasIntel: Boolean(cached.gpu.hasIntel),
        hasAmd: Boolean(cached.gpu.hasAmd),
        discreteHint: Boolean(cached.gpu.discreteHint),
        adapters: Array.isArray(cached.gpu.adapters)
          ? cached.gpu.adapters.map((n) => ({ name: String(n) }))
          : [],
      }
    : {
        primary: "Unknown GPU",
        hasNvidia: false,
        hasIntel: false,
        hasAmd: false,
        discreteHint: false,
        adapters: [],
      };

  const resolved = resolveEffective({ cpu, gpu, prefs });

  if (!resolved.hardwareAcceleration) {
    try {
      opts.app.disableHardwareAcceleration();
      console.log("[hardware] hardwareAcceleration disabled (Efficiency / CPU path)");
    } catch (err) {
      console.warn("[hardware] disableHardwareAcceleration failed:", err?.message || err);
    }
  } else if (resolved.gpu.hasNvidia || resolved.effective === "max" || resolved.effective === "performance") {
    try {
      opts.app.commandLine.appendSwitch("ignore-gpu-blocklist");
      opts.app.commandLine.appendSwitch("enable-gpu-rasterization");
      console.log(`[hardware] GPU compositing preferred (${resolved.effective})`);
    } catch (err) {
      console.warn("[hardware] GPU switches failed:", err?.message || err);
    }
  }

  return resolved;
}

/**
 * Full detect after app.ready (GPU info available).
 * @param {{ app: import('electron').App, userDataPath: string }} opts
 */
async function detectAndResolve(opts) {
  const prefs = loadPrefs(opts.userDataPath);
  const cpu = detectCpu();
  /** @type {ReturnType<typeof classifyGpu>} */
  let gpu = {
    primary: "Unknown GPU",
    hasNvidia: false,
    hasIntel: false,
    hasAmd: false,
    discreteHint: false,
    adapters: [],
  };
  try {
    const info = await opts.app.getGPUInfo("basic");
    gpu = classifyGpu(parseGpuAdapters(info));
  } catch (err) {
    console.warn("[hardware] getGPUInfo failed (non-fatal):", err?.message || err);
    const cached = loadCachedProfile(opts.userDataPath);
    if (cached?.gpu) {
      gpu = {
        primary: cached.gpu.primary || "Unknown GPU",
        hasNvidia: Boolean(cached.gpu.hasNvidia),
        hasIntel: Boolean(cached.gpu.hasIntel),
        hasAmd: Boolean(cached.gpu.hasAmd),
        discreteHint: Boolean(cached.gpu.discreteHint),
        adapters: Array.isArray(cached.gpu.adapters)
          ? cached.gpu.adapters.map((n) => ({ name: String(n) }))
          : [],
      };
    }
  }

  const resolved = resolveEffective({ cpu, gpu, prefs });
  saveCachedProfile(opts.userDataPath, {
    cpu,
    gpu: resolved.gpu,
    effective: resolved.effective,
    recommended: resolved.recommended,
    hardwareAcceleration: resolved.hardwareAcceleration,
  });
  return resolved;
}

/**
 * Env vars injected into API sidecar (never secrets).
 * @param {ReturnType<typeof resolveEffective>} profile
 */
function sidecarEnvFromProfile(profile) {
  return {
    CASTLE_FETCH_CONCURRENCY: String(profile.fetchConcurrency),
    CASTLE_PERF_MODE: profile.effective,
    CASTLE_POLL_MULTIPLIER: String(profile.pollMultiplier),
    CASTLE_GRAPHICS_PROFILE: profile.effective,
  };
}

module.exports = {
  DEFAULT_PREFS,
  CONCURRENCY,
  GRAPHICS,
  loadPrefs,
  savePrefs,
  detectCpu,
  recommendProfile,
  applyEarlyGpuPolicy,
  detectAndResolve,
  resolveEffective,
  sidecarEnvFromProfile,
  prefsPath,
};
