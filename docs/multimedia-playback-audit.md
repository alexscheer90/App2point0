# Multimedia playback audit

Date: January 2, 2027. Scope: global audio player, native audio, podcasts, live
school radio, authorized school songs, highlights video and their verification.

Automated checks ran on a Linux cloud VM (Node 24). The VM has no Xcode,
iOS simulator, Android SDK or physical devices. Radio probes ran from this VM
on January 2, 2027. Stream availability can change by network, time, event
schedule, subscription or geographic restriction.

## Architecture

| File | Role |
| --- | --- |
| `shared/audioPlayback.ts` | Pure types, track builders, progress rules, completion rules and `localStorage` serialization. No browser or React dependency. |
| `client/src/lib/audioController.ts` | Single playback authority. Owns one current track, status, timers, reconnect logic, progress saving and rate. |
| `client/src/lib/webAudioEngine.ts` | Web adapter. Creates one `HTMLAudioElement` only on the first play call. Confirms playback only when the playhead moves. |
| `client/src/lib/nativeAudioEngine.ts` | Native adapter. Loads `@smartcompanion/native-audio-player` only on the first play call and maps plugin events. |
| `client/src/lib/audioTracks.ts` | Builds radio, podcast and school song tracks from app data, plus safe official fallback links. |
| `client/src/lib/youtubePlayback.ts` | Official YouTube embed URL, watch URL and player-state message parser. |
| `client/src/context/AudioPlayerContext.tsx` | Provider above the router. Exposes split hooks: `useAudioTransport`, `useAudioPlayback`, `useAudioSavedProgress`. |
| `client/src/components/AudioPlayerBar.tsx` | Global mini player with inline expanded controls. |
| `client/src/components/PlaybackControls.tsx` | Accessible seek bar, ±15 second skip buttons and speed selector. |
| `client/src/pages/PodcastPage.tsx` | Global podcast playback with saved progress, resume, seek, skip and speed. |
| `client/src/pages/HighlightPlayerPage.tsx` | Official highlight playback, audio pause handoff, external fallback and return link. |
| `server/services/gameMediaService.ts` | Resolves radio provider pages to direct streams, probes streams where needed and returns official fallback links. |

`AudioPlayerProvider` wraps the whole app shell in `client/src/App.tsx`. The mini
player sits outside the routed `<main>` area, below it and above the bottom
navigation. Changing pages unmounts only the page, not the provider, so audio
continues during navigation. The provider never creates an engine during
startup; the engine is created inside the first `play()` call.

Only one track is active. Starting another track stops the old engine session
before loading the new source, and late events from the old track are ignored.
A missing audio URL also stops the current source instead of leaving it playing.

### Playback status rules

- Status starts at `idle`; a selected track becomes `loading`.
- `playing` requires real confirmation: a moving playhead on the web engine,
  or the native plugin's `playing` event plus moving progress.
- Live radio that does not confirm within 15 seconds goes to `reconnecting`, not
  `playing`. Retries use 2 s, 5 s and 10 s delays, then a friendly error with the
  official listening link. A stalled live stream reconnects with the same
  delays and resets the backoff after real progress.
- When the device is offline, live radio waits for the `online` event and does
  not run a retry loop.
- On-demand audio that stops moving for 8 seconds changes from `playing` to
  `loading`, never to a false `playing` state. A second 8-second window without
  progress gives a friendly error and keeps the saved place. The `online` event
  retries once from that place.
- A paused live stream resumes with a fresh load at the live edge. A paused
  podcast resumes the loaded episode, or reloads at a pending seek position.
- User-facing messages avoid technical error names and codes.

### Podcast progress

- Saved under `localStorage` key `maction.audio-progress.v1`, shape
  `{ version: 1, episodes: { [key]: { position, duration, completed, updatedAt } }, rate }`.
  The key is `<showId>::<episodeId>`. No account or server sync is used.
- Progress saves while playing at most every 2.5 seconds, and always on pause,
  stop, source switch, seek and page hide/unmount. Completion saves immediately.
- Completion is 97% or within 3 seconds of the end. Clips of 20 seconds or less
  complete at 90% or within 1 second of the end.
- Partial episodes of at least 3 seconds resume from the saved position. Near-end
  and completed episodes replay from 0. Completed and partial episodes show
  separate badges and progress bars.
- A replay of a completed episode clears `completed` on the first real progress
  event.
- Speed range is 0.5× to 2× and is saved with the progress state.

### Video and highlights

- Native: the existing `@capgo/capacitor-youtube-player` full-screen player
  remains in use. The highlight page pauses global audio before calling
  `YoutubePlayer.initialize({ fullscreen: true, ... })`. When the player opens,
  any previous radio or podcast has already stopped.
