#!/usr/bin/env node
/**
 * Prepare a hardened staging tree for electron-builder (Windows release).
 * - Copies shell JS/HTML/assets into apps/desktop/.hardened/
 * - Light-obfuscates *.js (javascript-obfuscator)
 * - Strips *.map under resources-build/web
 * - Minifies remaining web *.js with terser when available
 *
 * Dev `npm start` keeps reading the clear source files.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DESKTOP = path.join(ROOT, "apps", "desktop");
const HARDENED = path.join(DESKTOP, ".hardened");
const WEB_RES = path.join(DESKTOP, "resources-build", "web");

const SHELL_FILES = [
  "main.js",
  "preload.js",
  "sidecar.js",
  "paths.js",
  "updater.js",
  "audio.js",
  "harden.js",
  "static-server.js",
  "first-run.html",
  "package.json",
];

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function mkdirp(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyFile(src, dest) {
  mkdirp(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function stripSourceMaps(root) {
  let n = 0;
  for (const f of walk(root)) {
    if (f.endsWith(".map")) {
      fs.unlinkSync(f);
      n += 1;
      continue;
    }
    if (/\.(js|css|html)$/i.test(f)) {
      const text = fs.readFileSync(f, "utf8");
      const next = text
        .replace(/\/\/# sourceMappingURL=.*$/gm, "")
        .replace(/\/\*# sourceMappingURL=.*?\*\//gs, "");
      if (next !== text) {
        fs.writeFileSync(f, next);
        n += 1;
      }
    }
  }
  return n;
}

async function minifyWebJs(root) {
  let terser;
  try {
    terser = await import("terser");
  } catch {
    console.log("[harden] terser not installed — skipping web JS remminify (Next already minifies)");
    return 0;
  }
  let n = 0;
  for (const f of walk(root)) {
    if (!f.endsWith(".js") || f.endsWith(".min.js")) continue;
    const code = fs.readFileSync(f, "utf8");
    try {
      const result = await terser.minify(code, {
        compress: true,
        mangle: true,
        format: { comments: false },
        sourceMap: false,
      });
      if (result.code) {
        fs.writeFileSync(f, result.code);
        n += 1;
      }
    } catch (err) {
      console.warn(`[harden] terser skip ${path.relative(root, f)}:`, err?.message || err);
    }
  }
  return n;
}

function obfuscateJs(code, filename) {
  let JavaScriptObfuscator;
  try {
    JavaScriptObfuscator = require("javascript-obfuscator");
  } catch {
    return null;
  }
  // Keep Electron require()/exports working — light preset
  return JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: "hexadecimal",
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    splitStrings: true,
    splitStringsChunkLength: 8,
    stringArray: true,
    stringArrayThreshold: 0.75,
    unicodeEscapeSequence: false,
    target: "node",
    sourceMap: false,
    inputFileName: filename,
  }).getObfuscatedCode();
}

function stageShell() {
  rmrf(HARDENED);
  mkdirp(HARDENED);
  mkdirp(path.join(HARDENED, "assets"));

  for (const name of SHELL_FILES) {
    const src = path.join(DESKTOP, name);
    if (!fs.existsSync(src)) {
      console.warn(`[harden] missing ${name} — skip`);
      continue;
    }
    const dest = path.join(HARDENED, name);
    if (name.endsWith(".js")) {
      const raw = fs.readFileSync(src, "utf8");
      const obf = obfuscateJs(raw, name);
      if (obf) {
        fs.writeFileSync(dest, obf);
        console.log(`[harden] obfuscated ${name}`);
      } else {
        fs.writeFileSync(dest, raw);
        console.log(`[harden] copied ${name} (obfuscator unavailable)`);
      }
    } else {
      copyFile(src, dest);
    }
  }

  // assets (icon + audio placeholders)
  const assetsSrc = path.join(DESKTOP, "assets");
  for (const f of walk(assetsSrc)) {
    const rel = path.relative(assetsSrc, f);
    copyFile(f, path.join(HARDENED, "assets", rel));
  }

  // Point package.json main at staged tree (already named main.js)
  const pkgPath = path.join(HARDENED, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.main = "main.js";
  // Builder reads this package when --project is pointed at .hardened
  delete pkg.scripts;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

async function main() {
  console.log("[harden] staging Electron shell → apps/desktop/.hardened");
  stageShell();

  if (fs.existsSync(WEB_RES)) {
    const maps = stripSourceMaps(WEB_RES);
    console.log(`[harden] stripped source-map refs/files under resources-build/web (${maps} touches)`);
    const min = await minifyWebJs(WEB_RES);
    console.log(`[harden] terser passes on web JS: ${min}`);
  } else {
    console.warn("[harden] resources-build/web missing — run pack-win-resources.ps1 first");
  }

  console.log("[harden] done");
}

main().catch((err) => {
  console.error("[harden] failed:", err);
  process.exit(1);
});
