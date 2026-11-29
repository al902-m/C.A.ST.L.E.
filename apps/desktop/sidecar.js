"use strict";

/**
 * Start / stop local FastAPI + UI for the desktop shell.
 *
 * Packaged (Windows installer): bundled Python + static Next export under
 * process.resourcesPath — no repo clone / no system Node or Python required.
 * Dev: monorepo checkout with Node + Python as before.
 *
 * Secrets: userData `.env` only (never packaged, never logged).
 */

const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");
const {
  resolveCastleRoot,
  resolveEnvFile,
  resolveEnvFileCandidates,
  writeCastleRootMarker,
} = require("./paths");
const {
  decryptEnvMap,
  maybeEncryptValue,
  hardenEnvAcl,
  SECRET_KEYS,
} = require("./secrets-at-rest");
const { staticSecurityHeaders } = require("./security");

/** @type {string | null} */
let runtimeEnvPath = null;

const API_PORT = Number(process.env.API_PORT || process.env.CASTLE_API_PORT || 8000);
const WEB_PORT = Number(process.env.CASTLE_WEB_PORT || 3000);
const API_BASE = process.env.CASTLE_API_URL || `http://127.0.0.1:${API_PORT}`;
const WEB_BASE = process.env.CASTLE_WEB_URL || `http://127.0.0.1:${WEB_PORT}`;

/** @type {string} */
let ROOT = resolveCastleRoot({
  isPackaged: process.env.CASTLE_PACKAGED === "1",
  userDataPath: process.env.CASTLE_USER_DATA || "",
  execPath: process.execPath,
});

/** @type {import('child_process').ChildProcess[]} */
const children = [];
let shuttingDown = false;

function resourcesRoot() {
  // Electron sets process.resourcesPath when packaged
  if (process.resourcesPath && process.env.CASTLE_PACKAGED === "1") {
    return process.resourcesPath;
  }
  return "";
}

function isBundledInstall() {
  const res = resourcesRoot();
  if (!res) return false;
  return (
    fs.existsSync(path.join(res, "python", "python.exe")) &&
    fs.existsSync(path.join(res, "api", "app")) &&
    fs.existsSync(path.join(res, "web", "index.html"))
  );
}

function parseEnvFile(filePath) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  const text = fs.readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  // Dual-read: decrypt dpapi:v1: blobs; plaintext unchanged
  return decryptEnvMap(out);
}

function loadMergedEnvFromFiles() {
  const userData = process.env.CASTLE_USER_DATA || "";
  const candidates = resolveEnvFileCandidates({
    userDataPath: userData,
    castleRoot: ROOT,
  });
  /** @type {Record<string, string>} */
  const merged = {};
  for (const file of [...candidates].reverse()) {
    if (!fs.existsSync(file)) continue;
    Object.assign(merged, parseEnvFile(file));
  }
  const preferred = resolveEnvFile({ userDataPath: userData, castleRoot: ROOT });
  if (fs.existsSync(preferred)) {
    console.log(`[desktop] secrets file: ${preferred} (SET keys only; values never logged)`);
  } else {
    console.log(`[desktop] no .env yet — first-run wizard should create ${preferred}`);
  }
  return merged;
}

/**
 * @param {{ bundled?: boolean }} [opts]
 */