- Web: the page shows a thumbnail gate. Tapping play pauses global audio before
  the official embed (`https://www.youtube.com/embed/<id>`) is added with
  `enablejsapi=1`, `autoplay=1` and `rel=0`. The page listens for the embed's
  state messages, checks origin and source window, and pauses global audio when
  the video is playing or buffering (states 1 and 3). Starting global audio while
  the video plays pauses the audio again, so both never play together.
- The page always provides an official `https://www.youtube.com/watch?v=<id>`
  link. It keeps `Return to the highlight feed`, handles unlisted or unavailable
  videos with a link to the MAC YouTube channel, and allows fullscreen on the
  embed. Native exit/back behavior is provided by the existing plugin flow.
- `client/src/App.tsx` still stores the scroll position of each page and restores
  it when the reader returns to the highlight feed.
- Podcast cards keep the existing "Open episode audio"/download and share
  actions. These open the original audio or show page in a new tab.

## Radio stream audit

The cached games snapshot (`data/mobile-maction.sqlite`, `cached_games`) has
212 games with a school audio link across 9 hosts. Counts can change as provider
links are updated.

| Source | Cached games | Raw link pattern | In-app result | Status on 2027-01-02 (VM probes) | Official link |
| --- | --- | --- | --- | --- | --- |
| 640 WHLO (iHeart, Akron) | 12 | `https://640whlo.iheart.com` | Station page → iHeart API → `https://stream.revma.ihrhls.com/zc3520` | Works. Stream returned audio bytes. | Station page (provider page also returned by resolver). |
| Varsity Network direct events (BGSU, Buffalo, UMass, Ohio, Toledo) | 123 | `https://thevarsitynetwork.com/audioapplink/source/oas-*/content/*Live-*` | Direct stream from the content API, relayed through `/api/audio/proxy` | Works for the audited event links. Proxied streams returned audio bytes. | Raw Varsity Network link. |
| Varsity Network EMU feed | feed source `oas-13` | `https://thevarsitynetwork.com/feed/source/oas-13` | Resolver reads the official content API and matches the game title/time | No live item for January 2; feed held prior archives only. Returns official fallback, not an old stream. | Raw Varsity Network feed link. |
| WKZO (Western Michigan) | 22 | `https://wkzo.com/player/?playerID=2830` | StreamTheWorld MP3 stream from the provider page | Works. MP3 stream returned audio bytes. | `https://wkzo.com/player/?playerID=2830` |
| JACK 106.5 | 1 | `https://jack1065.com/player/?playerID=2022` | StreamTheWorld MP3 stream from the provider page | Works. MP3 stream returned audio bytes. | `https://jack1065.com/player/?playerID=2022` |
| 91.5 WMHW (Central Michigan) | 20 | `http://www.wmhw.cmich.edu:915/live.mp3` | Resolver probes the old stream; dead stream is hidden | Broken: connection failed from the VM. The app hides the in-app button and shows a note with the official listening page. | `https://www.wmhw.org/listen-online-mountain-915` |
| WMUN (Ball State, SecureNet) | 12 | `https://radio.securenetsystems.net/cirrusencore/WMUN` | Resolver reads the station page and probes the SecureNet mount (`https://ice64.securenetsystems.net/WMUN`) | Not confirmed from the VM: mount probes timed out. Resolver only offers in-app playback if the live probe succeeds; otherwise it returns the official station page and a note. | `https://radio.securenetsystems.net/cirrusencore/WMUN` |
| CMU Chippewas All-Access | 16 | `https://cmuchippewas.com/watch/` | Official live API lists events; Amperwave HLS is converted to a direct AAC URL | Resolver wiring works; the direct URL answered with a 302 redirect to a session stream. Audio bytes were not probed. Depends on a live event and provider access. | Event page or `https://cmuchippewas.com/watch/` |
| WQBR Special Events Stream | 5 | `https://us7.maindigitalstream.com/2187/` | Official channel API plus a probe of the relay stream | No special event was live on January 2. When the stream is unreachable, the app shows the official page and a note. | `https://us7.maindigitalstream.com/2187/` |
| WRSU | 1 | `https://wrsu.org/` | No direct stream resolver; official fallback only | No in-app stream offered. | `https://wrsu.org/` |

Notes:

- `server/services/gameMediaService.ts` keeps its verified-stream cache: a
  failed refresh never replaces a previously verified stream.
- The audio proxy (`/api/audio/proxy`) only accepts its allowlisted hosts. It does
  not bypass logins, subscriptions, geographic blocks or provider tokens. Rights
  to relay streams are still pending legal review in
  `docs/release-readiness-action-register.md`, section 8.
