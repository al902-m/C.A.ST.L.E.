"use strict";

/**
 * Preload — contextIsolation. First-run disclaimer + key wizard; Phase 10 audio; Phase 12 hardware.
 * Desktop installer/updater is Windows-only.
 */

const { contextBridge, ipcRenderer } = require("electron");

function userDataFromArgv() {
  const arg = process.argv.find((a) => a.startsWith("--castle-user-data="));
  return arg ? arg.slice("--castle-user-data=".length) : "";
}

contextBridge.exposeInMainWorld("castleDesktop", {
  product: "C.A.S.T.L.E.",
  isDesktop: true,
  platform: "win32",
  userDataPath: userDataFromArgv(),
  acceptDisclaimer: () => ipcRenderer.invoke("castle:accept-disclaimer"),
  disclaimerStatus: () => ipcRenderer.invoke("castle:disclaimer-status"),
  saveFirstRunEnv: (keys) => ipcRenderer.invoke("castle:save-first-run-env", keys),
  audio: {
    /** @param {"welcome"|"affirm"|"tick"|"alert"|"error"|"updateReady"} cue */
    play: (cue) =>
      ipcRenderer.invoke("castle:audio-play", cue).catch(() => ({ played: false })),
    getPrefs: () =>
      ipcRenderer.invoke("castle:audio-get-prefs").catch(() => null),
    setPrefs: (patch) =>
      ipcRenderer.invoke("castle:audio-set-prefs", patch).catch(() => null),
  },
  hardware: {
    get: () => ipcRenderer.invoke("castle:hardware-get").catch(() => null),
    setPrefs: (patch) =>
      ipcRenderer.invoke("castle:hardware-set-prefs", patch).catch(() => null),
  },
  onUpdater: (handler) => {
    if (typeof handler !== "function") return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("castle-updater", listener);
    return () => ipcRenderer.removeListener("castle-updater", listener);
  },
});