function buildChildEnv(opts = {}) {
  const fromFile = loadMergedEnvFromFiles();
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env };
  for (const [key, val] of Object.entries(fromFile)) {
    if (env[key] == null || env[key] === "") env[key] = val;
  }
  // Cloud Secret name `cloudflare` → CLOUDFLARE_API_TOKEN (same as sync-env script)
  if (
    (!env.CLOUDFLARE_API_TOKEN || env.CLOUDFLARE_API_TOKEN === "") &&
    env.cloudflare
  ) {
    env.CLOUDFLARE_API_TOKEN = env.cloudflare;
  }

  const userData = process.env.CASTLE_USER_DATA || "";
  // Materialize a decrypted runtime env for the Python sidecar so pydantic
  // never reads dpapi: blobs from the durable userData/.env (dual-read path).
  const durableEnv = resolveEnvFile({ userDataPath: userData, castleRoot: ROOT });
  const runtimeDir = userData || ROOT;
  try {
    fs.mkdirSync(runtimeDir, { recursive: true });
    const runtime = path.join(runtimeDir, ".env.castle-runtime");
    const lines = [
      "# Runtime materialization — decrypted for sidecar; durable secrets stay in .env",
      `# Generated ${new Date().toISOString()}`,
      "",
    ];
    for (const [key, val] of Object.entries(fromFile)) {
      lines.push(`${key}=${val != null ? String(val) : ""}`);
    }
    // Also mirror process-injected secrets not present in the file map
    for (const key of SECRET_KEYS) {
      if (fromFile[key] != null) continue;
      const v = env[key];
      if (v != null && String(v) !== "") lines.push(`${key}=${v}`);
    }
    lines.push("");
    fs.writeFileSync(runtime, lines.join("\n"), { encoding: "utf8", mode: 0o600 });
    hardenEnvAcl(runtime);
    runtimeEnvPath = runtime;
    env.CASTLE_ENV_FILE = runtime;
  } catch (err) {
    console.warn(
      "[desktop] runtime env materialize failed — using durable file:",
      err?.message || err,
    );
    env.CASTLE_ENV_FILE = durableEnv;
    runtimeEnvPath = null;
  }
  if (process.env.CASTLE_PACKAGED === "1" || opts.bundled) {
    env.CASTLE_PACKAGED = "1";
    env.CASTLE_ENFORCE_LOOPBACK = env.CASTLE_ENFORCE_LOOPBACK || "1";
  }

  const cacheDefault = opts.bundled
    ? path.join(userData || ROOT, "cache", "castle.db")
    : path.join(ROOT, "data", "cache", "castle.db");
  if (!env.CACHE_DB_PATH || String(env.CACHE_DB_PATH).startsWith("/data/")) {
    env.CACHE_DB_PATH = cacheDefault;
  }
  try {
    fs.mkdirSync(path.dirname(env.CACHE_DB_PATH), { recursive: true });
  } catch {
    /* ignore */
  }

  env.CORS_ORIGINS =
    env.CORS_ORIGINS ||
    `http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}`;
  env.NEXT_PUBLIC_API_URL = env.NEXT_PUBLIC_API_URL || API_BASE;
  env.API_HOST = "127.0.0.1";
  env.API_PORT = String(API_PORT);

  if (opts.bundled) {
    const res = resourcesRoot();
    env.PYTHONPATH = [path.join(res, "api"), env.PYTHONPATH].filter(Boolean).join(path.delimiter);
  } else {
    env.PYTHONPATH = [path.join(ROOT, "apps", "api"), env.PYTHONPATH]
      .filter(Boolean)
      .join(path.delimiter);
    const home = env.HOME || env.USERPROFILE || "";
    if (home) {
      const userBin =
        process.platform === "win32"
          ? path.join(home, "AppData", "Roaming", "Python", "Scripts")
          : path.join(home, ".local", "bin");
      env.PATH = [userBin, env.PATH || process.env.PATH || ""].join(path.delimiter);
    }
  }
  return env;
}

function waitForHttp(url, { timeoutMs = 120_000, intervalMs = 500 } = {}) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (shuttingDown) {
        reject(new Error("shutdown"));
        return;
      }
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on("error", retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Timeout waiting for ${url}`));
        return;
      }
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

function spawnLogged(command, args, opts) {
  const child = spawn(command, args, {
    cwd: opts.cwd || ROOT,
    env: opts.env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    shell: opts.shell === true,
    detached: process.platform !== "win32",
  });
  const tag = opts.tag || command;
  const forward = (buf, stream) => {
    const text = buf.toString();
    const safe = text.replace(
      /\b([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD)\s*[=:]\s*)\S+/gi,
      "$1***",
    );
    stream.write(`[${tag}] ${safe}`);
  };
  child.stdout?.on("data", (d) => forward(d, process.stdout));
  child.stderr?.on("data", (d) => forward(d, process.stderr));
  child.on("exit", (code, signal) => {
    if (!shuttingDown) {
      console.error(`[${tag}] exited code=${code} signal=${signal || ""}`);
    }
  });
  children.push(child);
  return child;
}

function runOnce(command, args, env, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: cwd || ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      shell: process.platform === "win32",
    });
    let err = "";
    child.stderr?.on("data", (d) => {
      err += d.toString();
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} → ${code}\n${err.slice(0, 400)}`));
    });
  });
}

function resolveDevPython(env) {
  const venvUnix = path.join(ROOT, ".venv", "bin", "python");
  const venvWin = path.join(ROOT, ".venv", "Scripts", "python.exe");
  if (process.platform === "win32" && fs.existsSync(venvWin)) return venvWin;
  if (fs.existsSync(venvUnix)) return venvUnix;
  return process.platform === "win32" ? "python" : "python3";
}

function venvPythonExists() {
  const venvUnix = path.join(ROOT, ".venv", "bin", "python");
  const venvWin = path.join(ROOT, ".venv", "Scripts", "python.exe");
  return (
    (process.platform === "win32" && fs.existsSync(venvWin)) ||
    fs.existsSync(venvUnix)
  );
}

