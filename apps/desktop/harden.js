"use strict";

/**
 * Basic anti-RE helpers for packaged Windows builds.
 * - DevTools off in production
 * - Block F12 / Ctrl+Shift+I|J|C
 * - Suppress default context-menu Inspect
 * Not a DRM system — raises casual reverse-engineering cost only.
 */

const { app, Menu } = require("electron");

function allowDevTools() {
  if (process.env.CASTLE_DEVTOOLS === "1") return true;
  return !app.isPackaged;
}

/**
 * @param {import('electron').WebPreferences} [base]
 */
function hardenedWebPreferences(base = {}) {
  const allow = allowDevTools();
  return {
    ...base,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    devTools: allow,
    // Spellcheck UI is fine; keep webSecurity on
    webSecurity: true,
  };
}

function installDevToolsGuards() {
  if (allowDevTools()) return;

  // No application menu with Toggle DevTools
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
      // Drop Chromium's Inspect Element; first-run / UI can add custom menus later
      event.preventDefault();
    });

    // Belt-and-suspenders if anything tries to open DevTools
    contents.on("devtools-opened", () => {
      try {
        contents.closeDevTools();
      } catch {
        /* ignore */
      }
    });
  });
}

module.exports = {
  allowDevTools,
  hardenedWebPreferences,
  installDevToolsGuards,
};
