#!/usr/bin/env node
/**
 * Fail CI on npm high+ advisories except a documented allowlist.
 *
 * Allowed today:
 * - next → nested postcss (<=8.5.22). Next 15 still vendors postcss@8.4.31;
 *   fixing requires next@16 (breaking). Packaged desk serves static export;
 *   this is build-time CSS tooling, not a runtime desk surface. Revisit on
 *   Next major bump — do NOT broaden this list casually.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const ALLOWED = new Set([
  "GHSA-qx2v-qp2m-jg93",
  "GHSA-6g55-p6wh-862q",
  "GHSA-fxqj-rqcc-2cmp",
  "GHSA-r28c-9q8g-f849",
]);

let report;
try {
  const raw = execSync("npm audit --omit=dev --json", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  report = JSON.parse(raw);
} catch (err) {
  const raw = err.stdout?.toString?.() || "";
  try {
    report = JSON.parse(raw);
  } catch {
    console.error("[npm-audit-gate] failed to parse npm audit JSON");
    console.error(err.stderr?.toString?.() || err.message || err);
    process.exit(1);
  }
}

writeFileSync("npm-audit.json", JSON.stringify(report, null, 2));

const vulns = report.vulnerabilities || {};
const blockers = [];
for (const [name, meta] of Object.entries(vulns)) {
  const via = meta.via || [];
  const ghsaIds = [];
  for (const item of via) {
    if (item && typeof item === "object" && item.source) {
      // npm sometimes uses numeric source; prefer url GHSA
      const url = String(item.url || "");
      const m = url.match(/GHSA-[\w-]+/);
      if (m) ghsaIds.push(m[0]);
    }
  }
  // Also collect from via strings / nodes
  for (const item of via) {
    if (typeof item === "string") continue;
    if (item?.url) {
      const m = String(item.url).match(/GHSA-[\w-]+/);
      if (m) ghsaIds.push(m[0]);
    }
  }

  const severity = String(meta.severity || "").toLowerCase();
  if (!["high", "critical"].includes(severity)) continue;

  const nodes = meta.nodes || [];
  const onlyNextPostcss =
    name === "postcss" &&
    nodes.every((n) => String(n).includes("node_modules/next/node_modules/postcss")) &&
    ghsaIds.length > 0 &&
    ghsaIds.every((id) => ALLOWED.has(id));

  if (onlyNextPostcss) {
    console.warn(
      `[npm-audit-gate] allowing next-vendored postcss (${ghsaIds.join(", ")}) — see script header`,
    );
    continue;
  }

  // Some npm versions put advisories only under via objects without nodes filter match
  if (
    name === "postcss" &&
    ghsaIds.length > 0 &&
    ghsaIds.every((id) => ALLOWED.has(id)) &&
    JSON.stringify(meta).includes("next")
  ) {
    console.warn(
      `[npm-audit-gate] allowing next-related postcss (${ghsaIds.join(", ")}) — see script header`,
    );
    continue;
  }

  blockers.push({ name, severity, ghsaIds, nodes });
}

if (blockers.length) {
  console.error("[npm-audit-gate] high/critical findings not on allowlist:");
  for (const b of blockers) {
    console.error(`  - ${b.name} (${b.severity}) ${b.ghsaIds.join(" ") || ""}`);
  }
  process.exit(1);
}

console.log("[npm-audit-gate] ok — no unallowlisted high/critical production advisories");
process.exit(0);
