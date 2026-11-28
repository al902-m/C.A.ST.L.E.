"use strict";

/**
 * Preload — contextIsolation. First-run wizard can save keys to userData.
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
  saveFirstRunEnv: (keys) => ipcRenderer.invoke("castle:save-first-run-env", keys),
  // Phase 10 audio hooks (renderer → later IPC); no-op surface for now
  audio: {
    /** @param {"affirm"|"tick"|"alert"|"error"} cue */
    play: (cue) => ipcRenderer.invoke("castle:audio-play", cue).catch(() => ({ played: false })),
  },
  onUpdater: (handler) => {
    if (typeof handler !== "function") return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("castle-updater", listener);
    return () => ipcRenderer.removeListener("castle-updater", listener);
  },
});