- WMUN and WMHW probe results depend on the VM network; the app now checks the
  stream before showing an in-app listen button instead of showing a dead player.
- Varsity Network, CMU All-Access and MainDigitalStream results depend on an
  active event. Off game day or outside a live window, the app returns the
  official provider link.

## School songs

`client/src/data/macSchoolSounds.ts` contains lyrics and metadata only; it
contains no audio recordings. `SchoolSoundCard` shows a play button only when a
school sound has an `audioUrl` that passes `hasAuthorizedSchoolAudio`. That check
requires a non-empty HTTPS URL. Without an authorized recording, the card stays
lyrics-only. When an approved recording is added, it uses the same global player
and stops any radio or podcast that is playing.

## Native audio configuration

- Dependency: `@smartcompanion/native-audio-player@^3.0.0` (installed 3.0.0).
  Requirements: iOS 16+ and Android API 26+. The project targets iOS 16 and
  Android minSdk 26.
- iOS `Info.plist`: `UIBackgroundModes` now includes `audio` and keeps
  `remote-notification`.
- iOS `ios/App/CapApp-SPM/Package.swift`: generated by `cap sync`; includes
  `SmartcompanionNativeAudioPlayer`.
- Android `android/capacitor.settings.gradle` and
  `android/app/capacitor.build.gradle`: generated by `cap sync`; include
  `smartcompanion-native-audio-player`.
