/**
 * Verify the build number compiled into the web bundle.
 *
 * UpdateDialog compiles a marker like "mobile-maction-build:42" from
 * VITE_APP_BUILD. Release workflows run this check on the built web files and
 * on the web files copied into the native app (and, for iOS, inside the signed
 * IPA) so the embedded frontend build number matches the app's build number.
 *
 * Usage:
 *   tsx scripts/verify-native-build.ts --web-dir <directory> --expect <build>
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBuildNumber } from "../shared/appUpdate";

export const APP_BUILD_TAG_PREFIX = "mobile-maction-build:";
const APP_BUILD_TAG_PATTERN = /mobile-maction-build:(\d*)/g;

/** Raw build values after each marker in a bundle or text file. */
export function readEmbeddedBuildTags(text: string): string[] {
  return [...text.matchAll(APP_BUILD_TAG_PATTERN)].map((match) => match[1]);
}

function collectScriptFiles(rootDir: string): string[] {
  const files: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile() && /\.(?:m?js)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  };
  visit(rootDir);
  return files;
}

/**
 * Find every embedded build marker under a directory and make sure all of
 * them carry the expected positive whole build number.
 */
export function verifyEmbeddedBuildInDirectory(
  webDir: string,
  expectedBuild: unknown,
): { filesScanned: number; matches: number } {
  const expected = parseBuildNumber(expectedBuild);
  if (expected === null) {
    throw new Error(`Expected build number "${String(expectedBuild)}" is not a positive whole number.`);
  }
  const rootDir = path.resolve(webDir);
  let rootStats;
  try {
    rootStats = statSync(rootDir);
  } catch {
    throw new Error(`Web build directory not found: ${rootDir}`);
  }
  if (!rootStats.isDirectory()) {
    throw new Error(`Web build path is not a directory: ${rootDir}`);
  }

  const files = collectScriptFiles(rootDir);
  const found: { file: string; value: string }[] = [];
  for (const file of files) {
    for (const value of readEmbeddedBuildTags(readFileSync(file, "utf8"))) {
      found.push({ file: path.relative(rootDir, file), value });
    }
  }

  if (found.length === 0) {
    throw new Error(
      `No embedded app build marker (${APP_BUILD_TAG_PREFIX}<number>) was found in ${rootDir}. ` +
        "Set VITE_APP_BUILD before building the web app.",
    );
  }
  for (const { file, value } of found) {
    if (value === "") {
      throw new Error(
        `The embedded app build marker in ${file} has no build number. Set VITE_APP_BUILD before building the web app.`,
      );
    }
    const parsed = parseBuildNumber(value);
    if (parsed === null) {
      throw new Error(`The embedded app build marker in ${file} has an invalid build number "${value}".`);
    }
    if (parsed !== expected) {
      throw new Error(
        `The embedded app build ${parsed} in ${file} does not match the expected build ${expected}.`,
      );
    }
  }
  return { filesScanned: files.length, matches: found.length };
}

function optionValue(args: string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || index + 1 >= args.length) {
    throw new Error(`Missing ${name} value.`);
  }
  return args[index + 1];
}

function main(): void {
  const args = process.argv.slice(2);
  const webDir = optionValue(args, "--web-dir");
  const expected = optionValue(args, "--expect");
  const result = verifyEmbeddedBuildInDirectory(webDir, expected);
  console.log(
    `ok - embedded app build ${expected} found in ${result.matches} place(s) across ${result.filesScanned} script file(s) in ${webDir}`,
  );
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
