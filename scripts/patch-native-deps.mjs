/**
 * Patch a third-party iOS audio dependency after npm install.
 *
 * @smartcompanion/native-audio-player 3.0.0 always activates an iOS
 * AVAudioSession with .playAndRecord, even when the app only plays audio out
 * of the speaker. That can prompt for microphone access (and fail or crash
 * when the app has no microphone usage string). Mobile #MACtion never calls
 * setEarpiece, so use .playback for normal output and keep .playAndRecord only
 * for the explicit earpiece route.
 *
 * The patch is idempotent and fails loudly if the dependency changes shape,
 * so a future package update cannot silently restore the old behaviour.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const TARGET = path.join(
  ROOT,
  "node_modules/@smartcompanion/native-audio-player/ios/Sources/NativeAudioPlayerPlugin/NativeAudioPlayer.swift",
);
const MARKER = "Playback-only sessions do not ask for microphone access";
const ORIGINAL = `        // only when setting .playAndRecord an output to earpiece is possible
        try audioSession.setCategory(.playAndRecord, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])`;
const REPLACEMENT = `        // Playback-only sessions do not ask for microphone access. Keep
        // .playAndRecord only when the caller explicitly selects the earpiece.
        if earpiece {
            try audioSession.setCategory(.playAndRecord, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])
        } else {
            try audioSession.setCategory(.playback, mode: .default, options: [.allowAirPlay])
        }`;

if (!existsSync(TARGET)) {
  console.error(`Native audio patch failed: expected file not found at ${TARGET}`);
  process.exit(1);
}

let source = readFileSync(TARGET, "utf8");
if (!source.includes(MARKER)) {
  if (!source.includes(ORIGINAL)) {
    console.error(
      "Native audio patch failed: @smartcompanion/native-audio-player changed and no longer matches the expected 3.0.0 source. Review the plugin's AVAudioSession code before updating the patch.",
    );
    process.exit(1);
  }
  source = source.replace(ORIGINAL, REPLACEMENT);
  writeFileSync(TARGET, source);
  console.log("Patched @smartcompanion/native-audio-player to use .playback without microphone access.");
} else {
  console.log("Native audio patch is already applied.");
}

if (!source.includes("setCategory(.playback") || !source.includes("if earpiece {")) {
  console.error("Native audio patch verification failed: .playback route is not present.");
  process.exit(1);
}
