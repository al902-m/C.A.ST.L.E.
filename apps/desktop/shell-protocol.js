"use strict";

/**
 * Privileged custom protocol for first-run shell HTML (disclaimer + keys wizard).
 *
 * Phase 11 disables GrantFileProtocolExtraPrivileges. With that fuse off,
 * loadFile()/file:// into app.asar fails → blank black BrowserWindow (title only).
 * Electron guidance: serve local pages via a privileged custom scheme instead.
 */

const path = require("path");
const { pathToFileURL } = require("url");
const { net, protocol } = require("electron");

const SCHEME = "castle";

/** Allowlisted shell pages only — no path traversal. */
const ALLOWED_PAGES = new Set(["disclaimer.html", "first-run.html"]);

let registered = false;

/**
 * Must run before app.ready (once).
 */
function registerShellScheme() {
  if (registered) return;
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
  registered = true;
}

/**
 * Bind protocol.handle after app.ready.
 * @param {{ appRoot?: string }} [opts]
 */
function installShellProtocol(opts = {}) {
  const appRoot = opts.appRoot || path.resolve(__dirname);

  protocol.handle(SCHEME, (request) => {
    try {
      const u = new URL(request.url);
      // castle://shell/disclaimer.html → host shell, pathname /disclaimer.html
      const raw = decodeURIComponent(u.pathname || "").replace(/^\/+/, "");
      const name = path.basename(raw || u.hostname || "");
      if (!ALLOWED_PAGES.has(name)) {
        return new Response(`Forbidden shell page: ${name}`, {
          status: 403,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      const filePath = path.join(appRoot, name);
      // Resolve must stay inside appRoot
      const resolved = path.resolve(filePath);
      if (resolved !== path.join(path.resolve(appRoot), name)) {
        return new Response("Forbidden", { status: 403 });
      }
      return net.fetch(pathToFileURL(resolved).href);
    } catch (err) {
      const msg = err?.message || String(err);
      return new Response(`Shell protocol error: ${msg}`, {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  });
}

/**
 * @param {"disclaimer.html"|"first-run.html"} page
 */
function shellPageUrl(page) {
  if (!ALLOWED_PAGES.has(page)) {
    throw new Error(`Unknown shell page: ${page}`);
  }
  return `${SCHEME}://shell/${page}`;
}

module.exports = {
  SCHEME,
  ALLOWED_PAGES,
  registerShellScheme,
  installShellProtocol,
  shellPageUrl,
};
