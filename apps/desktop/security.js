"use strict";

/**
 * Basic packaged-desktop hardening against *easy* source / debug exposure.
 * Honest: not military-grade — asar can still be extracted; this raises the bar.
 */

const { app, Menu } = require("electron");

function isProdPackaged() {
  return Boolean(app?.isPackaged);
}

/** webPreferences.devTools — false in release builds. */
function prodWebPreferences(extra = {}) {
  return {
    ...extra,
    devTools: !isProdPackaged(),
  };
}

/**
 * Close DevTools if opened and block common inspect shortcuts when packaged.
 * @param {import('electron').BrowserWindow} win
 */
function hardenWindow(win) {
  if (!win || !isProdPackaged()) return;

  win.webContents.on("devtools-opened", () => {
    try {
      win.webContents.closeDevTools();
    } catch {
      /* ignore */
    }
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const key = (input.key || "").toLowerCase();
    const combo =
      (input.control || input.meta) &&
      input.shift &&
      (key === "i" || key === "j" || key === "c");
    const f12 = key === "f12";
    if (combo || f12) {
      event.preventDefault();
    }
  });
}

/** Drop the default Electron app menu in release (removes View → Toggle DevTools). */
function hardenApplicationMenu() {
  if (!isProdPackaged()) return;
  try {
    Menu.setApplicationMenu(null);
  } catch {
    /* ignore */
  }
}

module.exports = {
  isProdPackaged,
  prodWebPreferences,
  hardenWindow,
  hardenApplicationMenu,
};
