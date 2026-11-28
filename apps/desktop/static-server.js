"use strict";

/**
 * Tiny static file server for packaged Next.js export (Windows installer).
 * No npm deps — Node builtins only (run via Electron ELECTRON_RUN_AS_NODE or Node).
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = process.argv[2] || process.cwd();
const PORT = Number(process.argv[3] || process.env.CASTLE_WEB_PORT || 3000);
const HOST = process.env.CASTLE_WEB_HOST || "127.0.0.1";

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

function safeJoin(root, urlPath) {
  const decoded = decodeURIComponent((urlPath || "/").split("?")[0]);
  const cleaned = decoded.replace(/^\/+/, "");
  const full = path.normalize(path.join(root, cleaned));
  if (!full.startsWith(path.normalize(root))) return null;
  return full;
}

function send(res, code, body, type) {
  res.writeHead(code, {
    "Content-Type": type || "text/plain; charset=utf-8",
    "Cache-Control": code === 200 ? "public, max-age=60" : "no-store",
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let filePath = safeJoin(ROOT, req.url || "/");
  if (!filePath) {
    send(res, 403, "Forbidden");
    return;
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    stat = null;
  }
  if (stat?.isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA / Next export fallback
    const index = path.join(ROOT, "index.html");
    if (fs.existsSync(index)) {
      send(res, 200, fs.readFileSync(index), TYPES[".html"]);
      return;
    }
    send(res, 404, "Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  send(res, 200, fs.readFileSync(filePath), TYPES[ext] || "application/octet-stream");
});

server.listen(PORT, HOST, () => {
  console.log(`[static] serving ${ROOT} at http://${HOST}:${PORT}`);
});

server.on("error", (err) => {
  console.error("[static] failed:", err?.message || err);
  process.exit(1);
});