- Android plugin manifest merges: `FOREGROUND_SERVICE`,
  `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `MODIFY_AUDIO_SETTINGS`, exported
  `app.smartcompanion.audio.AudioPlayerService` with foreground type
  `mediaPlayback` and intent filter `androidx.media3.session.MediaSessionService`,
  and exported `androidx.media3.session.MediaButtonReceiver` with
  `android.intent.action.MEDIA_BUTTON`.
- Native metadata: `NativeAudioPlayer.start` gets one item with `id` (track id),
  `title`, `subtitle` (show · host or live radio attribution), `audioUri`
  (track stream URL) and `imageUri` (artwork URL or empty string).
- Plugin events used: `audioPlayerChange` (`playing`, `paused`, `stopped`,
  `skipped`, `completed`), `progress`, `audioOutputChange`. State is resynced with
  `getState` when the app becomes visible.
- Pause mapping: the app marks its own pause call for 700 ms. A plugin `paused`
  event outside that window is treated as an interruption or remote pause and
  shows "Playback paused. Tap Play to continue." Output changes show "Playback
  paused when your audio output changed. Tap Play to continue." The app does not
  auto-resume after either event. When the lock screen or headphones send a Play
  command while the track is paused, the plugin resumes and emits `playing`; the
  controller accepts that event and updates the player state.
- Lock-screen and notification Play/Pause actions therefore work with the native
  plugin's `playing`/`paused` events. The automated checks simulate those events
  with a fake plugin; real device behavior is not verified.

### Plugin limits and caveats

- iOS uses the plugin's `.playAndRecord` audio session category. Routing and
  volume behavior must be checked on a physical iPhone.
- Lock-screen media controls come from the plugin's Now Playing metadata and
  remote command handlers. The plugin enables play, pause, toggle, scrub and
  next/previous commands. Its dedicated ±15-second remote skip buttons are
  disabled by the plugin. The plugin hardcodes `IsLiveStream` to false, so the
  system may present live radio as a finite item. Do not claim a live lock-screen
  badge.
- Incoming calls and other interruptions pause playback through the plugin, but
  the plugin does not auto-resume. The app keeps the track and waits for the
  user to tap Play.
- Every output route change pauses playback through the plugin. The app shows
  the friendly output-change notice and waits for the user to tap Play.
- Android uses a Media3 `MediaSessionService` with a foreground playback
  notification, audio focus handling and becoming-noisy pause. The plugin has no
  media browser service, so Android Auto browsing/control is not implemented.
- CarPlay is not configured: there is no CarPlay scene, entitlement or plugin
  bridge. Do not claim CarPlay support.
- The plugin rejects plain HTTP media URLs. Radio streams use HTTPS providers or
  the app's HTTPS API proxy. Podcast and school audio must use HTTPS URLs.
- Local playback controls stay in the app: the expanded global bar and podcast
  page provide seek, ±15-second skip and speed. System lock-screen/notification
  controls depend on the plugin's enabled commands above.
- The web engine is an `HTMLAudioElement`. It does not register the browser Media
  Session API, so browser lock-screen controls are not claimed.

## Verification

### Automated checks (local VM)

Commands run on the commit for this change:

- `npm run check` (TypeScript)
- `npm run build` (web app and API bundle)
- `npm run test:services` (existing service suite plus
  `scripts/verify-multimedia-playback.ts`)
- `npm run verify:deps`
- `npm run verify:data`

`scripts/verify-multimedia-playback.ts` is split into these regression groups:

1. Progress, completion, resume, rate and track helper rules.
2. Podcast duration and artwork parsing.
3. Live radio: no playing state before confirmation, 2 s/5 s/10 s backoff,
   stop after retries, online retry, stall reconnect and offline wait.
4. On-demand progress, resume, seek, skip, speed and restart restoration.
5. Episode completion, replay from 0 and partial/completed state.
6. Radio ↔ podcast switching with engine stop before load, stale-event
   rejection and missing-URL protection.
7. Network interruption: buffering window, friendly error, saved place and
   online retry; autoplay-blocked retry.
8. Video/audio transition: pause before video, manual resume, interruption
   notice, output-change notice and live edge resume.
9. Pagehide flush, stop cleanup and destroy cleanup.
10. Navigation during playback in the real provider and hooks with a fake
    engine: the mini player state and saved progress survive a page change
    without touching the engine.
11. YouTube state parsing, embed URL flags and highlight page wiring (official
    link, gate, native fullscreen, return link, scroll restoration).
12. Native adapter with a fake plugin: metadata, seek from saved position,
    lock-screen pause/play mapping, output change, resync, completion and own
    pause filtering.
13. Static wiring and native config checks: lazy engine, no `new Audio` in the
    podcast page, authorized school song gate, iOS background audio mode, SPM
    package, Android Gradle module and merged plugin manifest.
14. Official fallback links, audio track builders and mocked radio provider
    resolution (WKZO, iHeart, Varsity no-event fallback, failed provider
    fallback).

### Native compilation (CI)

`.github/workflows/native-builds.yml` builds the Android debug APK and the iOS
simulator target on pushes to `main`. These are compile checks only; they do not
run the app or prove background audio behavior.

### Simulator testing

No simulator runtime test was recorded. The Linux VM has no macOS, Xcode, iOS
simulator or Android emulator. Native compilation through CI is the only
simulator-related evidence.

### Physical-device testing

Not performed. The following need a physical iPhone and Android device with
signed builds:

- background playback after minimizing and after locking the screen;
- lock-screen/notification controls and metadata;
- Bluetooth/headphone play, pause and disconnect behavior;
- incoming call and other interruptions, and manual resume afterward;
- output route changes;
- real speaker/earpiece routing and volume;
- CarPlay and Android Auto (not configured by the current plugin/project);
- native highlight fullscreen, rotation and exit/back behavior;
- production network behavior of live streams on cellular and Wi-Fi.

## Requirement status summary

| Requirement | Automated | Simulator | Physical device |
| --- | --- | --- | --- |
| One global audio player; one source at a time | PASS (controller + provider tests) | NOT VERIFIED | NOT VERIFIED |
| Continue audio across navigation | PASS (provider integration test + wiring) | NOT VERIFIED | NOT VERIFIED |
| Lazy media initialization; startup not delayed | PASS (lazy engine factory test) | NOT VERIFIED | NOT VERIFIED |
| Saved podcast progress, resume, completed vs partial | PASS (helper + controller tests) | NOT VERIFIED | NOT VERIFIED |
| Duration, elapsed time, seek, skip, speed | PASS (parser + controller + static UI checks) | NOT VERIFIED | NOT VERIFIED |
| No account required | PASS (local storage only, static check) | NOT VERIFIED | NOT VERIFIED |
| Radio audit and official fallback links | PASS for mocked resolution and static wiring; stream probes recorded above | NOT VERIFIED | NOT VERIFIED |
| No false active playback state | PASS (controller tests; native progress gated) | NOT VERIFIED | NOT VERIFIED |
| Reconnection and network recovery | PASS (controller tests) | NOT VERIFIED | NOT VERIFIED |
| Video audio handoff, official embed/link, return and scroll restore | PASS (helper + controller + static checks) | NOT VERIFIED | NOT VERIFIED |
| Native background audio, lock-screen controls, Bluetooth, interruptions, output recovery | Plugin wiring and event mapping PASS automated; device behavior NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| CarPlay / Android Auto | NOT CONFIGURED (not supported by current plugin/project) | NOT VERIFIED | NOT VERIFIED |
| Native iOS and Android compilation | See CI workflow result on the pushed commit | NOT VERIFIED (runtime) | NOT APPLICABLE |
