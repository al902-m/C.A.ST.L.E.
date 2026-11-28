"use strict";

/**
 * Minimal preload — no Node APIs exposed to the page.
 * UI talks only to the local FastAPI via NEXT_PUBLIC_API_URL.
 */

const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("castleDesktop", {
  product: "C.A.S.T.L.E.",
  isDesktop: true,
});
