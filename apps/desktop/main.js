"use strict";

/**
 * C.A.S.T.L.E. Electron shell — Windows desktop workstation.
 * Packaged install: bundled Python API + static UI; first-run disclaimer → keys → userData.
 * Installer / auto-update path is Windows-only (NSIS + GitHub Releases).
 * Phase 12: blocking disclaimer + hardware / Performance profile.
 */

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  shell,
  ipcMain,
  systemPreferences,
  screen,
} = require("electron");
const fs = require("fs");
const path = require("path");
const {
  startSidecars,
  stopSidecars,
  WEB_BASE,
  API_BASE,
  writeUserEnv,
  userEnvExists,
} = require("./sidecar");
const { setupAutoUpdater } = require("./updater");
const { createAudioMixer } = require("./audio");
const {
  isDisclaimerAccepted,
  acceptDisclaimer,
  loadDisclaimer,
} = require("./disclaimer");
const {
  applyEarlyGpuPolicy,
  detectAndResolve,
  loadPrefs: loadPerfPrefs,
  savePrefs: savePerfPrefs,
  sidecarEnvFromProfile,
} = require("./hardware");
const {
  prodWebPreferences,
  hardenWindow,
  hardenApplicationMenu,
  installDevToolsGuards,
} = require("./security");
const {
  registerShellScheme,
  installShellProtocol,
  shellPageUrl,
} = require("./shell-protocol");

// Before ready: privileged castle:// scheme (required when file:// fuse is off)
registerShellScheme();

const PRODUCT = "C.A.S.T.L.E.";

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
let quitting = false;
/** @type {{ enabled: boolean, check?: () => void, quitAndInstall?: Function } | null} */
let updaterHandle = null;
/** @type {ReturnType<typeof createAudioMixer> | null} */
let audioMixer = null;
/** @type {(value?: unknown) => void} */
let resolveFirstRun = () => {};
/** @type {(value?: unknown) => void} */
let resolveDisclaimer = () => {};
/** @type {Awaited<ReturnType<typeof detectAndResolve>> | null} */
let hardwareProfile = null;

function iconPath() {
  return path.join(__dirname, "assets", "icon.png");
}

/** Best-effort OS “reduce motion / sound” — never blocks boot. */
function osPrefersReducedSound() {
  try {
    if (process.platform === "darwin" && systemPreferences?.getAnimationSettings) {
      const s = systemPreferences.getAnimationSettings();
      if (s?.prefersReducedMotion) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function castleArgs() {
  return [`--castle-user-data=${app.getPath("userData")}`];
}

/** Size BrowserWindows from the primary work area (wide monitors + maximize). */
function workAreaBounds(fractionW, fractionH, minW, minH, maxW, maxH) {
  let wa = { width: 1920, height: 1080 };
  try {
    wa = screen.getPrimaryDisplay().workAreaSize;
  } catch {
    /* headless / early */
  }
  const width = Math.min(maxW, Math.max(minW, Math.floor(wa.width * fractionW)));
  const height = Math.min(maxH, Math.max(minH, Math.floor(wa.height * fractionH)));
  return { width, height };
}

/**
 * Load a first-run shell page via castle:// (asar-safe). Fallback: data: URL
 * so Accept UI still appears if the protocol handler misbehaves.
 * @param {import('electron').BrowserWindow} win
 * @param {"disclaimer.html"|"first-run.html"} page
 */
function loadShellPage(win, page) {
  const url = shellPageUrl(page);
  const fail = (reason) => {
    console.error(`[desktop] shell load failed (${page}):`, reason);
    try {
      const html = fs.readFileSync(path.join(__dirname, page), "utf8");
      void win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    } catch (err) {
      console.error(`[desktop] data: fallback failed (${page}):`, err?.message || err);
    }
  };

  win.webContents.once("did-fail-load", (_e, code, desc, validatedURL) => {
    if (String(validatedURL || "").startsWith("data:")) return;
    fail(`${code} ${desc}`);
  });

  void win.loadURL(url).catch((err) => fail(err?.message || err));
}

function createWindow(webUrl) {
  const icon = nativeImage.createFromPath(iconPath());
  const { width, height } = workAreaBounds(0.88, 0.88, 1100, 700, 2400, 1600);
  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 600,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    title: PRODUCT,
    backgroundColor: "#0A0A0C",
    icon,
    autoHideMenuBar: true,
    show: false,
    webPreferences: prodWebPreferences({
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: "persist:castle",
      additionalArguments: castleArgs(),
    }),
  });

  hardenWindow(mainWindow);
  mainWindow.setTitle(PRODUCT);
  mainWindow.loadURL(webUrl);

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    // Welcome once per cold start after shell is visible.
    // Short delay lets the hidden audio player finish loadURL + avoids
    // racing Chromium autoplay before the OS marks the app foreground.
    if (!osPrefersReducedSound()) {
      setTimeout(() => {
        try {
          void audioMixer?.playWelcomeIfEnabled?.()?.then((res) => {
            if (res && res.played === false) {
              console.warn("[audio] welcome skipped:", res.reason || "unknown");
            }
          });
        } catch {
          /* never block */
        }
      }, 350);
    }
  });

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
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createDisclaimerWindow() {
  const icon = nativeImage.createFromPath(iconPath());
  const { width, height } = workAreaBounds(0.42, 0.9, 640, 560, 1100, 1200);
  const win = new BrowserWindow({
    width,
    height,
    minWidth: 520,
    minHeight: 420,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    show: false,
    title: `${PRODUCT} — Disclaimer`,
    backgroundColor: "#0A0A0C",
    icon,
    autoHideMenuBar: true,
    webPreferences: prodWebPreferences({
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: castleArgs(),
    }),
  });
  hardenWindow(win);
  win.setTitle(`${PRODUCT} — Disclaimer`);
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) win.show();
  });
  loadShellPage(win, "disclaimer.html");
  return win;
}

