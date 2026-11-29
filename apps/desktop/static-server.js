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

/** Keep in sync with security.js staticSecurityHeaders (standalone process). */
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    // Keep in sync with security.js — IBM Plex via Google Fonts in layout.tsx
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' http://127.0.0.1:8000 http://localhost:8000 ws://127.0.0.1:8000 ws://localhost:8000 http://127.0.0.1:3000 http://localhost:3000",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; "),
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
    ...SECURITY_HEADERS,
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
