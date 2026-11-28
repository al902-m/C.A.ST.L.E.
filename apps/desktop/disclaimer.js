"use strict";

/**
 * Phase 12 — first-install institutional disclaimer.
 * Acceptance lives in Electron userData (survives NSIS updates).
 */

const fs = require("fs");
const path = require("path");

/** Bump when legal/institutional wording materially changes (re-prompt once). */
const DISCLAIMER_VERSION = 1;

/**
 * @param {string} userDataPath
 */
function disclaimerPath(userDataPath) {
  return path.join(userDataPath || "", "disclaimer.json");
}

/**
 * @param {string} userDataPath
 * @returns {{ accepted: boolean, acceptedAt?: string, version?: number }}
 */
function loadDisclaimer(userDataPath) {
  const p = disclaimerPath(userDataPath);
  try {
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, "utf8"));
      return {
        accepted: Boolean(raw?.accepted) && Number(raw?.version) === DISCLAIMER_VERSION,
        acceptedAt: typeof raw?.acceptedAt === "string" ? raw.acceptedAt : undefined,
        version: typeof raw?.version === "number" ? raw.version : undefined,
      };
    }
  } catch {
    /* ignore corrupt */
  }
  return { accepted: false };
}

/**
 * @param {string} userDataPath
 */
function isDisclaimerAccepted(userDataPath) {
  return loadDisclaimer(userDataPath).accepted === true;
}

/**
 * @param {string} userDataPath
 */
function acceptDisclaimer(userDataPath) {
  if (!userDataPath) throw new Error("userDataPath required");
  const payload = {
    accepted: true,
    version: DISCLAIMER_VERSION,
    acceptedAt: new Date().toISOString(),
    product: "C.A.S.T.L.E.",
  };
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.writeFileSync(disclaimerPath(userDataPath), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

module.exports = {
  DISCLAIMER_VERSION,
  disclaimerPath,
  loadDisclaimer,
  isDisclaimerAccepted,
  acceptDisclaimer,
};