function createFirstRunWindow() {
  const icon = nativeImage.createFromPath(iconPath());
  const { width, height } = workAreaBounds(0.42, 0.88, 640, 560, 1100, 1200);
  const win = new BrowserWindow({
    width,
    height,
    minWidth: 520,
    minHeight: 420,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    show: false,
    title: `${PRODUCT} — Setup`,
    backgroundColor: "#0A0A0C",
    icon,
    autoHideMenuBar: true,
    webPreferences: prodWebPreferences({
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: castleArgs(),
    }),
  });
  hardenWindow(win);
  win.setTitle(`${PRODUCT} — Setup`);
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) win.show();
  });
  loadShellPage(win, "first-run.html");
  return win;
}

function createTray(webUrl) {
  const icon = nativeImage.createFromPath(iconPath());
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip(PRODUCT);
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const items = [
    {
      label: `Open ${PRODUCT}`,
      click: () => {
        if (!mainWindow) createWindow(webUrl);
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
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.on("double-click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

function registerIpc() {
  ipcMain.handle("castle:accept-disclaimer", async () => {
    try {
      const payload = acceptDisclaimer(app.getPath("userData"));
      resolveDisclaimer(payload);
      return { ok: true, ...payload };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle("castle:disclaimer-status", async () => {
    try {
      return loadDisclaimer(app.getPath("userData"));
    } catch {
      return { accepted: false };
    }
  });

  ipcMain.handle("castle:save-first-run-env", async (_event, keys) => {
    try {
      const dest = writeUserEnv(app.getPath("userData"), keys || {});
      resolveFirstRun(dest);
      return { ok: true, path: dest };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle("castle:audio-play", async (_event, cue) => {
    try {
      return (await audioMixer?.play?.(cue)) || { played: false, reason: "no-mixer" };
    } catch (err) {
      return { played: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle("castle:audio-get-prefs", async () => {
    try {
      return audioMixer?.getPrefs?.() || null;
    } catch {
      return null;
    }
  });

  ipcMain.handle("castle:audio-set-prefs", async (_event, patch) => {
    try {
      return audioMixer?.setPrefs?.(patch) || null;
    } catch (err) {
      return { error: err?.message || String(err) };
    }
  });

  ipcMain.handle("castle:hardware-get", async () => {
    try {
      if (!hardwareProfile) {
        hardwareProfile = await detectAndResolve({
          app,
          userDataPath: app.getPath("userData"),
        });
      }
      return {
        prefs: loadPerfPrefs(app.getPath("userData")),
        profile: hardwareProfile,
      };
    } catch (err) {
      return { error: err?.message || String(err) };
    }
  });

  ipcMain.handle("castle:hardware-set-prefs", async (_event, patch) => {
    try {
      const prefs = savePerfPrefs(app.getPath("userData"), patch || {});
      hardwareProfile = await detectAndResolve({
        app,
        userDataPath: app.getPath("userData"),
      });
      // Fetch concurrency for already-running API updates on next cold start;
      // GPU accel policy also requires relaunch when mode flips Efficiency ↔ Max.
      return {
        prefs,
        profile: hardwareProfile,
        relaunchHint:
          "Graphics profile map/AIR budgets apply immediately. GPU acceleration policy applies fully on next launch; fetch concurrency for new API sessions.",
      };
    } catch (err) {
      return { error: err?.message || String(err) };
    }
  });
}

function waitForFirstRun() {
  return new Promise((resolve) => {
    resolveFirstRun = resolve;
  });
}

function waitForDisclaimer() {
  return new Promise((resolve) => {
    resolveDisclaimer = resolve;
  });
}

async function boot() {
  // userData path is available before ready; apply Efficiency GPU policy early
  const earlyUserData = app.getPath("userData");
  process.env.CASTLE_USER_DATA = earlyUserData;
  applyEarlyGpuPolicy({ app, userDataPath: earlyUserData });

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
  hardenApplicationMenu();
  installDevToolsGuards();
  installShellProtocol({ appRoot: __dirname });

  process.env.CASTLE_USER_DATA = app.getPath("userData");
  if (app.isPackaged) process.env.CASTLE_PACKAGED = "1";

  hardwareProfile = await detectAndResolve({
    app,
    userDataPath: process.env.CASTLE_USER_DATA,
  });
  const hwEnv = sidecarEnvFromProfile(hardwareProfile);
  Object.assign(process.env, hwEnv);
  console.log(
    `[hardware] mode=${hardwareProfile.mode} effective=${hardwareProfile.effective} ` +
      `gpu=${hardwareProfile.gpu.primary} nvidia=${hardwareProfile.gpu.hasNvidia} ` +
      `fetchConcurrency=${hardwareProfile.fetchConcurrency} hwAccel=${hardwareProfile.hardwareAcceleration}`,
  );

  audioMixer = createAudioMixer({
    userDataPath: process.env.CASTLE_USER_DATA,
    BrowserWindow,
  });
  registerIpc();

  console.log(`[desktop] ${PRODUCT}`);
  console.log(`[desktop] userData=${process.env.CASTLE_USER_DATA}`);

  // Phase 12: blocking first-install disclaimer before keys / shell
  if (!isDisclaimerAccepted(process.env.CASTLE_USER_DATA)) {
    const notice = createDisclaimerWindow();
    await waitForDisclaimer();
    if (!notice.isDestroyed()) notice.close();
  }

  // First run: collect keys into userData before sidecars start
  if (app.isPackaged && !userEnvExists(process.env.CASTLE_USER_DATA)) {
    const setup = createFirstRunWindow();
    await waitForFirstRun();
    if (!setup.isDestroyed()) setup.close();
  } else if (!app.isPackaged && !userEnvExists(process.env.CASTLE_USER_DATA)) {
    // Dev convenience: still prefer userData if present; else repo .env via sidecar
    console.log("[desktop] unpackaged — using repo/.env if present (no wizard)");
  }

  console.log(`[desktop] starting sidecars…`);
  const { webUrl } = await startSidecars({
    userDataPath: process.env.CASTLE_USER_DATA,
    isPackaged: app.isPackaged,
  });

  updaterHandle = setupAutoUpdater({
    getMainWindow: () => mainWindow,
    onUpdateDownloaded: () => {
      try {
        void audioMixer?.playUpdateReady?.();
      } catch {
        /* Phase 10 ding — never block */
      }
    },
  });

  createTray(webUrl);
  createWindow(webUrl);
}

app.on("before-quit", () => {
  quitting = true;
  try {
    audioMixer?.destroy?.();
  } catch {
    /* ignore */
  }
  stopSidecars();
});

app.on("window-all-closed", () => {});

boot().catch((err) => {
  console.error("[desktop] failed to start:", err?.message || err);
  stopSidecars();
  app.quit();
  process.exitCode = 1;
});
