"use strict";

/**
 * Phase 10 audio mixer — STUB / hooks only (do not block installer #10).
 * Plan: docs/castle-phase10-audio.md (welcome female voice + sparse UI dings).
 *
 * Later: load WAV/OGG from assets/audio/, one-shot mixer with ducking,
 * prefs in userData (mute / welcome / alerts / volume). No-op until assets land.
 */

const fs = require("fs");
const path = require("path");

/** @typedef {"welcome"|"affirm"|"tick"|"alert"|"error"|"updateReady"} CastleCue */

const DEFAULT_PREFS = {
  masterMute: false,
  welcomeEnabled: true,
  alertsEnabled: true,
  volume: 70,
  /** WL tick opt-in (plan recommends default off) */
  tickEnabled: false,
};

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
      return { ...DEFAULT_PREFS, ...JSON.parse(fs.readFileSync(p, "utf8")) };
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
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(prefsPath(userDataPath), `${JSON.stringify(next, null, 2)}\n`, "utf8");
  } catch (err) {
    console.warn("[audio] savePrefs failed (non-fatal):", err?.message || err);
  }
  return next;
}

/**
 * @param {{ userDataPath?: string }} [opts]
 */
function createAudioMixer(opts = {}) {
  const userDataPath = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  let prefs = loadPrefs(userDataPath);

  /** Asset dir reserved for Phase 10 — empty until WAV/OGG land */
  const assetDir = path.join(__dirname, "assets", "audio");

  /**
   * @param {CastleCue} cue
   * @param {{ force?: boolean }} [playOpts]
   */
  function play(cue, playOpts = {}) {
    if (prefs.masterMute && !playOpts.force) return { played: false, reason: "muted" };
    if (cue === "welcome" && !prefs.welcomeEnabled) return { played: false, reason: "welcome-off" };
    if (cue === "alert" && !prefs.alertsEnabled) return { played: false, reason: "alerts-off" };
    if (cue === "tick" && !prefs.tickEnabled) return { played: false, reason: "tick-off" };

    // Phase 10: resolve file under assetDir and play via Electron native Audio / speaker
    const hasAssets = fs.existsSync(assetDir) && fs.readdirSync(assetDir).some((f) => /\.(wav|ogg|mp3)$/i.test(f));
    if (!hasAssets) {
      // Silent stub — intentional until Phase 10 assets ship
      return { played: false, reason: "no-assets" };
    }
    console.log(`[audio] play ${cue} (stub — wire decoder in Phase 10)`);
    return { played: false, reason: "stub" };
  }

  return {
    play,
    getPrefs: () => ({ ...prefs }),
    setPrefs: (patch) => {
      prefs = savePrefs(userDataPath, patch);
      return prefs;
    },
    /** Call after shell ready — Phase 10 welcome line */
    playWelcomeIfEnabled: () => play("welcome"),
    /** Updater hook — soft double-ding when download complete */
    playUpdateReady: () => play("updateReady"),
  };
}

module.exports = {
  createAudioMixer,
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
};
