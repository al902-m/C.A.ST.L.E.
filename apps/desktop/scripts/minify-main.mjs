/**
 * Minify Electron main-process JS before asar pack.
 * Practical raise-the-bar step — not military-grade obfuscation.
 *
 * Usage (from apps/desktop): node scripts/minify-main.mjs
 * Overwrites *.js in-place only when CASTLE_MINIFY_MAIN=1 (CI/dist).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { minify } from "terser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const FILES = [
  "main.js",
  "preload.js",
  "sidecar.js",
  "paths.js",
  "updater.js",
  "audio.js",
  "disclaimer.js",
  "hardware.js",
  "static-server.js",
  "security.js",
  "secrets-at-rest.js",
  "shell-protocol.js",
];

async function main() {
  if (process.env.CASTLE_MINIFY_MAIN !== "1") {
    console.log("[minify-main] skip (set CASTLE_MINIFY_MAIN=1 to enable)");
    return;
  }

  for (const name of FILES) {
    const fp = path.join(root, name);
    if (!fs.existsSync(fp)) {
      console.warn(`[minify-main] missing ${name}`);
      continue;
    }
    const src = fs.readFileSync(fp, "utf8");
    const out = await minify(src, {
      compress: {
        passes: 2,
        drop_console: false, // keep desktop boot logs
        drop_debugger: true,
      },
      mangle: {
        toplevel: false, // keep require/exports stable for Electron
      },
      format: {
        comments: false,
      },
      sourceMap: false,
    });
    if (!out.code) {
      throw new Error(`terser produced empty output for ${name}`);
    }
    fs.writeFileSync(fp, out.code, "utf8");
    console.log(`[minify-main] ${name} ${src.length} → ${out.code.length} bytes`);
  }
}

main().catch((err) => {
  console.error("[minify-main] failed:", err);
  process.exit(1);
});
