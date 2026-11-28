"use strict";

/**
 * Resolve monorepo root + secret/.env locations for packaged and unpackaged runs.
 * User secrets and layouts live under Electron userData — never inside the install tree —
 * so NSIS / auto-updates cannot overwrite them.
 */

const fs = require("fs");
const path = require("path");

const PRODUCT_SLUG = "castle-workstation";

/**
 * @param {{ isPackaged?: boolean, userDataPath?: string, execPath?: string }} [opts]
 */
function resolveCastleRoot(opts = {}) {
  const fromEnv = (process.env.CASTLE_ROOT || "").trim();
  if (fromEnv && fs.existsSync(fromEnv)) return path.resolve(fromEnv);

  const userData = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  if (userData) {
    const marker = path.join(userData, "castle-root.txt");
    if (fs.existsSync(marker)) {
      try {
        const pointed = fs.readFileSync(marker, "utf8").trim();
        if (pointed && fs.existsSync(pointed)) return path.resolve(pointed);
      } catch {
        /* ignore */
      }
    }
  }

  // Dev / repo checkout: apps/desktop → repo root
  const unpackagedRoot = path.resolve(__dirname, "../..");
  if (
    !opts.isPackaged &&
    fs.existsSync(path.join(unpackagedRoot, "apps", "api")) &&
    fs.existsSync(path.join(unpackagedRoot, "package.json"))
  ) {
    return unpackagedRoot;
  }

  // Packaged: optional sibling checkout next to the install (portable / zip layouts)
  const execDir = path.dirname(opts.execPath || process.execPath);
  const candidates = [
    path.resolve(execDir, "..", "..", ".."), // resources/app.asar → often far from repo
    path.resolve(execDir, ".."),
    process.cwd(),
  ];
  for (const c of candidates) {
    if (
      fs.existsSync(path.join(c, "apps", "api")) &&
      fs.existsSync(path.join(c, "package.json"))
    ) {
      return c;
    }
  }

  return unpackagedRoot;
}

/**
 * Prefer userData `.env` (survives installers/updates), then repo-root `.env`.
 * Never reads secrets from the packaged app Resources tree.
 * @param {{ userDataPath?: string, castleRoot?: string }} [opts]
 * @returns {string[]} existing env file paths, highest priority first
 */
function resolveEnvFileCandidates(opts = {}) {
  const userData = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  const root = opts.castleRoot || resolveCastleRoot({ userDataPath: userData });
  const fromEnv = (process.env.CASTLE_ENV_FILE || "").trim();
  /** @type {string[]} */
  const list = [];
  if (fromEnv) list.push(path.resolve(fromEnv));
  if (userData) list.push(path.join(userData, ".env"));
  list.push(path.join(root, ".env"));
  return [...new Set(list)];
}

/**
 * First existing env file, or the preferred create path (userData when available).
 * @param {{ userDataPath?: string, castleRoot?: string }} [opts]
 */
function resolveEnvFile(opts = {}) {
  const candidates = resolveEnvFileCandidates(opts);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  const userData = opts.userDataPath || process.env.CASTLE_USER_DATA || "";
  if (userData) return path.join(userData, ".env");
  const root = opts.castleRoot || resolveCastleRoot({ userDataPath: userData });
  return path.join(root, ".env");
}

/**
 * Persist CASTLE_ROOT for subsequent launches (packaged installs).
 * @param {string} userDataPath
 * @param {string} castleRoot
 */
function writeCastleRootMarker(userDataPath, castleRoot) {
  if (!userDataPath || !castleRoot) return;
  try {
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(path.join(userDataPath, "castle-root.txt"), `${castleRoot}\n`, "utf8");
  } catch {
    /* ignore */
  }
}

module.exports = {
  PRODUCT_SLUG,
  resolveCastleRoot,
  resolveEnvFile,
  resolveEnvFileCandidates,
  writeCastleRootMarker,
};
