"use strict";

/**
 * Phase 10 audio mixer — welcome voice + sparse UI cues.
 * Prefs live in Electron userData (survive installer updates).
 * Assets: apps/desktop/assets/audio/*.wav|ogg
 *
 * Packaged installs: assets may live in app.asar or app.asar.unpacked.
 * Chromium Audio() cannot reliably load file:// from inside asar (esp. from a
 * data: document), so we decode via fs → data: URL. Player window uses
 * autoplayPolicy: no-user-gesture-required so cold-start welcome works.
 */

const fs = require("fs");
const path = require("path");

/** @typedef {"welcome"|"affirm"|"tick"|"alert"|"error"|"updateReady"} CastleCue */

const DEFAULT_PREFS = {
  masterMute: false,
  welcomeEnabled: true,
  alertsEnabled: true,
  volume: 70,
  /** WL tick opt-in (plan + Al: default OFF) */
  tickEnabled: false,
};

/** Prefer WAV on Windows Chromium; OGG as fallback. */
const CUE_FILES = {
  welcome: ["welcome.wav", "welcome.ogg"],
  affirm: ["affirm.wav", "affirm.ogg"],
  tick: ["tick.wav", "tick.ogg"],
  alert: ["alert.wav", "alert.ogg"],
  error: ["error.wav", "error.ogg"],
  updateReady: ["update-ready.wav", "update-ready.ogg"],
};

/** Soft duck while welcome / alert plays */
const DUCK_GAIN = 0.35;

/**
 * @param {string} userDataPath
 */
function prefsPath(userDataPath) {
  return path.join(userDataPath || "", "audio-prefs.json");
}

/**
 * @param {string} userDataPath
 */
function loadPrefs(userDataPath) {
  const p = prefsPath(userDataPath);
  try {
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, "utf8"));
      const merged = { ...DEFAULT_PREFS, ...raw };
      // Coerce / repair bad installs (mute stuck, missing flags)
      if (typeof merged.masterMute !== "boolean") merged.masterMute = DEFAULT_PREFS.masterMute;
      if (typeof merged.welcomeEnabled !== "boolean") merged.welcomeEnabled = DEFAULT_PREFS.welcomeEnabled;
      if (typeof merged.alertsEnabled !== "boolean") merged.alertsEnabled = DEFAULT_PREFS.alertsEnabled;
      if (typeof merged.tickEnabled !== "boolean") merged.tickEnabled = DEFAULT_PREFS.tickEnabled;
      if (typeof merged.volume === "number" && Number.isFinite(merged.volume)) {
        merged.volume = Math.max(0, Math.min(100, Math.round(merged.volume)));
      } else {
        merged.volume = DEFAULT_PREFS.volume;
      }
      return merged;
    }
  } catch {
    /* ignore corrupt prefs */
  }
  return { ...DEFAULT_PREFS };
}

/**
 * @param {string} userDataPath
 * @param {Partial<typeof DEFAULT_PREFS>} patch
 */
function savePrefs(userDataPath, patch) {
  const next = { ...loadPrefs(userDataPath), ...patch };
  if (typeof next.volume === "number") {
    next.volume = Math.max(0, Math.min(100, Math.round(next.volume)));
  }
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(prefsPath(userDataPath), `${JSON.stringify(next, null, 2)}\n`, "utf8");
  } catch (err) {
    console.warn("[audio] savePrefs failed (non-fatal):", err?.message || err);
  }
  return next;
}

/**
 * Resolve audio asset directory for both unpackaged and asar(+unpacked) layouts.
 * @returns {string}
 */
