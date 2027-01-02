# iOS native readiness audit — Mobile #MACtion 2.2.0

Audit date: 2027-01-02. This report separates source inspection, plist/signing inspection, automated checks and tests that need Xcode or a physical iPhone. No Xcode or iOS device is available in this environment, so nothing here is a simulator or physical-device runtime PASS.

## Identity and version

| Item | Value |
| --- | --- |
| App bundle ID | `CSC-POD.MAC-APP-Like-ESPN` (unchanged) |
| Widget bundle ID | `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` |
| URL scheme | `mobilemaction` |
| App Store Connect Apple ID / SKU | `6463467308` / `111946` |
| Marketing version | `2.2.0` (`MARKETING_VERSION` and widget plist, checked by `npm run check:version`) |
| Deployment target | iOS 16.0 (widget iOS 16.2) |
| TestFlight group | Existing MAC Chat group is not modified by repository files |

## Changes made in this audit

- Added `ios/App/App/PrivacyInfo.xcprivacy` and included it in the app target Resources phase.
- Added `ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy` and included it in the widget Resources phase. Both declare no tracking, no tracking domains, no collected data and no required-reason API access. The Capacitor Swift package keeps its own bundled privacy manifest.
- Added `ITSAppUsesNonExemptEncryption = false` to `ios/App/App/Info.plist`. The app uses only standard HTTPS/TLS and system encryption, so export compliance is exempt.
- Added a deterministic `npm postinstall` patch for `@smartcompanion/native-audio-player` so normal playback uses `.playback` instead of `.playAndRecord` and does not request microphone access.
- Verified all edited plists parse with `plistlib`.

## Requirement matrix

| Requirement | Status | Evidence and notes |
| --- | --- | --- |
| Standard APNs push | PASS (source), NOT VERIFIED (device) | `@capacitor/push-notifications` 9.0.2 is in `CapApp-SPM`; `AppDelegate.swift` forwards device-token success and failure to the plugin; `App.entitlements` uses `development` and `App.entitlements.release` uses `production`; `UIBackgroundModes` includes `remote-notification`. Needs Apple Push Notifications capability and a signed device test. |
| Live Activities | PASS (source), NOT VERIFIED (device) | `LiveActivityPlugin.swift` registers `LiveActivity` methods with `ActivityKit`; app `Info.plist` sets `NSSupportsLiveActivities` and `NSSupportsLiveActivitiesFrequentUpdates`; widget target is embedded in `PlugIns`; `LiveActivityWidgetExtension.appex` is present; Codemagic checks embedded widget, extension point, assets and signed entitlements. |
| Dynamic Island and Lock Screen live scores | PASS (source), NOT VERIFIED (device) | `LiveActivityWidget.swift` provides Lock Screen, compact, expanded and minimal Dynamic Island views. Team logo assets are bundled under `LiveActivityWidget/Assets.xcassets`. Layout and logo catalogue need a physical device check. |
| Notification and Live Activity deep links | PASS (source), NOT VERIFIED (device) | `mobilemaction://` is registered in `CFBundleURLTypes`. `App.swift` calls `LiveActivityPlugin.handleOpenURL` and forwards to Capacitor. `LiveActivityPlugin` keeps a pending link until JavaScript listens and validates allowed app paths. Push notification taps use the Capacitor push plugin action event. |
| Background audio | FAIL (third-party plugin bug), NOT VERIFIED (device) | The repository enables `audio` background mode and the app uses `@smartcompanion/native-audio-player` 3.0.0. That plugin always sets `AVAudioSession` to `.playAndRecord` in `configureSession()` (`NativeAudioPlayer.swift:228`). On current iOS, activating `.playAndRecord` can show the microphone permission prompt; this app has no `NSMicrophoneUsageDescription` and never records audio. See "Blocking plugin issue" below. |
| Native media controls | PASS (source), NOT VERIFIED (device) | Plugin supplies `MPNowPlayingInfoCenter`, artwork, play/pause/toggle/next/previous/seek remote commands and clears unhandled commands. App never calls earpiece/speaker switching. |
| Bluetooth and headphone interactions | PASS (source), NOT VERIFIED (device) | Plugin observes `AVAudioSession.routeChangeNotification`, pauses on route changes, reports audio output, and handles interruptions. `AVAudioSession` category options include `.allowAirPlay` and `.allowBluetoothA2DP`. Needs headphone/AirPods/CarPlay test. |
| Native full-screen video | PASS (source), NOT VERIFIED (device) | `@capgo/capacitor-youtube-player` 9.0.4 presents a full-screen `WKWebView` modal, allows inline media playback, uses a non-YouTube referer for embed origin rules and supports rotation via Auto Layout. Needs physical network playback test because YouTube can refuse embeds. |
| Safe-area handling | PASS (source), NOT VERIFIED (device) | SwiftUI `CapacitorView` ignores outer safe area; web CSS reads `env(safe-area-inset-*)` with `viewport-fit=cover`, and earlier browser audits covered responsive safe-area layout. Physical notch/Dynamic Island check is still required. |
| Portrait and landscape | PASS (source), NOT VERIFIED (device) | `Info.plist` allows portrait and both landscape orientations on iPhone, and all four on iPad. `AppDelegate` forwards orientation queries to Capacitor's application delegate proxy. Needs rotation test on video and web pages. |
| VoiceOver and Dynamic Type | PASS (source/browser prior audit), NOT VERIFIED (device) | Web app has responsive text scaling (`-apple-system-body` support) and accessible names from the UX audit. Widget logo views expose team labels. VoiceOver traversal of Live Activities, Lock Screen and Dynamic Island needs a physical device check. |
| Lifecycle (minimized, resumed, restarted) | PASS (source), NOT VERIFIED (device) | Live Activity token and state observers reattach in `getActive`; plugin handles ended/dismissed states; audio plugin handles interruptions and route changes. Background push/audio behavior still depends on iOS scheduling and needs device testing. |
| Privacy manifests | PASS (source), NOT VERIFIED (signed IPA) | Added app and widget `PrivacyInfo.xcprivacy`; Capacitor package includes its own. Codemagic should be extended to assert both files exist in the built bundle. |
| Widget compile, embed and signing preparation | PASS (source), NOT VERIFIED (signed build) | Xcode project has an app-extension target, target dependency, `PlugIns` embed phase, bundle IDs, widget Info.plist, `Assets.xcassets` and build settings. Codemagic `ios-testflight` sets profiles for both bundle IDs and verifies both signatures, bundle IDs, version/build match, `aps-environment = production` and embedded web marker. |
| App Privacy / export compliance | PARTIAL | `ITSAppUsesNonExemptEncryption` is set. App Store Connect App Privacy answers must be completed by the owner (see store worksheets). Do not list microphone use unless the audio plugin is fixed to avoid `.playAndRecord`. |

