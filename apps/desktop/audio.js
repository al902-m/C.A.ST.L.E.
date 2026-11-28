"use strict";

/**
 * Phase 10 audio mixer — welcome voice + sparse UI cues.
 * Prefs live in Electron userData (survive installer updates).
 * Assets: apps/desktop/assets/audio/*.wav|ogg
 */

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

/** @typedef {"welcome"|"affirm"|"tick"|"alert"|"error"|"updateReady"} CastleCue */

const DEFAULT_PREFS = {
  masterMute: false,
  welcomeEnabled: true,
  alertsEnabled: true,
  volume: 70,
  /** WL tick opt-in (plan + Al: default OFF) */
  tickEnabled: false,
};

const CUE_FILES = {
  welcome: ["welcome.ogg", "welcome.wav"],
  affirm: ["affirm.ogg", "affirm.wav"],
  tick: ["tick.ogg", "tick.wav"],
  alert: ["alert.ogg", "alert.wav"],
  error: ["error.ogg", "error.wav"],
  updateReady: ["update-ready.ogg", "update-ready.wav"],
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
      if (typeof merged.volume === "number") {
        merged.volume = Math.max(0, Math.min(100, Math.round(merged.volume)));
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
 * @param {string} assetDir
 * @param {CastleCue} cue
 */
function resolveAsset(assetDir, cue) {
  const names = CUE_FILES[cue] || [];
  for (const name of names) {
    const full = path.join(assetDir, name);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

/**
 * @param {{ userDataPath?: string, BrowserWindow?: typeof import('electron').BrowserWindow }} [opts]
 */
function createAudioMixer(opts = {}) {
  const userDataPath = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  let prefs = loadPrefs(userDataPath);
  const assetDir = path.join(__dirname, "assets", "audio");
  const BrowserWindow = opts.BrowserWindow || null;

  /** @type {import('electron').BrowserWindow | null} */
  let playerWin = null;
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
      width: 1,
      height: 1,
      skipTaskbar: true,
      webPreferences: {
        backgroundThrottling: false,
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    playerWin.on("closed", () => {
      playerWin = null;
    });
    // Minimal document — Audio() constructed per play via executeJavaScript
    playerWin.loadURL(
      "data:text/html," +
        encodeURIComponent(
          "<!doctype html><title>castle-audio</title><body></body>",
        ),
    );
    return playerWin;
  }

  /**
   * @param {string} filePath
   * @param {number} volume01
   */
  function playFile(filePath, volume01) {
    const win = ensurePlayer();
    if (!win) {
      console.warn("[audio] no BrowserWindow — cannot play", path.basename(filePath));
      return Promise.resolve({ played: false, reason: "no-player" });
    }
    const src = pathToFileURL(filePath).href;
    const vol = Math.max(0, Math.min(1, volume01));
    const script = `
      (() => {
        const a = new Audio(${JSON.stringify(src)});
        a.volume = ${vol};
        return a.play().then(() => ({ ok: true, duration: a.duration || 0 }))
          .catch((e) => ({ ok: false, error: String(e && e.message || e) }));
      })()
    `;
    const run = () =>
      win.webContents
        .executeJavaScript(script, true)
        .then((res) => {
          if (!res?.ok) {
            console.warn("[audio] play failed:", res?.error || "unknown");
            return { played: false, reason: res?.error || "play-failed" };
          }
          return { played: true, duration: res.duration };
        })
        .catch((err) => {
          console.warn("[audio] executeJavaScript failed:", err?.message || err);
          return { played: false, reason: String(err?.message || err) };
        });

    if (win.webContents.isLoading()) {
      return new Promise((resolve) => {
        win.webContents.once("did-finish-load", () => resolve(run()));
      });
    }
    return run();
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
        // Approximate duck window from typical asset lengths
        const duckMs = cue === "welcome" ? 2600 : cue === "updateReady" ? 500 : 450;
        duckUntil = Date.now() + duckMs;
      }
      const result = await playFile(file, volume01);
      return { ...result, cue, file: path.basename(file) };
    });
    // Keep chain alive even on rejection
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
  };
}

module.exports = {
  createAudioMixer,
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  CUE_FILES,
};