function resolveAssetDir() {
  const candidates = [];
  const here = path.join(__dirname, "assets", "audio");
  candidates.push(here);
  // electron-builder asarUnpack → …/app.asar.unpacked/assets/audio
  if (here.includes(`${path.sep}app.asar${path.sep}`) || here.endsWith(`${path.sep}app.asar`)) {
    candidates.push(here.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`));
    candidates.push(here.replace(/app\.asar$/, "app.asar.unpacked"));
  }
  // extraResources fallback (if ever copied beside resources)
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "audio"));
    candidates.push(path.join(process.resourcesPath, "assets", "audio"));
  }
  for (const dir of candidates) {
    try {
      if (dir && fs.existsSync(dir)) return dir;
    } catch {
      /* continue */
    }
  }
  return here;
}

/**
 * @param {string} assetDir
 * @param {CastleCue} cue
 */
function resolveAsset(assetDir, cue) {
  const names = CUE_FILES[cue] || [];
  const dirs = [assetDir];
  // Also probe unpacked twin when assetDir still points into asar
  if (assetDir.includes(`${path.sep}app.asar${path.sep}`)) {
    dirs.push(assetDir.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`));
  }
  for (const dir of dirs) {
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        if (fs.existsSync(full)) return full;
      } catch {
        /* continue */
      }
    }
  }
  return null;
}

/**
 * @param {string} filePath
 */
function mimeFor(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".ogg") || lower.endsWith(".oga")) return "audio/ogg";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  return "audio/wav";
}

/**
 * Read asset bytes (works for files inside asar) → data: URL for Audio().
 * @param {string} filePath
 */
function fileToDataUrl(filePath) {
  const buf = fs.readFileSync(filePath);
  return `data:${mimeFor(filePath)};base64,${buf.toString("base64")}`;
}

/**
 * @param {{ userDataPath?: string, BrowserWindow?: typeof import('electron').BrowserWindow }} [opts]
 */
