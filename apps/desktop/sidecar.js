"use strict";

/**
 * Start / stop local FastAPI + Next.js as child processes for the desktop shell.
 * Secrets: loads `.env` from userData (preferred) or repo root into child env only —
 * never logs values, never packages secrets into the installer.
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
  return out;
}

function loadMergedEnvFromFiles() {
  const userData = process.env.CASTLE_USER_DATA || "";
  const candidates = resolveEnvFileCandidates({
    userDataPath: userData,
    castleRoot: ROOT,
  });
  /** @type {Record<string, string>} */
  const merged = {};
  // Lowest priority first so higher-priority files win
  for (const file of [...candidates].reverse()) {
    if (!fs.existsSync(file)) continue;
    Object.assign(merged, parseEnvFile(file));
  }
  const preferred = resolveEnvFile({ userDataPath: userData, castleRoot: ROOT });
  if (fs.existsSync(preferred)) {
    console.log(`[desktop] secrets file: ${preferred} (SET keys only; values never logged)`);
  } else {
    console.log(
      `[desktop] no .env yet (looked userData then repo). Copy .env.example → ${preferred}`,
    );
  }
  return merged;
}

function buildChildEnv() {
  const fromFile = loadMergedEnvFromFiles();
  // File fills gaps; process/host env wins (Cloud Agent secrets). Never print values.
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env };
  for (const [key, val] of Object.entries(fromFile)) {
    if (env[key] == null || env[key] === "") env[key] = val;
  }
  const cacheDefault = path.join(ROOT, "data", "cache", "castle.db");
  if (!env.CACHE_DB_PATH || String(env.CACHE_DB_PATH).startsWith("/data/")) {
    env.CACHE_DB_PATH = cacheDefault;
  }
  env.CORS_ORIGINS =
    env.CORS_ORIGINS ||
    `http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}`;
  env.NEXT_PUBLIC_API_URL = env.NEXT_PUBLIC_API_URL || API_BASE;
  env.API_HOST = env.API_HOST || "127.0.0.1";
  env.API_PORT = String(API_PORT);
  env.PYTHONPATH = [path.join(ROOT, "apps", "api"), env.PYTHONPATH]
    .filter(Boolean)
    .join(path.delimiter);
  // User-site scripts (uvicorn) when venv is unavailable
  const home = env.HOME || env.USERPROFILE || "";
  if (home) {
    const userBin =
      process.platform === "win32"
        ? path.join(home, "AppData", "Roaming", "Python", "Scripts")
        : path.join(home, ".local", "bin");
    env.PATH = [userBin, env.PATH || process.env.PATH || ""].join(path.delimiter);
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

function resolvePython(env) {
  const venvUnix = path.join(ROOT, ".venv", "bin", "python");
  const venvWin = path.join(ROOT, ".venv", "Scripts", "python.exe");
  if (process.platform === "win32" && fs.existsSync(venvWin)) return venvWin;
  if (fs.existsSync(venvUnix)) return venvUnix;
  return process.platform === "win32" ? "python" : "python3";
}

function spawnLogged(command, args, opts) {
  const child = spawn(command, args, {
    cwd: ROOT,
    env: opts.env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    shell: opts.shell === true,
    // New process group on Unix so stopSidecars can signal the whole tree
    detached: process.platform !== "win32",
  });
  const tag = opts.tag || command;
  const forward = (buf, stream) => {
    const text = buf.toString();
    // Redact anything that looks like an assigned secret line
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

function venvPythonExists() {
  const venvUnix = path.join(ROOT, ".venv", "bin", "python");
  const venvWin = path.join(ROOT, ".venv", "Scripts", "python.exe");
  return (
    (process.platform === "win32" && fs.existsSync(venvWin)) ||
    fs.existsSync(venvUnix)
  );
}

async function ensureApiDeps(env) {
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
      // Remove incomplete venv so resolvePython does not prefer a broken interpreter
      try {
        fs.rmSync(path.join(ROOT, ".venv"), { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
  const pipPy = resolvePython(env);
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

function runOnce(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT,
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

function assertCastleRoot() {
  const apiMain = path.join(ROOT, "apps", "api");
  if (!fs.existsSync(apiMain)) {
    throw new Error(
      `CASTLE_ROOT invalid (${ROOT}). Set CASTLE_ROOT to your C.A.ST.L.E. checkout ` +
        `(or write %APPDATA%\\C.A.S.T.L.E.\\castle-root.txt). Sidecars need the monorepo + Node + Python.`,
    );
  }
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
  assertCastleRoot();

  if (opts.userDataPath) {
    writeCastleRootMarker(opts.userDataPath, ROOT);
  }

  console.log(`[desktop] CASTLE_ROOT=${ROOT}`);
  const env = buildChildEnv();
  const python = await ensureApiDeps(env);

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

  // `next dev` also creates apps/web/.next — only use `next start` when BUILD_ID exists
  const hasProdBuild = fs.existsSync(path.join(ROOT, "apps", "web", ".next", "BUILD_ID"));
  const webScript = hasProdBuild ? "start" : "dev";
  if (webScript === "dev") {
    console.log("[desktop] Next.js production build not found — using next dev");
  } else {
    console.log("[desktop] starting Next.js (production)");
  }

  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  spawnLogged(
    npmCmd,
    ["run", webScript, "--workspace=@castle/web"],
    { env, tag: "web", shell: process.platform === "win32" },
  );

  await waitForHttp(`${API_BASE}/health`);
  await waitForHttp(WEB_BASE);
  console.log(`[desktop] sidecars ready → UI ${WEB_BASE} · API ${API_BASE}`);
  return { webUrl: WEB_BASE, apiUrl: API_BASE, env, root: ROOT };
}

function stopSidecars() {
  shuttingDown = true;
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
};
