/**
 * Dependency security gate for release checks.
 *
 * Runs `npm audit` for the production tree and the full tree. It fails on:
 * - any critical vulnerability anywhere in the install tree;
 * - any high vulnerability that is not part of the one documented, accepted
 *   domutils advisory chain (cheerio -> cheerio-select -> css-select and
 *   htmlparser2 -> domutils); see docs/security-audit.md.
 *
 * Moderate and low findings are printed for review. The accepted chain is
 * listed by exact GitHub advisory URL so a new advisory on the same package
 * fails the gate until it is reviewed and documented.
 *
 * Run with `npm run verify:deps`.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

// Accepted: domutils 3.x advisories that cannot be fixed until cheerio and
// cheerio-select publish releases that use the domutils 4 API. Forcing
// domutils 4.1.2 breaks HTML parsing (DomUtils.isTag / _compileToken removed).
// Review date: December 30, 2026. Remove this list when a cheerio update
// clears the chain. Keep docs/security-audit.md in step with this list.
const ACCEPTED_ADVISORIES = new Set([
  "https://github.com/advisories/GHSA-42h4-gpjh-8xhf", // domutils removeSubsets CPU (high)
  "https://github.com/advisories/GHSA-qx47-vpjg-465w", // domutils find/findAll quadratic (moderate)
  "https://github.com/advisories/GHSA-f3vc-4w2g-4762", // domutils text extraction stack overflow (moderate)
  "https://github.com/advisories/GHSA-5pwf-qwq7-cwxj", // domutils findOne/existsOne stack overflow (moderate)
  "https://github.com/advisories/GHSA-pvqx-4ghw-x6gp", // domutils node position comparison (moderate)
  "https://github.com/advisories/GHSA-67qx-9g9r-35qr", // domutils getFeed nested media (high)
]);

const ACCEPTED_PACKAGES = new Set([
  "domutils",
  "htmlparser2",
  "css-select",
  "cheerio-select",
  "cheerio",
]);

function runAudit(args) {
  const result = spawnSync("npm", ["audit", ...args, "--json"], {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const output = (result.stdout || "").trim();
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(
      `npm audit ${args.join(" ")} did not return JSON.\n${output.slice(0, 500)}\n${(result.stderr || "").slice(0, 500)}`,
    );
  }
}

/**
 * Decide whether one vulnerability entry is fully covered by the documented
 * domutils chain allowlist. Returns null when accepted, or a reason string.
 */
function checkAllowed(entry) {
  const name = entry.name;
  if (entry.severity === "critical") return "critical findings are never accepted";
  if (!ACCEPTED_PACKAGES.has(name)) {
    return "not part of the documented domutils/cheerio chain";
  }
  const via = Array.isArray(entry.via) ? entry.via : [];
  if (via.length === 0) return "no advisory details to verify";
  let sawAdvisory = false;
  for (const item of via) {
    if (typeof item === "string") {
      if (!ACCEPTED_PACKAGES.has(item)) {
        return `depends on ${item}, which is not in the documented chain`;
      }
      continue;
    }
    if (!item || typeof item !== "object" || typeof item.url !== "string") {
      return "advisory entry has no URL";
    }
    sawAdvisory = true;
    if (!ACCEPTED_ADVISORIES.has(item.url)) {
      return `advisory ${item.url} is not in the accepted list`;
    }
  }
  if (!sawAdvisory && name === "domutils") {
    return "domutils finding has no advisory URL to verify";
  }
  return null;
}

function summarize(label, report) {
  const counts = report.metadata?.vulnerabilities ?? {};
  console.log(
    `${label}: ${counts.critical ?? 0} critical, ${counts.high ?? 0} high, ` +
      `${counts.moderate ?? 0} moderate, ${counts.low ?? 0} low ` +
      `(${counts.total ?? 0} total)`,
  );
  return counts;
}

function collectFindings(report) {
  const findings = [];
  const vulnerabilities = report.vulnerabilities ?? {};
  for (const [name, entry] of Object.entries(vulnerabilities)) {
    const severity = entry.severity;
    if (!["critical", "high"].includes(severity)) continue;
    findings.push({ name, severity, range: entry.range, via: entry.via ?? [] });
  }
  return findings;
}

function main() {
  const prod = runAudit(["--omit=dev"]);
  const all = runAudit([]);
  const prodCounts = summarize("Production dependencies", prod);
  const allCounts = summarize("Full dependency tree", all);

  const failures = [];
  const accepted = [];
  const moderate = [];
  const seen = new Set();

  for (const [label, report] of [
    ["production", prod],
    ["full", all],
  ]) {
    for (const finding of collectFindings(report)) {
      const key = `${finding.name}:${finding.severity}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const reason = checkAllowed(finding);
      if (reason) {
        failures.push(`[${label}] ${finding.severity} ${finding.name} (${finding.range}): ${reason}`);
      } else {
        accepted.push(`${finding.severity} ${finding.name} (${finding.range})`);
      }
    }
    for (const [name, entry] of Object.entries(report.vulnerabilities ?? {})) {
      if (["moderate", "low"].includes(entry.severity)) {
        moderate.push(`${entry.severity} ${name} (${entry.range})`);
      }
    }
  }

  if (accepted.length > 0) {
    console.log("Accepted, documented residual advisories (domutils chain):");
    for (const item of accepted) console.log(`  - ${item}`);
    console.log("  Mitigation and review notes: docs/security-audit.md");
  }
  if (moderate.length > 0) {
    console.log("Moderate/low findings (review, not release-blocking in this gate):");
    for (const item of [...new Set(moderate)]) console.log(`  - ${item}`);
  }

  if (failures.length > 0) {
    console.error("Dependency security check FAILED:");
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      "Resolve the finding, or add it to the accepted list only after reviewing " +
        "the advisory and documenting exposure, mitigation and why it cannot be fixed.",
    );
    process.exit(1);
  }

  if ((prodCounts.critical ?? 0) > 0 || (allCounts.critical ?? 0) > 0) {
    console.error("Dependency security check FAILED: critical findings remain.");
    process.exit(1);
  }
  console.log(
    "ok - no unaccepted critical or high dependency advisories" +
      (accepted.length > 0 ? " (accepted domutils/cheerio chain is documented)" : ""),
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
