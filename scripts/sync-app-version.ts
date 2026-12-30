/**
 * Keep the native app version numbers equal to package.json `version`.
 *
 * package.json `version` is the one source for the app version:
 * - vite.config.ts gives it to the web app as __APP_VERSION__;
 * - server/routes.ts reads it for /api/app-version and /api/health;
 * - this script writes it into the iOS and Android projects.
 *
 * Usage:
 *   tsx scripts/sync-app-version.ts          write the version to the native projects
 *   tsx scripts/sync-app-version.ts --check  exit 1 when a native project differs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAppVersion } from "../shared/appUpdate";

export const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

interface NativeVersionTarget {
  /** File path from the project root. */
  file: string;
  /** What the file holds, for messages. */
  label: string;
  pattern: RegExp;
  replace: (version: string) => string;
  /** Number of version places the file must have. */
  count: number;
}

const TARGETS: NativeVersionTarget[] = [
  {
    file: "ios/App/App.xcodeproj/project.pbxproj",
    label: "iOS MARKETING_VERSION",
    pattern: /MARKETING_VERSION = [^;\n]+;/g,
    replace: (version) => `MARKETING_VERSION = ${version};`,
    count: 2,
  },
  {
    file: "android/app/build.gradle",
    label: "Android versionName",
    pattern: /versionName\s+"[^"\n]*"/g,
    replace: (version) => `versionName "${version}"`,
    count: 1,
  },
  {
    file: "ios/App/LiveActivityWidget/Info.plist",
    label: "iOS Live Activity widget CFBundleShortVersionString",
    pattern: /<key>CFBundleShortVersionString<\/key>\s*<string>[^<]*<\/string>/g,
    replace: (version) =>
      `<key>CFBundleShortVersionString</key>\n\t<string>${version}</string>`,
    count: 1,
  },
];

export interface VersionSyncResult {
  version: string;
  /** Files that do not match package.json (written when write is true). */
  outdated: string[];
  /** Problems that stop the sync, such as a bad package.json version. */
  errors: string[];
}

export function readPackageVersion(root: string = PROJECT_ROOT): string {
  const file = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
    version?: unknown;
  };
  const version = typeof file.version === "string" ? file.version.trim() : "";
  if (!version || !parseAppVersion(version)) {
    throw new Error(`package.json version "${version}" is not a version like 2.0.0.`);
  }
  return version;
}

export function syncNativeVersions(
  options: { write?: boolean; root?: string } = {},
): VersionSyncResult {
  const root = options.root ?? PROJECT_ROOT;
  const write = options.write ?? false;
  const version = readPackageVersion(root);
  const outdated: string[] = [];
  const errors: string[] = [];

  for (const target of TARGETS) {
    const filePath = path.join(root, target.file);
    let content: string;
    try {
      content = readFileSync(filePath, "utf8");
    } catch {
      errors.push(`${target.file} cannot be read.`);
      continue;
    }
    const matches = content.match(target.pattern) ?? [];
    if (matches.length !== target.count) {
      errors.push(
        `${target.file} has ${matches.length} ${target.label} place(s); expected ${target.count}.`,
      );
      continue;
    }
    const next = content.replace(target.pattern, () => target.replace(version));
    if (next !== content) {
      outdated.push(target.file);
      if (write) writeFileSync(filePath, next);
    }
  }

  return { version, outdated, errors };
}

function main(): void {
  const check = process.argv.includes("--check");
  let result: VersionSyncResult;
  try {
    result = syncNativeVersions({ write: !check });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  if (result.errors.length > 0) {
    for (const message of result.errors) console.error(message);
    process.exit(1);
  }
  if (result.outdated.length === 0) {
    console.log(`The native app versions match package.json ${result.version}.`);
    return;
  }
  if (check) {
    console.error(
      `These native files do not match package.json ${result.version}: ${result.outdated.join(", ")}. ` +
        "Run npm run sync:version.",
    );
    process.exit(1);
  }
  for (const file of result.outdated) {
    console.log(`Updated ${file} to app version ${result.version}.`);
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) main();