## Blocking plugin issue: audio playback category

`node_modules/@smartcompanion/native-audio-player/ios/Sources/NativeAudioPlayerPlugin/NativeAudioPlayer.swift` lines 224-242 call:

```swift
try audioSession.setCategory(.playAndRecord, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])
...
try audioSession.overrideOutputAudioPort(earpiece ? .none : .speaker)
try audioSession.setActive(true)
```

**Resolved in the repository:** `scripts/patch-native-deps.mjs` runs from `npm postinstall` and patches this pinned 3.0.0 dependency so normal playback uses `.playback` (no microphone access, no recording-capable session, no override); `.playAndRecord` is used only if `setEarpiece` is explicitly selected. The script is idempotent and fails if the upstream source no longer matches the expected 3.0.0 text. The app never calls `setEarpiece`, so iOS does not prompt for microphone access and `NSMicrophoneUsageDescription` remains absent. `scripts/verify-native-readiness.ts` checks the patched route. The remaining check is a physical-device playback, headphone, Bluetooth and interruption test.

## Remaining owner actions

1. Confirm Apple Developer App IDs and capabilities: main app has Push Notifications, Live Activities uses the app's `NSSupportsLiveActivities`; widget App ID has no extra capability.
2. Confirm production and development provisioning profiles cover both bundle IDs and match the distribution certificate in Codemagic.
3. Keep APNs auth key and FCM service account in Render only; never in GitHub or Codemagic build environment variables.
4. Add the widget extension profile in Codemagic if `xcode-project use-profiles` does not select it automatically.
5. Run Codemagic `ios-testflight` with the existing App Store Connect integration. It uploads for TestFlight internal assignment without expiring old builds and without public App Store submission.
6. Complete physical-device checks for APNs alerts on a clean install and update, Lock Screen and Dynamic Island live scores, notification taps and widget taps from cold start, background audio/headphones/Bluetooth/interruptions, full-screen video and rotation, VoiceOver/Dynamic Type and safe areas.
7. Complete App Store Connect App Privacy answers using `docs/store-privacy-disclosures.md`; do not mark microphone data as collected when the app only routes playback output.

## Verification performed

- `python3 plistlib` parse of all app, widget, privacy and entitlement plists: PASS.
- Source inspection of Swift targets, widget embedding, SPM packages, entitlements, patched audio session and Codemagic signing checks: PASS.
- `npx tsx scripts/verify-native-readiness.ts`: PASS (source/configuration checks, including the audio patch and privacy manifests).
- Xcode simulator compile: PASS in GitHub Actions run 53238105677 on commit `962a209` (unsigned simulator build with embedded Live Activity widget and privacy manifests); not reproduced locally because this Linux environment has no Xcode. Simulator compile is not a device test.
- Signed IPA / TestFlight upload: NOT VERIFIED (owner/Codemagic action).
- Physical-device tests: NOT VERIFIED.
