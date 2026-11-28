"use strict";

/**
 * Flip Electron fuses after pack (electron-builder 25 has no electronFuses schema).
 * EnableEmbeddedAsarIntegrityValidation needs electron-builder ≥26 to embed asar
 * integrity hashes — skipped here; asar pack + OnlyLoadAppFromAsar still apply.
 * Honest: raises the bar, not military-grade.
 */

const path = require("path");
const { flipFuses, FuseVersion, FuseV1Options } = require("@electron/fuses");

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  if (platform !== "win32") {
    console.log("[after-pack-fuses] skip — Windows-only desktop target");
    return;
  }

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const electronBinary = path.join(context.appOutDir, exeName);
  console.log(`[after-pack-fuses] flipping fuses on ${electronBinary}`);

  await flipFuses(electronBinary, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: false,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    // Needs electron-builder ≥26 asar integrity embedding — leave off on 25.x
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    // Keep false: shell HTML loads via castle:// (shell-protocol.js), not file://.
    // Enabling this would widen file:// privileges; disabling without a custom
    // protocol blanks loadFile() pages from app.asar (v0.12.0 disclaimer bug).
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  });

  console.log("[after-pack-fuses] done");
};
