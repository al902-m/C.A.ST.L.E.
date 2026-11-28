"use strict";

/**
 * Basic packaged-desktop hardening against *easy* source / debug exposure.
 * Honest: not military-grade — asar can still be extracted; this raises the bar.
 *
 * Carries forward installer (#10) anti-RE guards + Phase 11 packaging hygiene:
 * - DevTools off when packaged (override CASTLE_DEVTOOLS=1 for support)
 * - F12 / Ctrl+Shift+I|J|C|U blocked
 * - Default Inspect context menu suppressed
 * - Safe webPreferences defaults (isolation, no nodeIntegration, sandbox)
 */

const { app, Menu } = require("electron");

function allowDevTools() {
  if (process.env.CASTLE_DEVTOOLS === "1") return true;
  return !Boolean(app?.isPackaged);
}

function isProdPackaged() {
  return Boolean(app?.isPackaged) && process.env.CASTLE_DEVTOOLS !== "1";
}

/**
 * webPreferences for BrowserWindows — forces safe defaults + release DevTools policy.
 * @param {import('electron').WebPreferences} [extra]
 */
function prodWebPreferences(extra = {}) {
  return {
    ...extra,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    devTools: allowDevTools(),
  };
}

/**
 * Close DevTools if opened and block common inspect shortcuts when packaged.
 * @param {import('electron').BrowserWindow} win
 */
function hardenWindow(win) {
  if (!win || allowDevTools()) return;

  win.webContents.on("devtools-opened", () => {
    try {
      win.webContents.closeDevTools();
    } catch {
      /* ignore */
    }
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const key = String(input.key || "").toUpperCase();
    const combo =
      (input.control || input.meta) &&
      input.shift &&
      (key === "I" || key === "J" || key === "C" || key === "U");
    const f12 = key === "F12";
    if (combo || f12) {
      event.preventDefault();
    }
  });

  win.webContents.on("context-menu", (event) => {
    // Drop Chromium Inspect Element in packaged builds
    event.preventDefault();
  });
}

/**
 * App-wide guards for any webContents created after boot (belt-and-suspenders).
 * Call once from app.whenReady.
 */
function installDevToolsGuards() {
  if (allowDevTools()) return;

  try {
    Menu.setApplicationMenu(null);
  } catch {
    /* ignore */
  }

  app.on("web-contents-created", (_event, contents) => {
    contents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const key = String(input.key || "").toUpperCase();
      const block =
        key === "F12" ||
        ((input.control || input.meta) &&
          input.shift &&
          (key === "I" || key === "J" || key === "C" || key === "U"));
      if (block) event.preventDefault();
    });

    contents.on("context-menu", (event) => {
      event.preventDefault();
    });

    contents.on("devtools-opened", () => {
      try {
        contents.closeDevTools();
      } catch {
        /* ignore */
      }
    });
  });
}

/** Drop the default Electron app menu in release (removes View → Toggle DevTools). */
function hardenApplicationMenu() {
  if (allowDevTools()) return;
  try {
    Menu.setApplicationMenu(null);
  } catch {
    /* ignore */
  }
}

module.exports = {
  allowDevTools,
  isProdPackaged,
  prodWebPreferences,
  hardenWindow,
  hardenApplicationMenu,
  installDevToolsGuards,
};
