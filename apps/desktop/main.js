"use strict";

/**
 * C.A.S.T.L.E. Electron shell — window + tray titled "C.A.S.T.L.E."
 * Loads the local Next.js UI; FastAPI runs as a sibling child process.
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, shell } = require("electron");
const path = require("path");
const { startSidecars, stopSidecars, WEB_BASE, API_BASE } = require("./sidecar");

const PRODUCT = "C.A.S.T.L.E.";

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
let quitting = false;

function iconPath() {
  return path.join(__dirname, "assets", "icon.png");
}

function createWindow(webUrl) {
  const icon = nativeImage.createFromPath(iconPath());
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: PRODUCT,
    backgroundColor: "#0A0A0C",
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setTitle(PRODUCT);
  mainWindow.loadURL(webUrl);

  mainWindow.webContents.on("page-title-updated", (event) => {
    event.preventDefault();
    mainWindow?.setTitle(PRODUCT);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("close", (event) => {
    if (!quitting && process.platform !== "darwin") {
      // Keep workstation alive in tray on Windows/Linux
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(iconPath());
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip(PRODUCT);
  const menu = Menu.buildFromTemplate([
    {
      label: `Open ${PRODUCT}`,
      click: () => {
        if (!mainWindow) createWindow(WEB_BASE);
        else {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: "API docs",
      click: () => shell.openExternal(`${API_BASE}/docs`),
    },
    { type: "separator" },
    {
      label: `Quit ${PRODUCT}`,
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("double-click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

async function boot() {
  // Single-instance lock — personal workstation, one shell
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  await app.whenReady();
  app.setName(PRODUCT);

  console.log(`[desktop] ${PRODUCT} starting sidecars…`);
  const { webUrl } = await startSidecars();
  createTray();
  createWindow(webUrl);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(webUrl);
    else mainWindow?.show();
  });
}

app.on("before-quit", () => {
  quitting = true;
  stopSidecars();
});

app.on("window-all-closed", () => {
  // Persist via tray on Win/Linux; macOS stays until Quit
  if (process.platform === "darwin") return;
});

boot().catch((err) => {
  console.error("[desktop] failed to start:", err?.message || err);
  stopSidecars();
  app.quit();
  process.exitCode = 1;
});