async function ensureApiDepsDev(env) {
  const systemPy = process.platform === "win32" ? "python" : "python3";
  if (!venvPythonExists()) {
    console.log("[desktop] creating Python venv…");
    try {
      await runOnce(systemPy, ["-m", "venv", ".venv"], env);
    } catch (err) {
      console.warn(
        "[desktop] venv unavailable — falling back to user/site packages:",
        err?.message?.split("\n")[0] || err,
      );
      try {
        fs.rmSync(path.join(ROOT, ".venv"), { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
  const pipPy = resolveDevPython(env);
  console.log("[desktop] ensuring API requirements…");
  try {
    await runOnce(pipPy, ["-m", "pip", "install", "-q", "-r", "apps/api/requirements.txt"], env);
  } catch {
    console.warn("[desktop] pip install (venv) failed — trying --user");
    await runOnce(
      systemPy,
      ["-m", "pip", "install", "--user", "-q", "-r", "apps/api/requirements.txt"],
      env,
    );
    return systemPy;
  }
  return pipPy;
}

/** @type {import('http').Server | null} */
let staticServerHandle = null;

function startStaticServerInProcess(webDir, port) {
  const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".map": "application/json",
    ".txt": "text/plain; charset=utf-8",
  };
  const root = path.resolve(webDir);
  const secHeaders = staticSecurityHeaders();
  const server = http.createServer((req, res) => {
    const decoded = decodeURIComponent((req.url || "/").split("?")[0]);
    const cleaned = decoded.replace(/^\/+/, "");
    let filePath = path.normalize(path.join(root, cleaned));
    if (!filePath.startsWith(root)) {
      res.writeHead(403, secHeaders);
      res.end("Forbidden");
      return;
    }
    try {
      const st = fs.statSync(filePath);
      if (st.isDirectory()) filePath = path.join(filePath, "index.html");
    } catch {
      /* missing */
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const index = path.join(root, "index.html");
      if (fs.existsSync(index)) {
        res.writeHead(200, {
          "Content-Type": TYPES[".html"],
          ...secHeaders,
        });
        res.end(fs.readFileSync(index));
        return;
      }
      res.writeHead(404, secHeaders);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": TYPES[ext] || "application/octet-stream",
      ...secHeaders,
    });
    res.end(fs.readFileSync(filePath));
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      console.log(`[static] serving ${root} at http://127.0.0.1:${port}`);
      staticServerHandle = server;
      resolve(server);
    });
  });
}

async function startBundledSidecars(env) {
  const res = resourcesRoot();
  const py = path.join(res, "python", "python.exe");
  const apiDir = path.join(res, "api");
  const webDir = path.join(res, "web");

  if (!fs.existsSync(py)) {
    throw new Error(`Bundled python missing at ${py}`);
  }
  if (!fs.existsSync(path.join(webDir, "index.html"))) {
    throw new Error(`Bundled UI missing at ${webDir}`);
  }

  console.log(`[desktop] bundled mode — resources=${res}`);
  console.log(`[desktop] starting API on ${API_BASE}`);
  spawnLogged(
    py,
    [
      "-m",
      "uvicorn",
      "app.main:app",
      "--app-dir",
      apiDir,
      "--host",
      "127.0.0.1",
      "--port",
      String(API_PORT),
    ],
    { env, tag: "api", cwd: apiDir },
  );

  // In-process static server (avoids asar + ELECTRON_RUN_AS_NODE edge cases)
  console.log(`[desktop] starting static UI on ${WEB_BASE}`);
  await startStaticServerInProcess(webDir, WEB_PORT);

  await waitForHttp(`${API_BASE}/health`);
  await waitForHttp(WEB_BASE);
  console.log(`[desktop] bundled sidecars ready → UI ${WEB_BASE} · API ${API_BASE}`);
  return { webUrl: WEB_BASE, apiUrl: API_BASE, env, root: res, bundled: true };
}
async function startDevSidecars(env) {
  const python = await ensureApiDepsDev(env);
  console.log(`[desktop] starting API on ${API_BASE}`);
  spawnLogged(
    python,
    [
      "-m",
      "uvicorn",
      "app.main:app",
      "--app-dir",
      path.join(ROOT, "apps", "api"),
      "--host",
      "127.0.0.1",
      "--port",
      String(API_PORT),
    ],
    { env, tag: "api" },
  );

  const hasProdBuild = fs.existsSync(path.join(ROOT, "apps", "web", ".next", "BUILD_ID"));
  const webScript = hasProdBuild ? "start" : "dev";
  console.log(
    webScript === "dev"
      ? "[desktop] Next.js production build not found — using next dev"
      : "[desktop] starting Next.js (production)",
  );
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  spawnLogged(npmCmd, ["run", webScript, "--workspace=@castle/web"], {
    env,
    tag: "web",
    shell: process.platform === "win32",
  });

  await waitForHttp(`${API_BASE}/health`);
  await waitForHttp(WEB_BASE);
  console.log(`[desktop] sidecars ready → UI ${WEB_BASE} · API ${API_BASE}`);
  return { webUrl: WEB_BASE, apiUrl: API_BASE, env, root: ROOT, bundled: false };
}

/**
 * @param {{ userDataPath?: string, isPackaged?: boolean }} [opts]
 */
async function startSidecars(opts = {}) {
  if (opts.userDataPath) process.env.CASTLE_USER_DATA = opts.userDataPath;
  if (opts.isPackaged) process.env.CASTLE_PACKAGED = "1";

  ROOT = resolveCastleRoot({
    isPackaged: opts.isPackaged || process.env.CASTLE_PACKAGED === "1",
    userDataPath: process.env.CASTLE_USER_DATA || "",
    execPath: process.execPath,
  });

  const bundled = isBundledInstall();
  if (!bundled) {
    const apiMain = path.join(ROOT, "apps", "api");
    if (!fs.existsSync(apiMain)) {
      throw new Error(
        `Dev mode: CASTLE_ROOT invalid (${ROOT}). Packaged installs should include bundled sidecars.`,
      );
    }
    if (opts.userDataPath) writeCastleRootMarker(opts.userDataPath, ROOT);
    console.log(`[desktop] CASTLE_ROOT=${ROOT} (dev)`);
  }

  const env = buildChildEnv({ bundled });
  if (bundled) return startBundledSidecars(env);
  return startDevSidecars(env);
}

function stopSidecars() {
  shuttingDown = true;
  if (runtimeEnvPath) {
    try {
      fs.unlinkSync(runtimeEnvPath);
    } catch {
      /* ignore */
    }
    runtimeEnvPath = null;
  }
  if (staticServerHandle) {
    try {
      staticServerHandle.close();
    } catch {
      /* ignore */
    }
    staticServerHandle = null;
  }
  for (const child of children.splice(0)) {
    if (!child.killed && child.pid) {
      try {
        if (process.platform === "win32") {
          spawn("taskkill", ["/pid", String(child.pid), "/f", "/t"], {
            stdio: "ignore",
            windowsHide: true,
          });
        } else {
          try {
            process.kill(-child.pid, "SIGTERM");
          } catch {
            child.kill("SIGTERM");
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Write first-run secrets to userData/.env (never logs values).
 * @param {string} userDataPath
 * @param {Record<string, string>} keys
 */
function writeUserEnv(userDataPath, keys) {
  if (!userDataPath) throw new Error("userDataPath required");
  fs.mkdirSync(userDataPath, { recursive: true });
  const dest = path.join(userDataPath, ".env");
  const lines = [
    "# C.A.S.T.L.E. user secrets — local only; never commit",
    `# Written by first-run wizard ${new Date().toISOString()}`,
    "",
  ];
  const order = [
    "ALPACA_API_KEY",
    "ALPACA_API_SECRET",
    "FMP_API_KEY",
    "FINNHUB_API_KEY",
    "FRED_API_KEY",
    "SEC_USER_AGENT",
    "AISSTREAM_API_KEY",
    "NASA_FIRMS_MAP_KEY",
    "CLOUDFLARE_API_TOKEN",
    "ACLED_EMAIL",
    "ACLED_PASSWORD",
    "UCDP_ACCESS_TOKEN",
    "TWELVEDATA_API_KEY",
    "OPENFIGI_API_KEY",
  ];
  const seen = new Set();
  for (const key of order) {
    seen.add(key);
    const raw = keys[key] != null ? String(keys[key]) : "";
    const val = raw ? maybeEncryptValue(key, raw) : "";
    lines.push(`${key}=${val}`);
  }
  for (const [key, val] of Object.entries(keys)) {
    if (seen.has(key)) continue;
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue;
    const raw = val != null ? String(val) : "";
    lines.push(`${key}=${raw ? maybeEncryptValue(key, raw) : ""}`);
  }
  lines.push("");
  lines.push(`CACHE_DB_PATH=${path.join(userDataPath, "cache", "castle.db")}`);
  lines.push("API_HOST=127.0.0.1");
  lines.push(`API_PORT=${API_PORT}`);
  lines.push(
    `CORS_ORIGINS=http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}`,
  );
  lines.push(`NEXT_PUBLIC_API_URL=${API_BASE}`);
  lines.push("");
  fs.writeFileSync(dest, lines.join("\n"), { encoding: "utf8", mode: 0o600 });
  hardenEnvAcl(dest);
  return dest;
}

function userEnvExists(userDataPath) {
  if (!userDataPath) return false;
  return fs.existsSync(path.join(userDataPath, ".env"));
}

module.exports = {
  get ROOT() {
    return ROOT;
  },
  API_BASE,
  WEB_BASE,
  startSidecars,
  stopSidecars,
  parseEnvFile,
  resolveEnvFile,
  writeUserEnv,
  userEnvExists,
  isBundledInstall,
};
