"use strict";

/**
 * Minimal preload — no Node APIs exposed to the page.
 * UI talks only to the local FastAPI via NEXT_PUBLIC_API_URL.
 * Desktop installer/updater is Windows-only.
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("castleDesktop", {
  product: "C.A.S.T.L.E.",
  isDesktop: true,
  platform: "win32",
  onUpdater: (handler) => {
    if (typeof handler !== "function") return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("castle-updater", listener);
    return () => ipcRenderer.removeListener("castle-updater", listener);
  },
});
