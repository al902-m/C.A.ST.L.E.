/**
 * Release dist entry: minify main-process JS, then electron-builder.
 * Invoked as: node scripts/dist-win.mjs [--dir]
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dirOnly = process.argv.includes("--dir");

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
    shell: process.platform === "win32",
  });
  if (r.status !== 0) process.exit(r.status || 1);
}

run(process.execPath, [path.join("scripts", "minify-main.mjs")], {
  CASTLE_MINIFY_MAIN: "1",
});

const builderArgs = ["electron-builder", "--win", "--x64"];
if (dirOnly) builderArgs.push("--dir");
builderArgs.push("-c.win.signAndEditExecutable=false");

run(
  process.platform === "win32" ? "npx.cmd" : "npx",
  builderArgs,
);
