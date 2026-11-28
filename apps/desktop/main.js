"use strict";

/**
 * C.A.S.T.L.E. Electron shell — Windows desktop workstation.
 * Window + tray titled "C.A.S.T.L.E."; loads local Next.js; FastAPI sibling process.
 * Installer / auto-update path is Windows-only (NSIS + GitHub Releases).
 */

const { app, BrowserWindow, Tray, Menu, nativeImage, shell } = require("electron");
const path = require("path");
const { startSidecars, stopSidecars, WEB_BASE, API_BASE } = require("./sidecar");
const { setupAutoUpdater } = require("./updater");

const PRODUCT = "C.A.S.T.L.E.";

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
let quitting = false;
/** @type {{ enabled: boolean, check?: () => void, quitAndInstall?: Function } | null} */
let updaterHandle = null;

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
      // Partition stays under Electron userData → layouts / PORT localStorage survive updates
      partition: "persist:castle",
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
    if (!quitting) {
      // Keep workstation alive in tray on Windows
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
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const items = [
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
  ];
  if (updaterHandle?.enabled && updaterHandle.check) {
    items.push({
      label: "Check for updates",
      click: () => updaterHandle?.check?.(),
    });
  }
  items.push(
    { type: "separator" },
    {
      label: `Quit ${PRODUCT}`,
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  );
  const menu = Menu.buildFromTemplate(items);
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

  // userData holds .env + Chromium localStorage — never overwritten by NSIS updates
  process.env.CASTLE_USER_DATA = app.getPath("userData");
  if (app.isPackaged) process.env.CASTLE_PACKAGED = "1";

  console.log(`[desktop] ${PRODUCT} starting sidecars…`);
  console.log(`[desktop] userData=${process.env.CASTLE_USER_DATA}`);
  const { webUrl } = await startSidecars({
    userDataPath: process.env.CASTLE_USER_DATA,
    isPackaged: app.isPackaged,
  });

  updaterHandle = setupAutoUpdater({
    getMainWindow: () => mainWindow,
  });

  createTray();
  createWindow(webUrl);
}

app.on("before-quit", () => {
  quitting = true;
  stopSidecars();
});

app.on("window-all-closed", () => {
  // Persist via tray; Quit from tray menu exits
});

boot().catch((err) => {
  console.error("[desktop] failed to start:", err?.message || err);
  stopSidecars();
  app.quit();
  process.exitCode = 1;
});
