/**
 * Native build number helpers.
 *
 * iOS build numbers come from the latest App Store Connect TestFlight build
 * with the Codemagic build number as a safe fallback. Android version codes
 * come from the latest Google Play testing build, the project versionCode and
 * the Codemagic build number, and are written into android/app/build.gradle
 * before the release bundle is built. The same number is compiled into the web
 * bundle as VITE_APP_BUILD so the update check compares like numbers.
 *
 * Usage:
 *   tsx scripts/native-build-number.ts next-ios --latest <latest> --fallback <fallback>
 *   tsx scripts/native-build-number.ts ios-project
 *   tsx scripts/native-build-number.ts next-android --latest <latest-play> --project <project-code> --fallback <build-number>
 *   tsx scripts/native-build-number.ts android-version-code
 *   tsx scripts/native-build-number.ts android-set --code <new-code>
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBuildNumber } from "../shared/appUpdate";

export const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
export const IOS_PROJECT_FILE = "ios/App/App.xcodeproj/project.pbxproj";
export const ANDROID_GRADLE_FILE = "android/app/build.gradle";

/**
 * Pick the next iOS build number. A latest TestFlight build equal to or above
 * the fallback is incremented; otherwise the fallback is used. Invalid values
 * fall back safely to 1 so a failed App Store Connect lookup never blocks or
 * duplicates a build number.
 */
export function calculateNextIosBuildNumber(
  latestTestFlightBuild: unknown,
  fallbackBuildNumber: unknown,
): number {
  const latest = parseBuildNumber(latestTestFlightBuild) ?? 0;
  const fallback = parseBuildNumber(fallbackBuildNumber) ?? 1;
  const next = latest >= fallback ? latest + 1 : fallback;
  if (!Number.isSafeInteger(next) || next <= 0) {
    throw new Error("The next iOS build number is not a positive whole number.");
  }
  return next;
}

/** Google Play's highest allowed versionCode. */
export const ANDROID_MAX_VERSION_CODE = 2_100_000_000;

/**
 * Pick the next Android versionCode. It must be above every earlier upload:
 * the latest Play testing build, the project default and the Codemagic build
 * number fallback. A missing or invalid Play answer never lowers the number.
 */
export function calculateNextAndroidVersionCode(
  latestPlayVersionCode: unknown,
  projectVersionCode: unknown,
  fallbackBuildNumber: unknown,
): number {
  const latest = parseBuildNumber(latestPlayVersionCode) ?? 0;
  const project = parseBuildNumber(projectVersionCode) ?? 0;
  const fallback = parseBuildNumber(fallbackBuildNumber) ?? 0;
  const next = Math.max(latest, project, fallback) + 1;
  if (!Number.isSafeInteger(next) || next <= 0 || next > ANDROID_MAX_VERSION_CODE) {
    throw new Error("The next Android versionCode is outside Google Play's allowed range.");
  }
  return next;
}

/** All CURRENT_PROJECT_VERSION values in the Xcode project file. */
export function readIosProjectBuildNumbers(root: string = PROJECT_ROOT): number[] {
  const content = readFileSync(path.join(root, IOS_PROJECT_FILE), "utf8");
  const raw = [...content.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*([^;\n]+);/g)].map(
    (match) => match[1].trim(),
  );
  if (raw.length === 0) {
    throw new Error(`${IOS_PROJECT_FILE} has no CURRENT_PROJECT_VERSION setting.`);
  }
  return raw.map((value) => {
    const parsed = parseBuildNumber(value);
    if (parsed === null) {
      throw new Error(`${IOS_PROJECT_FILE} has an invalid CURRENT_PROJECT_VERSION "${value}".`);
    }
    return parsed;
  });
}

/** The shared default iOS build number in the Xcode project file. */
export function readIosProjectBuildNumber(root: string = PROJECT_ROOT): number {
  const values = readIosProjectBuildNumbers(root);
  const first = values[0];
  if (values.some((value) => value !== first)) {
    throw new Error(
      `The Xcode project has different CURRENT_PROJECT_VERSION values (${values.join(", ")}).`,
    );
  }
  return first;
}

/** The versionCode in android/app/build.gradle. */
export function readAndroidVersionCode(root: string = PROJECT_ROOT): number {
  const content = readFileSync(path.join(root, ANDROID_GRADLE_FILE), "utf8");
  const matches = [...content.matchAll(/\bversionCode\s+(\d+)\b/g)];
  if (matches.length !== 1) {
    throw new Error(
      `${ANDROID_GRADLE_FILE} has ${matches.length} versionCode setting(s); expected 1.`,
    );
  }
  const parsed = parseBuildNumber(matches[0][1]);
  if (parsed === null) {
    throw new Error(`${ANDROID_GRADLE_FILE} has an invalid versionCode "${matches[0][1]}".`);
  }
  return parsed;
}

/** Write a new versionCode into android/app/build.gradle. */
export function writeAndroidVersionCode(
  versionCode: unknown,
  root: string = PROJECT_ROOT,
): number {
  const code = parseBuildNumber(versionCode);
  if (code === null || code > ANDROID_MAX_VERSION_CODE) {
    throw new Error(`Invalid Android versionCode "${String(versionCode)}".`);
  }
  const filePath = path.join(root, ANDROID_GRADLE_FILE);
  const content = readFileSync(filePath, "utf8");
  const matches = [...content.matchAll(/\bversionCode\s+\d+\b/g)];
  if (matches.length !== 1) {
    throw new Error(
      `${ANDROID_GRADLE_FILE} has ${matches.length} numeric versionCode setting(s); expected 1.`,
    );
  }
  const next = content.replace(/\bversionCode\s+\d+\b/, `versionCode ${code}`);
  if (next !== content) writeFileSync(filePath, next);
  return code;
}

function optionValue(args: string[], name: string): string {
  const index = args.indexOf(name);
  if (index < 0 || index + 1 >= args.length) {
    throw new Error(`Missing ${name} value.`);
  }
  return args[index + 1];
}

function main(): void {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "next-ios":
      console.log(
        calculateNextIosBuildNumber(
          optionValue(rest, "--latest"),
          optionValue(rest, "--fallback"),
        ),
      );
      return;
    case "ios-project":
      console.log(readIosProjectBuildNumber());
      return;
    case "next-android":
      console.log(
        calculateNextAndroidVersionCode(
          optionValue(rest, "--latest"),
          optionValue(rest, "--project"),
          optionValue(rest, "--fallback"),
        ),
      );
      return;
    case "android-version-code":
      console.log(readAndroidVersionCode());
      return;
    case "android-set":
      console.log(writeAndroidVersionCode(optionValue(rest, "--code")));
      return;
    default:
      throw new Error(
        "Usage: tsx scripts/native-build-number.ts next-ios --latest <build> --fallback <build> | ios-project | next-android --latest <latest-play> --project <project-code> --fallback <build-number> | android-version-code | android-set --code <new-code>",
      );
  }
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
