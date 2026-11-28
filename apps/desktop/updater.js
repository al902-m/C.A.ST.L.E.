"use strict";

/**
 * Safe auto-update path via electron-updater (GitHub Releases).
 * Fail-safe: update errors never prevent boot; userData (.env, Chromium
 * localStorage for layouts / PORT) is outside the install tree and untouched.
 */

const { app, dialog, BrowserWindow } = require("electron");

/**
 * @param {{
 *   getMainWindow?: () => import('electron').BrowserWindow | null,
 *   onUpdateDownloaded?: () => void,
 * }} [opts]
 */
function setupAutoUpdater(opts = {}) {
  if (!app.isPackaged) {
    console.log("[updater] skipped (unpackaged / dev)");
    return { enabled: false };
  }

  /** @type {import('electron-updater').AppUpdater | null} */
  let autoUpdater = null;
  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch (err) {
    console.warn(
      "[updater] electron-updater unavailable — continuing without updates:",
      err?.message || err,
    );
    return { enabled: false };
  }

  if (!autoUpdater) return { enabled: false };

  const channel = (process.env.CASTLE_UPDATE_CHANNEL || "latest").trim() || "latest";
  try {
    autoUpdater.channel = channel;
  } catch {
    /* older electron-updater */
  }

  autoUpdater.autoDownload = process.env.CASTLE_UPDATE_AUTO_DOWNLOAD !== "0";
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  // Never block quit/boot on feed errors
  autoUpdater.forceDevUpdateConfig = false;

  const notify = (title, body) => {
    try {
      const win = opts.getMainWindow?.() || BrowserWindow.getFocusedWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send("castle-updater", { title, body });
      }
    } catch {
      /* ignore */
    }
    console.log(`[updater] ${title}${body ? ` — ${body}` : ""}`);
  };

  autoUpdater.on("checking-for-update", () => notify("Checking for updates"));
  autoUpdater.on("update-available", (info) => {
    notify("Update available", info?.version ? `v${info.version}` : channel);
  });
  autoUpdater.on("update-not-available", () => {
    notify("Up to date", channel);
  });
  autoUpdater.on("download-progress", (p) => {
    if (p?.percent != null && Math.floor(p.percent) % 25 === 0) {
      notify("Downloading update", `${Math.floor(p.percent)}%`);
    }
  });
  autoUpdater.on("update-downloaded", (info) => {
    try {
      opts.onUpdateDownloaded?.();
    } catch {
      /* Phase 10 ding — never block */
    }
    notify(
      "Update ready",
      info?.version
        ? `v${info.version} — installs on quit (userData / .env preserved)`
        : "Installs on quit (userData / .env preserved)",
    );
    // Optional prompt — never force restart mid-session (desk layouts stay live)
    if (process.env.CASTLE_UPDATE_PROMPT === "1") {
      dialog
        .showMessageBox({
          type: "info",
          title: "C.A.S.T.L.E. update",
          message: "Update downloaded. Restart now to apply?",
          detail:
            "Your .env secrets, dock layouts, and PORT notepad stay in userData and are not overwritten.",
          buttons: ["Restart now", "Later"],
          defaultId: 1,
          cancelId: 1,
        })
        .then(({ response }) => {
          if (response === 0) {
            try {
              autoUpdater.quitAndInstall(false, true);
            } catch (err) {
              console.warn("[updater] quitAndInstall failed (non-fatal):", err?.message || err);
            }
          }
        })
        .catch(() => {});
    }
  });

  autoUpdater.on("error", (err) => {
    // Fail-safe: log only — keep running current build
    console.warn("[updater] non-fatal error:", err?.message || err);
    notify("Update check failed", "Continuing with current version");
  });

  const runCheck = () => {
    autoUpdater.checkForUpdates().catch((err) => {
      console.warn("[updater] checkForUpdates rejected (non-fatal):", err?.message || err);
    });
  };

  // Delay so sidecars/UI boot first
  setTimeout(runCheck, 8_000);

  return {
    enabled: true,
    channel,
    check: runCheck,
    /** @param {boolean} [isSilent] */
    quitAndInstall: (isSilent = false) => {
      try {
        autoUpdater.quitAndInstall(isSilent, true);
      } catch (err) {
        console.warn("[updater] quitAndInstall failed:", err?.message || err);
      }
    },
  };
}

module.exports = { setupAutoUpdater };
