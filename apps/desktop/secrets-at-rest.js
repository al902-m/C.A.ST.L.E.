"use strict";

/**
 * Optional Windows DPAPI for userData `.env` secret values + ACL tighten.
 *
 * Dual-read: plaintext values always work; `dpapi:v1:<base64>` decrypts on
 * Windows CurrentUser scope. Encrypt-on-write is best-effort — failures fall
 * back to plaintext so existing installs never break. Never logs values.
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const DPAPI_PREFIX = "dpapi:v1:";

const SECRET_KEYS = new Set([
  "ALPACA_API_KEY",
  "ALPACA_API_SECRET",
  "FMP_API_KEY",
  "FINNHUB_API_KEY",
  "FRED_API_KEY",
  "AISSTREAM_API_KEY",
  "NASA_FIRMS_MAP_KEY",
  "CLOUDFLARE_API_TOKEN",
  "ACLED_EMAIL",
  "ACLED_PASSWORD",
  "UCDP_ACCESS_TOKEN",
  "TWELVEDATA_API_KEY",
  "OPENFIGI_API_KEY",
]);

function isDpapiBlob(val) {
  return typeof val === "string" && val.startsWith(DPAPI_PREFIX);
}

function _psProtect(plain) {
  const b64 = Buffer.from(String(plain), "utf8").toString("base64");
  const script = [
    "Add-Type -AssemblyName System.Security",
    `$b=[Convert]::FromBase64String('${b64}')`,
    "$p=[Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser')",
    "[Convert]::ToBase64String($p)",
  ].join("; ");
  const out = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true, timeout: 8000 },
  );
  return out.trim();
}

function _psUnprotect(protectedB64) {
  const script = [
    "Add-Type -AssemblyName System.Security",
    `$p=[Convert]::FromBase64String('${protectedB64.replace(/'/g, "")}')`,
    "$b=[Security.Cryptography.ProtectedData]::Unprotect($p,$null,'CurrentUser')",
    "[Convert]::ToBase64String($b)",
  ].join("; ");
  const out = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true, timeout: 8000 },
  );
  return Buffer.from(out.trim(), "base64").toString("utf8");
}

/**
 * Decrypt a single env value when marked; otherwise return as-is.
 * @param {string} val
 */
function maybeDecryptValue(val) {
  if (!isDpapiBlob(val)) return val;
  if (process.platform !== "win32") {
    console.warn("[secrets] dpapi blob present off-Windows — leaving encrypted");
    return "";
  }
  try {
    const protectedB64 = val.slice(DPAPI_PREFIX.length);
    return _psUnprotect(protectedB64);
  } catch (err) {
    console.warn("[secrets] dpapi decrypt failed — treating as missing:", err?.message || err);
    return "";
  }
}

/**
 * Best-effort encrypt for secret keys on Windows. Returns plaintext on failure.
 * @param {string} key
 * @param {string} val
 */
function maybeEncryptValue(key, val) {
  if (!val || !SECRET_KEYS.has(key)) return val;
  if (process.platform !== "win32") return val;
  if (isDpapiBlob(val)) return val;
  // Opt-out for support / migration: CASTLE_DPAPI=0 keeps plaintext writes
  if (process.env.CASTLE_DPAPI === "0") return val;
  try {
    const protectedB64 = _psProtect(val);
    if (!protectedB64) return val;
    return DPAPI_PREFIX + protectedB64;
  } catch (err) {
    console.warn("[secrets] dpapi encrypt failed — writing plaintext:", err?.message || err);
    return val;
  }
}

/**
 * Restrict ACL on userData `.env` to the current Windows user (icacls).
 * Best-effort; never throws into the first-run path.
 * @param {string} filePath
 */
function hardenEnvAcl(filePath) {
  if (process.platform !== "win32" || !filePath) return;
  try {
    if (!fs.existsSync(filePath)) return;
    const user = process.env.USERNAME || process.env.USER || "";
    if (!user) return;
    // Inheritance disable + grant current user full + remove Everyone/Users if present
    execFileSync(
      "icacls",
      [filePath, "/inheritance:r", "/grant:r", `${user}:(F)`],
      { encoding: "utf8", windowsHide: true, timeout: 5000 },
    );
  } catch (err) {
    console.warn("[secrets] icacls harden skipped:", err?.message || err);
  }
}

/**
 * Map parsed env object through dual-read decrypt (once at sidecar boot).
 * @param {Record<string, string>} envMap
 */
function decryptEnvMap(envMap) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(envMap || {})) {
    out[k] = maybeDecryptValue(v);
  }
  return out;
}

module.exports = {
  DPAPI_PREFIX,
  SECRET_KEYS,
  isDpapiBlob,
  maybeDecryptValue,
  maybeEncryptValue,
  hardenEnvAcl,
  decryptEnvMap,
};