function createAudioMixer(opts = {}) {
  const userDataPath = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  let prefs = loadPrefs(userDataPath);
  const assetDir = resolveAssetDir();
  const BrowserWindow = opts.BrowserWindow || null;

  console.log(`[audio] assets=${assetDir} muted=${prefs.masterMute} welcome=${prefs.welcomeEnabled} vol=${prefs.volume}`);

  /** @type {import('electron').BrowserWindow | null} */
  let playerWin = null;
  /** @type {Promise<void> | null} */
  let playerReady = null;
  let welcomePlayedThisSession = false;
  /** Epoch ms until which non-priority cues are ducked */
  let duckUntil = 0;
  /** Serialize one-shot playback (no overlapping stacks) */
  let queue = Promise.resolve();
  let lastTickAt = 0;

  function ensurePlayer() {
    if (!BrowserWindow) return null;
    if (playerWin && !playerWin.isDestroyed()) return playerWin;
    playerWin = new BrowserWindow({
      show: false,
      width: 2,
      height: 2,
      skipTaskbar: true,
      // Do NOT use offscreen — some Electron builds mute offscreen audio.
      webPreferences: {
        backgroundThrottling: false,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        // Cold-start welcome has no user gesture
        autoplayPolicy: "no-user-gesture-required",
      },
    });
    playerWin.on("closed", () => {
      playerWin = null;
      playerReady = null;
    });
    playerReady = new Promise((resolve) => {
      const done = () => resolve();
      playerWin.webContents.once("did-finish-load", done);
      playerWin
        .loadURL(
          "data:text/html," +
            encodeURIComponent(
              "<!doctype html><title>castle-audio</title><body></body><script>window.__castleAudioReady=1</script>",
            ),
        )
        .catch(() => done());
    });
    return playerWin;
  }

  /**
   * @param {string} filePath
   * @param {number} volume01
   */
  async function playFile(filePath, volume01) {
    const win = ensurePlayer();
    if (!win) {
      console.warn("[audio] no BrowserWindow — cannot play", path.basename(filePath));
      return { played: false, reason: "no-player" };
    }
    if (playerReady) {
      try {
        await playerReady;
      } catch {
        /* continue */
      }
    }
    let src;
    try {
      src = fileToDataUrl(filePath);
    } catch (err) {
      console.warn("[audio] read asset failed:", path.basename(filePath), err?.message || err);
      return { played: false, reason: "read-failed" };
    }
    const vol = Math.max(0, Math.min(1, volume01));
    const script = `
      (() => {
        try {
          const a = new Audio(${JSON.stringify(src)});
          a.volume = ${vol};
          return a.play().then(() => ({ ok: true, duration: a.duration || 0 }))
            .catch((e) => ({ ok: false, error: String(e && e.message || e) }));
        } catch (e) {
          return Promise.resolve({ ok: false, error: String(e && e.message || e) });
        }
      })()
    `;
    try {
      const res = await win.webContents.executeJavaScript(script, true);
      if (!res?.ok) {
        console.warn("[audio] play failed:", path.basename(filePath), res?.error || "unknown");
        return { played: false, reason: res?.error || "play-failed" };
      }
      return { played: true, duration: res.duration };
    } catch (err) {
      console.warn("[audio] executeJavaScript failed:", err?.message || err);
      return { played: false, reason: String(err?.message || err) };
    }
  }

  /**
   * @param {CastleCue} cue
   * @param {{ force?: boolean }} [playOpts]
   */
  function play(cue, playOpts = {}) {
    if (prefs.masterMute && !playOpts.force) return Promise.resolve({ played: false, reason: "muted" });
    if (cue === "welcome" && !prefs.welcomeEnabled) {
      return Promise.resolve({ played: false, reason: "welcome-off" });
    }
    if (cue === "alert" && !prefs.alertsEnabled) {
      return Promise.resolve({ played: false, reason: "alerts-off" });
    }
    if (cue === "tick" && !prefs.tickEnabled) {
      return Promise.resolve({ played: false, reason: "tick-off" });
    }
    if (cue === "tick") {
      const now = Date.now();
      if (now - lastTickAt < 500) {
        return Promise.resolve({ played: false, reason: "tick-throttle" });
      }
      lastTickAt = now;
    }
    if (cue === "welcome" && welcomePlayedThisSession && !playOpts.force) {
      return Promise.resolve({ played: false, reason: "welcome-once" });
    }

    const file = resolveAsset(assetDir, cue);
    if (!file) {
      console.warn("[audio] missing asset for cue:", cue, "dir=", assetDir);
      return Promise.resolve({ played: false, reason: "no-assets" });
    }

    const baseVol = (Number(prefs.volume) || 0) / 100;
    const priority = cue === "welcome" || cue === "alert" || cue === "updateReady";
    const ducked = !priority && Date.now() < duckUntil;
    const volume01 = ducked ? baseVol * DUCK_GAIN : baseVol;
    if (volume01 <= 0.001) {
      return Promise.resolve({ played: false, reason: "volume-zero" });
    }

    const job = queue.then(async () => {
      if (cue === "welcome") welcomePlayedThisSession = true;
      if (priority) {
        const duckMs = cue === "welcome" ? 2600 : cue === "updateReady" ? 500 : 450;
        duckUntil = Date.now() + duckMs;
      }
      const result = await playFile(file, volume01);
      return { ...result, cue, file: path.basename(file) };
    });
    queue = job.catch(() => {});
    return job;
  }

  function destroy() {
    try {
      if (playerWin && !playerWin.isDestroyed()) playerWin.destroy();
    } catch {
      /* ignore */
    }
    playerWin = null;
    playerReady = null;
  }

  // Warm the hidden player so ready-to-show welcome is not racing loadURL
  try {
    ensurePlayer();
  } catch {
    /* ignore */
  }

  return {
    play,
    getPrefs: () => ({ ...prefs }),
    setPrefs: (patch) => {
      prefs = savePrefs(userDataPath, patch || {});
      return prefs;
    },
    /** Call after shell ready — once per cold start */
    playWelcomeIfEnabled: () => play("welcome"),
    /** Updater hook — soft double-ding when download complete */
    playUpdateReady: () => play("updateReady"),
    destroy,
    /** Test/diagnostic helpers */
    _assetDir: assetDir,
    _resolveAsset: (cue) => resolveAsset(assetDir, cue),
  };
}

module.exports = {
  createAudioMixer,
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  CUE_FILES,
  resolveAssetDir,
  resolveAsset,
};
