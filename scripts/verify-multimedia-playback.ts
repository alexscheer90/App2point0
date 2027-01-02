/**
 * Regression checks for the unified multimedia playback pass:
 * - one global audio controller for radio, podcasts and authorized school songs;
 * - no source reports playing until the engine confirms real playback;
 * - radio reconnect/backoff and offline handling, on-demand stall recovery;
 * - saved podcast progress, resume, completion, seeking, skipping and speed;
 * - switching radio <-> podcasts and simultaneous-playback prevention;
 * - navigation during playback (provider integration);
 * - video-to-audio transitions and YouTube embed state handling;
 * - native adapter metadata, lock-screen remote events and output changes;
 * - iOS/Android plugin wiring (audio background mode, foreground service);
 * - radio provider resolution and official fallback links;
 * - lazy media initialization and static screen wiring.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = dom.window;
globals.document = dom.window.document;
globals.HTMLElement = dom.window.HTMLElement;
globals.Node = dom.window.Node;
Object.defineProperty(dom.window.navigator, "onLine", { value: true, configurable: true });
Object.defineProperty(globals, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
globals.IS_REACT_ACT_ENVIRONMENT = true;

const ROOT = path.resolve(import.meta.dirname, "..");
const KEY = "maction.audio-progress.v1";

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function includesAll(label: string, source: string, needles: string[]) {
  for (const needle of needles) {
    assert.ok(source.includes(needle), `${label} should include: ${needle}`);
  }
}

// ---------------------------------------------------------------------------
// Shared playback helpers and client modules (loaded after JSDOM globals)
// ---------------------------------------------------------------------------
const audio = await import("../shared/audioPlayback");
const { createAudioController } = await import("../client/src/lib/audioController");
const { createNativeAudioEngine } = await import("../client/src/lib/nativeAudioEngine");
const {
  isYouTubePlayingState,
  youTubeEmbedUrl,
  youTubePlayerStateFromMessage,
  youTubeWatchUrl,
} = await import("../client/src/lib/youtubePlayback");
const {
  officialAudioLink,
  podcastTrackForEpisode,
  radioTrackForGame,
  schoolSoundTrack,
} = await import("../client/src/lib/audioTracks");
const {
  formatPodcastDuration,
  parsePodcastDurationSeconds,
  parsePodcastFeed,
} = await import("../client/src/services/podcastFeedParser");

type AudioTrack = import("../shared/audioPlayback").AudioTrack;
type AudioEngine = import("../shared/audioPlayback").AudioEngine;
type AudioEngineHandlers = import("../shared/audioPlayback").AudioEngineHandlers;
type AudioEngineLoadOptions = import("../shared/audioPlayback").AudioEngineLoadOptions;
type AudioPauseReason = import("../shared/audioPlayback").AudioPauseReason;
type AudioOutput = import("../shared/audioPlayback").AudioOutput;
type AudioProgressState = import("../shared/audioPlayback").AudioProgressState;
type AudioStorage = import("../shared/audioPlayback").AudioStorage;
type AudioEngineFactory = import("../shared/audioPlayback").AudioEngineFactory;
type Game = import("../shared/schema").Game;

const originalFetch = globalThis.fetch;

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function createMemoryStorage(seed: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    keys() {
      return Array.from(map.keys());
    },
  };
}

function createScheduler(start = 1_000_000) {
  let current = start;
  let nextHandle = 1;
  const tasks = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => current,
    schedule(fn: () => void, ms: number) {
      const handle = nextHandle++;
      tasks.set(handle, { at: current + Math.max(0, ms), fn });
      return handle;
    },
    cancel(handle: unknown) {
      tasks.delete(handle as number);
    },
    advance(ms: number) {
      const target = current + ms;
      let guard = 0;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const entry of tasks) {
          if (entry[1].at <= target && (!next || entry[1].at < next[1].at)) next = entry;
        }
        if (!next) break;
        tasks.delete(next[0]);
        current = Math.max(current, next[1].at);
        next[1].fn();
        if (++guard > 1000) throw new Error("runaway fake timers");
      }
      current = target;
    },
    pendingDelays() {
      return Array.from(tasks.values())
        .map((task) => Math.max(0, task.at - current))
        .sort((a, b) => a - b);
    },
  };
}

function createFakeEngine() {
  let handlers: AudioEngineHandlers | null = null;
  let currentId: string | null = null;
  const calls: string[] = [];
  const loads: Array<{ track: AudioTrack; options: AudioEngineLoadOptions }> = [];

  const engine = {
    calls,
    loads,
    setHandlers(next: AudioEngineHandlers) {
      handlers = next;
    },
    load(track: AudioTrack, options: AudioEngineLoadOptions) {
      calls.push(`load:${track.id}`);
      loads.push({ track, options });
      currentId = track.id;
      return Promise.resolve();
    },
    play() {
      calls.push(`play:${currentId ?? "none"}`);
      return Promise.resolve();
    },
    pause() {
      calls.push(`pause:${currentId ?? "none"}`);
      return Promise.resolve();
    },
    stop() {
      calls.push(`stop:${currentId ?? "none"}`);
      currentId = null;
      return Promise.resolve();
    },
    seek(position: number) {
      calls.push(`seek:${position}`);
      return Promise.resolve();
    },
    setRate(rate: number) {
      calls.push(`rate:${rate}`);
      return Promise.resolve();
    },
    resync() {
      calls.push("resync");
      return Promise.resolve();
    },
    destroy() {
      calls.push("destroy");
      currentId = null;
      return Promise.resolve();
    },
    getCurrentId: () => currentId,
    getHandlers: () => handlers,
    emitPlaying(id = currentId ?? "") {
      handlers?.onPlaying(id);
    },
    emitProgress(position: number, duration: number, id = currentId ?? "") {
      handlers?.onProgress(id, position, duration);
    },
    emitPaused(reason: AudioPauseReason, id = currentId ?? "") {
      handlers?.onPaused(id, reason);
    },
    emitEnded(id = currentId ?? "") {
      handlers?.onEnded(id);
    },
    emitError(error: unknown, id = currentId ?? "") {
      handlers?.onError(id, error);
    },
    emitOutput(output: AudioOutput) {
      handlers?.onOutputChange?.(output);
    },
  };
  return engine;
}

type FakeEngine = ReturnType<typeof createFakeEngine>;

function createHarness(options: {
  storage?: ReturnType<typeof createMemoryStorage>;
  engine?: FakeEngine;
  storageKey?: string;
  engineFactory?: AudioEngineFactory;
} = {}) {
  const engine = options.engine ?? createFakeEngine();
  const scheduler = createScheduler();
  const storage = options.storage ?? createMemoryStorage();
  const flags = { online: true, hidden: false };
  let factoryCalls = 0;
  const controller = createAudioController({
    engineFactory:
      options.engineFactory ??
      (() => {
        factoryCalls += 1;
        return engine;
      }),
    storage,
    storageKey: options.storageKey ?? KEY,
    now: scheduler.now,
    schedule: scheduler.schedule,
    cancel: scheduler.cancel,
    isOnline: () => flags.online,
    isPageHidden: () => flags.hidden,
  });
  return {
    controller,
    engine,
    scheduler,
    storage,
    flags,
    factoryCalls: () => factoryCalls,
  };
}

function radioTrack(overrides: Partial<Parameters<typeof audio.createRadioTrack>[0]> = {}) {
  return audio.createRadioTrack({
    gameId: "game-radio-1",
    title: "Ohio at Toledo",
    provider: "WKZO",
    streamUrl: "https://example.test/radio.mp3",
    externalUrl: "https://wkzo.com/listen",
    externalLabel: "Open on WKZO",
    ...overrides,
  });
}

function podcastTrack(
  overrides: Partial<Parameters<typeof audio.createPodcastTrack>[0]> = {},
) {
  return audio.createPodcastTrack({
    showId: "mac-sports-connection",
    showName: "MAC Sports Connection",
    host: "Andy Sneddon",
    episodeId: "episode-1",
    title: "Episode One",
    audioUrl: "https://example.test/episode-1.mp3",
    artworkUrl: "https://example.test/art.jpg",
    durationSeconds: 600,
    externalUrl: "https://example.test/show",
    externalLabel: "Open show page",
    ...overrides,
  });
}

async function settle(rounds = 2) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

// ---------------------------------------------------------------------------
// Native plugin fake (mirrors @smartcompanion/native-audio-player events)
// ---------------------------------------------------------------------------
function createFakeNativePlugin() {
  const listeners = new Map<string, Set<(data: any) => void>>();
  const calls: Array<{ method: string; args?: any; position?: number; value?: number }> = [];
  let snapshot: { id: string; state: string; position: number; duration: number } = {
    id: "",
    state: "stopped",
    position: 0,
    duration: 0,
  };

  function emit(event: string, data: unknown) {
    for (const listener of Array.from(listeners.get(event) ?? [])) {
      listener(data);
    }
  }

  function addListener(event: string, listener: (data: any) => void) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(listener);
    return Promise.resolve({
      remove: () => {
        listeners.get(event)?.delete(listener);
        return Promise.resolve();
      },
    });
  }

  async function start(args: any) {
    calls.push({ method: "start", args });
    const item = args.items[0];
    snapshot = { id: item.id, state: "stopped", position: 0, duration: 0 };
  }

  async function play() {
    calls.push({ method: "play" });
    snapshot = { ...snapshot, state: "playing" };
    emit("audioPlayerChange", {
      id: snapshot.id,
      state: "playing",
      position: snapshot.position,
      duration: snapshot.duration,
    });
  }

  async function pause() {
    calls.push({ method: "pause" });
    snapshot = { ...snapshot, state: "paused" };
    emit("audioPlayerChange", {
      id: snapshot.id,
      state: "paused",
      position: snapshot.position,
      duration: snapshot.duration,
    });
  }

  async function stop() {
    calls.push({ method: "stop" });
    snapshot = { id: "", state: "stopped", position: 0, duration: 0 };
  }

  async function seekTo(args: { position: number }) {
    calls.push({ method: "seekTo", position: args.position });
    snapshot = { ...snapshot, position: args.position, state: "playing" };
    emit("audioPlayerChange", {
      id: snapshot.id,
      state: "playing",
      position: snapshot.position,
      duration: snapshot.duration,
    });
  }

  async function setRate(args: { value: number }) {
    calls.push({ method: "setRate", value: args.value });
  }

  async function getState() {
    calls.push({ method: "getState" });
    return { ...snapshot };
  }

  return {
    calls,
    addListener,
    start,
    play,
    pause,
    stop,
    seekTo,
    setRate,
    getState,
    emit,
    snapshot: () => ({ ...snapshot }),
    setSnapshotForTest(patch: Partial<typeof snapshot>) {
      snapshot = { ...snapshot, ...patch };
    },
  };
}

try {
  // =========================================================================
  // 1. Saved progress, completion and track helper rules
  // =========================================================================
  {
    assert.deepEqual(audio.parseAudioProgressState(null), {
      version: 1,
      episodes: {},
      rate: 1,
    });
    assert.deepEqual(audio.parseAudioProgressState("{broken"), {
      version: 1,
      episodes: {},
      rate: 1,
    });
    assert.deepEqual(audio.parseAudioProgressState(JSON.stringify({ version: 2 })), {
      version: 1,
      episodes: {},
      rate: 1,
    });

    const parsed = audio.parseAudioProgressState(
      JSON.stringify({
        version: 1,
        rate: 9,
        episodes: {
          ok: { position: 800, duration: 600, completed: false, updatedAt: 12 },
          nearEnd: { position: 595, duration: 600, completed: false, updatedAt: 12 },
          bad: { position: -1, duration: 600 },
          junk: "nope",
          __proto__: { position: 10, duration: 20, completed: true },
        },
      }),
    );
    assert.equal(parsed.rate, 2, "out-of-range playback speed is clamped");
    assert.equal(parsed.episodes.ok.position, 600, "saved position is clamped to duration");
    assert.equal(parsed.episodes.nearEnd.completed, true, "near-end progress loads as completed");
    assert.equal(parsed.episodes.bad, undefined);
    assert.equal(parsed.episodes.junk, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(parsed.episodes, "__proto__"), false);

    assert.equal(audio.shouldMarkEpisodeCompleted(580, 600), false);
    assert.equal(audio.shouldMarkEpisodeCompleted(582, 600), true, "97% counts as complete");
    assert.equal(audio.shouldMarkEpisodeCompleted(597, 600), true, "last 3 seconds counts as complete");
    assert.equal(audio.shouldMarkEpisodeCompleted(8, 10), false);
    assert.equal(audio.shouldMarkEpisodeCompleted(9.2, 10), true, "short clips complete at 90%");
    assert.equal(audio.shouldMarkEpisodeCompleted(0, 600), false);
    assert.equal(audio.shouldMarkEpisodeCompleted(1, 0), false);

    const partial = audio.recordEpisodeProgress(
      audio.createEmptyAudioProgressState(),
      "show::ep",
      30,
      600,
      100,
    );
    assert.equal(partial.changed, true);
    assert.equal(partial.episode?.completed, false);
    assert.equal(audio.resumePositionFor(partial.episode), 30, "partial episode resumes at saved place");
    assert.equal(
      audio.resumePositionFor({ position: 2, duration: 600, completed: false, updatedAt: 1 }),
      0,
      "under three seconds starts from the beginning",
    );

    const finished = audio.completeEpisodeProgress(partial.state, "show::ep", 600, 600, 200);
    assert.equal(finished.episode?.completed, true);
    assert.equal(finished.episode?.position, 600);
    assert.equal(audio.resumePositionFor(finished.episode), 0, "completed episodes replay from 0");
    assert.equal(
      audio.resumePositionFor({ position: 590, duration: 600, completed: false, updatedAt: 1 }),
      0,
      "near-end partial progress does not resume into the credits",
    );

    const stored = audio.withPlaybackRate(partial.state, 1.5);
    assert.equal(stored.rate, 1.5);
    assert.equal(audio.clampPlaybackRate(0.1), 0.5);
    assert.equal(audio.clampPlaybackRate("nope"), 1);
    assert.equal(JSON.parse(audio.serializeAudioProgressState(stored)).version, 1);
    assert.deepEqual(audio.PLAYBACK_RATES, [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);

    assert.equal(audio.hasAuthorizedSchoolAudio("https://example.test/song.mp3"), true);
    assert.equal(audio.hasAuthorizedSchoolAudio("http://example.test/song.mp3"), false);
    assert.equal(audio.hasAuthorizedSchoolAudio(""), false);
    assert.equal(audio.hasAuthorizedSchoolAudio(undefined), false);
    assert.equal(audio.hasAuthorizedSchoolAudio("not a url"), false);

    assert.equal(audio.formatAudioTime(65), "1:05");
    assert.equal(audio.formatAudioTime(3661), "1:01:01");
    assert.equal(audio.formatAudioTime(0), "0:00");
    assert.equal(
      audio.attributionLine({ subtitle: "MAC Sports Connection", provider: "Andy Sneddon" }),
      "MAC Sports Connection · Andy Sneddon",
    );
    assert.equal(audio.attributionLine({ subtitle: "Live radio", provider: "" }), "Live radio");
    assert.equal(audio.trackKindLabel({ category: "radio", kind: "live" }), "Live radio");
    assert.equal(audio.trackKindLabel({ category: "podcast", kind: "on_demand" }), "Podcast");
    assert.equal(audio.trackKindLabel({ category: "school_sound", kind: "on_demand" }), "School song");

    const builtRadio = radioTrack();
    assert.equal(builtRadio.id, "radio:game-radio-1");
    assert.equal(builtRadio.kind, "live");
    assert.equal(builtRadio.category, "radio");
    assert.equal(builtRadio.progressKey, undefined);
    assert.equal(builtRadio.subtitle, "Live radio");
    assert.equal(builtRadio.provider, "WKZO");
    assert.equal(builtRadio.externalUrl, "https://wkzo.com/listen");

    const builtPodcast = podcastTrack();
    assert.equal(builtPodcast.id, "podcast:mac-sports-connection::episode-1");
    assert.equal(builtPodcast.progressKey, "mac-sports-connection::episode-1");
    assert.equal(builtPodcast.kind, "on_demand");
    assert.equal(builtPodcast.artworkUrl, "https://example.test/art.jpg");
    assert.equal(builtPodcast.durationSeconds, 600);
    console.log("ok - progress, completion, resume and track helper rules");
  }

  // =========================================================================
  // 2. Podcast feed parsing: durations, artwork fallbacks, attribution data
  // =========================================================================
  {
    assert.equal(parsePodcastDurationSeconds("01:02:03"), 3723);
    assert.equal(parsePodcastDurationSeconds("45:30"), 2730);
    assert.equal(parsePodcastDurationSeconds("3725"), 3725);
    assert.equal(parsePodcastDurationSeconds("0"), undefined);
    assert.equal(parsePodcastDurationSeconds(""), undefined);
    assert.equal(parsePodcastDurationSeconds("1:2:3:4"), undefined);
    assert.equal(formatPodcastDuration(3723), "1:02:03");
    assert.equal(formatPodcastDuration(65), "1:05");
    assert.equal(formatPodcastDuration(undefined), "");

    const xml = `<?xml version="1.0"?>
      <rss><channel>
        <title>MAC Sports Connection</title>
        <description>Conference coverage</description>
        <link>https://example.test/show</link>
        <itunes:author>Andy Sneddon</itunes:author>
        <itunes:image href="https://example.test/channel-art.jpg" />
        <item>
          <title>Episode One</title>
          <guid isPermaLink="false">ep-1</guid>
          <pubDate>Fri, 01 Jan 2027 12:00:00 GMT</pubDate>
          <description>First episode</description>
          <enclosure url="https://example.test/ep-1.mp3" type="audio/mpeg" length="1" />
          <itunes:duration>01:02:03</itunes:duration>
          <itunes:image href="https://example.test/item-art.jpg" />
        </item>
        <item>
          <title>Episode Two</title>
          <guid isPermaLink="false">ep-2</guid>
          <enclosure url="https://example.test/ep-2.mp3" type="audio/mpeg" />
          <itunes:duration>45:30</itunes:duration>
        </item>
        <item>
          <title>Episode Three</title>
          <guid isPermaLink="false">ep-3</guid>
          <enclosure url="https://example.test/ep-3.mp3" type="audio/mpeg" />
        </item>
      </channel></rss>`;
    const parsed = parsePodcastFeed(xml);
    assert.equal(parsed.info.title, "MAC Sports Connection");
    assert.equal(parsed.info.author, "Andy Sneddon");
    assert.equal(parsed.info.imageUrl, "https://example.test/channel-art.jpg");
    assert.equal(parsed.episodes.length, 3);
    assert.equal(parsed.episodes[0].durationSeconds, 3723);
    assert.equal(parsed.episodes[0].duration, "1:02:03");
    assert.equal(parsed.episodes[0].imageUrl, "https://example.test/item-art.jpg");
    assert.equal(parsed.episodes[0].featured, true);
    assert.equal(parsed.episodes[1].durationSeconds, 2730);
    assert.equal(parsed.episodes[1].duration, "45:30");
    assert.equal(
      parsed.episodes[1].imageUrl,
      "https://example.test/channel-art.jpg",
      "episodes without their own artwork use the show artwork",
    );
    assert.equal(parsed.episodes[2].durationSeconds, undefined);
    assert.equal(parsed.episodes[2].duration, "Unknown");

    // Channel <image><url> still works and takes priority when no item art exists.
    const standardXml = `<rss><channel><title>Show</title><image><url>https://example.test/rss-art.jpg</url></image>
      <item><title>Ep</title><enclosure url="https://example.test/a.mp3" /></item></channel></rss>`;
    const standard = parsePodcastFeed(standardXml);
    assert.equal(standard.info.imageUrl, "https://example.test/rss-art.jpg");
    assert.equal(standard.episodes[0].imageUrl, "https://example.test/rss-art.jpg");
    console.log("ok - podcast duration and artwork parsing");
  }

  // =========================================================================
  // 3. Controller: lazy engine init, live confirmation, reconnect, offline
  // =========================================================================
  {
    const h = createHarness();
    assert.equal(h.factoryCalls(), 0, "no audio engine or player exists at startup");
    const radio = radioTrack();
    h.controller.play(radio);
    assert.equal(h.factoryCalls(), 1);
    assert.equal(h.engine.loads.length, 1);
    assert.equal(h.engine.loads[0].options.autoplay, true);
    assert.equal(h.engine.loads[0].options.startAt, 0);
    assert.equal(h.controller.getTransport().status, "loading");
    assert.notEqual(h.controller.getTransport().status, "playing", "load alone is not playback");

    // A load that never confirms must not show playing. Live retries use 2s/5s/10s.
    h.scheduler.advance(15_000);
    assert.equal(h.controller.getTransport().status, "reconnecting");
    assert.deepEqual(h.scheduler.pendingDelays(), [2_000]);
    h.scheduler.advance(1_999);
    assert.equal(h.engine.loads.length, 1);
    h.scheduler.advance(1);
    assert.equal(h.engine.loads.length, 2, "first live retry starts after 2s");

    h.scheduler.advance(15_000);
    assert.equal(h.controller.getTransport().status, "reconnecting");
    assert.deepEqual(h.scheduler.pendingDelays(), [5_000]);
    h.scheduler.advance(5_000);
    assert.equal(h.engine.loads.length, 3, "second live retry starts after 5s");

    h.scheduler.advance(15_000);
    assert.equal(h.controller.getTransport().status, "reconnecting");
    assert.deepEqual(h.scheduler.pendingDelays(), [10_000]);
    h.scheduler.advance(10_000);
    assert.equal(h.engine.loads.length, 4, "third live retry starts after 10s");

    h.scheduler.advance(15_000);
    assert.equal(h.controller.getTransport().status, "error");
    assert.match(h.controller.getTransport().errorMessage ?? "", /official listening link/i);
    assert.equal(h.controller.getSnapshot().currentTrack?.externalUrl, "https://wkzo.com/listen");
    assert.equal(h.scheduler.pendingDelays().length, 0, "no endless retry loop");

    // Connection return retries the live stream once.
    h.controller.handleOnline();
    assert.equal(h.engine.loads.length, 5);
    assert.equal(h.controller.getTransport().status, "loading");
    h.engine.emitProgress(12, 0);
    assert.equal(h.controller.getTransport().status, "playing", "moving playhead confirms live audio");
    assert.equal(h.controller.getTransport().errorMessage, null);

    // A confirmed stream that later stalls reconnects and resets backoff.
    h.engine.emitProgress(15, 0);
    h.scheduler.advance(8_000);
    assert.equal(h.controller.getTransport().status, "reconnecting");
    assert.deepEqual(h.scheduler.pendingDelays(), [2_000]);
    h.scheduler.advance(2_000);
    assert.equal(h.engine.loads.length, 6);
    h.engine.emitProgress(1, 0);
    assert.equal(h.controller.getTransport().status, "playing");
    console.log("ok - live radio confirms playback, reconnects with backoff and stops retrying");
  }

  {
    // Offline: wait for the online event instead of spinning through retries.
    const h = createHarness();
    const radio = radioTrack();
    h.flags.online = false;
    h.controller.play(radio);
    h.scheduler.advance(15_000);
    assert.equal(h.controller.getTransport().status, "reconnecting");
    assert.equal(h.controller.getTransport().errorMessage, null);
    assert.equal(h.scheduler.pendingDelays().length, 0, "offline radio does not schedule retries");
    h.scheduler.advance(60_000);
    assert.equal(h.engine.loads.length, 1);
    h.flags.online = true;
    h.controller.handleOnline();
    assert.equal(h.engine.loads.length, 2);
    h.engine.emitProgress(3, 0);
    assert.equal(h.controller.getTransport().status, "playing");
    console.log("ok - offline live radio waits for connection return");
  }

  {
    // Native-style playing event also confirms playback; without it nothing plays.
    const h = createHarness();
    const radio = radioTrack();
    h.controller.play(radio);
    h.engine.emitPlaying(radio.id);
    assert.equal(h.controller.getTransport().status, "playing");
    console.log("ok - engine playing event confirms playback");
  }

  // =========================================================================
  // 4. Controller: on-demand playback, saved progress, seek, skip, rate
  // =========================================================================
  {
    const h = createHarness();
    const track = podcastTrack();
    h.controller.play(track);
    assert.equal(h.engine.loads[0].options.startAt, 0);
    assert.equal(h.controller.getTransport().status, "loading");
    h.engine.emitProgress(10, 600);
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.controller.getPlayback().position, 10);
    assert.equal(h.controller.getPlayback().duration, 600);

    h.scheduler.advance(3_000);
    h.engine.emitProgress(40, 600);
    assert.equal(
      h.controller.getSavedProgress().episodes[track.progressKey!].position,
      40,
      "progress is saved while playing",
    );
    assert.equal(
      h.controller.getSavedProgress().episodes[track.progressKey!].completed,
      false,
    );
    assert.ok((h.storage.getItem(KEY) ?? "").includes(track.progressKey!), "progress reaches local storage");

    h.controller.pause();
    assert.equal(h.controller.getTransport().status, "paused");
    assert.ok(h.engine.calls.includes(`pause:${track.id}`));
    assert.equal(h.controller.getTransport().notice, null);

    h.controller.resume();
    assert.equal(h.controller.getTransport().status, "loading", "resume waits for confirmation");
    assert.ok(h.engine.calls.includes(`play:${track.id}`));
    h.engine.emitProgress(42, 600);
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.controller.getPlayback().position, 42);

    h.controller.seek(100);
    assert.equal(h.controller.getPlayback().position, 100);
    assert.ok(h.engine.calls.includes("seek:100"));
    h.controller.skip(-15);
    assert.ok(h.engine.calls.includes("seek:85"));
    assert.equal(h.controller.getPlayback().position, 85);
    h.controller.skip(15);
    assert.ok(h.engine.calls.includes("seek:100"));
    assert.equal(h.controller.getPlayback().position, 100);
    h.controller.seek(9999);
    assert.equal(h.controller.getPlayback().position, 600, "seek clamps to duration");
    h.controller.seek(-50);
    assert.equal(h.controller.getPlayback().position, 0, "seek clamps to start");

    h.controller.setRate(1.5);
    assert.equal(h.controller.getPlayback().rate, 1.5);
    assert.ok(h.engine.calls.includes("rate:1.5"));
    assert.equal(h.controller.getSavedProgress().rate, 1.5);
    assert.equal(JSON.parse(h.storage.getItem(KEY) ?? "{}").rate, 1.5);
    h.controller.setRate(5);
    assert.equal(h.controller.getPlayback().rate, 2, "speed is clamped");

    // Seek while paused saves the target and restarts from it on resume.
    h.controller.seek(200);
    h.scheduler.advance(500);
    h.engine.emitProgress(200, 600);
    h.controller.pause();
    h.controller.seek(240);
    assert.equal(h.controller.getTransport().status, "paused");
    assert.equal(h.controller.getPlayback().position, 240);
    assert.equal(h.controller.getSavedProgress().episodes[track.progressKey!].position, 240);
    const loadsBefore = h.engine.loads.length;
    h.controller.resume();
    await settle();
    assert.equal(h.engine.loads.length, loadsBefore + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 240, "paused seek resumes at the new place");

    // Saved progress survives an app restart (new controller, same storage).
    h.engine.emitProgress(241, 600);
    h.scheduler.advance(3_000);
    h.engine.emitProgress(260, 600);
    h.controller.destroy();
    assert.ok(h.engine.calls.includes("destroy"));
    const destroyedCalls = h.engine.calls.length;
    h.controller.play(track);
    assert.equal(h.engine.calls.length, destroyedCalls, "destroyed controller ignores play");

    const restart = createHarness({ storage: h.storage });
    assert.equal(restart.controller.getSavedProgress().rate, 2, "saved speed survives restart");
    restart.controller.play(podcastTrack());
    assert.equal(
      restart.engine.loads[0].options.startAt,
      260,
      "partial episode resumes from saved position after restart",
    );
    assert.equal(restart.engine.loads[0].options.rate, 2);
    console.log("ok - on-demand progress, resume, seek/skip, speed and restart restoration");
  }

  // =========================================================================
  // 5. Completion, replay and partial vs completed differentiation
  // =========================================================================
  {
    const h = createHarness();
    const track = podcastTrack();
    h.controller.play(track);
    h.engine.emitProgress(590, 600);
    assert.equal(
      h.controller.getSavedProgress().episodes[track.progressKey!].completed,
      true,
      "reaching the last few seconds marks the episode completed",
    );
    h.engine.emitEnded();
    assert.equal(h.controller.getTransport().status, "ended");
    assert.equal(h.controller.getPlayback().position, 600);
    assert.equal(h.controller.getPlayback().duration, 600);
    assert.ok(h.engine.calls.includes(`stop:${track.id}`), "ended playback releases the engine session");
    const saved = h.controller.getSavedProgress().episodes[track.progressKey!];
    assert.equal(saved.completed, true);
    assert.equal(saved.position, 600);

    // Replaying a completed episode starts at 0 and clears the completed mark.
    const loads = h.engine.loads.length;
    h.controller.resume();
    assert.equal(h.engine.loads.length, loads + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 0, "replay starts from the beginning");
    h.engine.emitProgress(5, 600);
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.controller.getSavedProgress().episodes[track.progressKey!].completed, false);

    // Explicit play() on the same ended track also replays from 0.
    h.engine.emitEnded();
    assert.equal(h.controller.getTransport().status, "ended");
    const beforePlayAgain = h.engine.loads.length;
    h.controller.play(track);
    assert.equal(h.engine.loads.length, beforePlayAgain + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 0);
    console.log("ok - episode completion, replay from start and partial/completed state");
  }

  // =========================================================================
  // 6. Radio <-> podcast switching and simultaneous playback prevention
  // =========================================================================
  {
    const h = createHarness();
    const radio = radioTrack();
    const first = podcastTrack();
    const second = podcastTrack({
      episodeId: "episode-2",
      title: "Episode Two",
      audioUrl: "https://example.test/episode-2.mp3",
    });

    h.controller.play(radio);
    h.engine.emitProgress(5, 0);
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.factoryCalls(), 1, "one engine instance for every source");

    const callsBeforeSwitch = h.engine.calls.length;
    h.controller.play(first);
    await settle();
    const switchCalls = h.engine.calls.slice(callsBeforeSwitch);
    assert.deepEqual(
      switchCalls.slice(0, 2),
      [`stop:${radio.id}`, `load:${first.id}`],
      "switching radio to podcast stops the radio before loading the episode",
    );
    assert.equal(h.controller.getTransport().currentTrack?.id, first.id);
    assert.equal(h.controller.getTransport().status, "loading", "the new source is not playing yet");

    // A late radio event must not revive the old source.
    h.engine.emitProgress(99, 0, radio.id);
    h.engine.emitPlaying(radio.id);
    assert.equal(h.controller.getTransport().status, "loading");
    assert.equal(h.controller.getTransport().currentTrack?.id, first.id);

    h.engine.emitProgress(15, 600);
    assert.equal(h.controller.getTransport().status, "playing");
    h.scheduler.advance(3_000);
    h.engine.emitProgress(30, 600);

    // Podcast -> another podcast.
    const callsBeforeSecond = h.engine.calls.length;
    h.controller.play(second);
    await settle();
    const secondCalls = h.engine.calls.slice(callsBeforeSecond);
    assert.deepEqual(secondCalls.slice(0, 2), [`stop:${first.id}`, `load:${second.id}`]);
    assert.equal(
      h.controller.getSavedProgress().episodes[first.progressKey!].position,
      30,
      "switching podcasts flushes the old episode's position",
    );
    h.engine.emitProgress(4, 900);
    assert.equal(h.controller.getTransport().status, "playing");

    // Podcast -> radio.
    const callsBeforeRadio = h.engine.calls.length;
    h.controller.play(radioTrack({ gameId: "game-radio-2", streamUrl: "https://example.test/radio2.mp3" }));
    await settle();
    const radioCalls = h.engine.calls.slice(callsBeforeRadio);
    assert.ok(radioCalls[0].startsWith("stop:"), "podcast stops before the new live stream loads");
    assert.ok(radioCalls[1].startsWith("load:radio:game-radio-2"));
    assert.equal(h.controller.getTransport().status, "loading");
    h.engine.emitProgress(2, 0, "radio:game-radio-2");
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.factoryCalls(), 1, "switching never creates a second engine");

    // Missing audio URL must stop the old source too, never leave it playing.
    const callsBeforeEmpty = h.engine.calls.length;
    h.controller.play(radioTrack({ gameId: "broken", streamUrl: "" }));
    const emptyCalls = h.engine.calls.slice(callsBeforeEmpty);
    assert.ok(emptyCalls.some((call) => call.startsWith("stop:")), "broken selection stops current audio");
    assert.ok(!emptyCalls.some((call) => call.startsWith("load:")), "nothing loads for a missing URL");
    assert.equal(h.controller.getTransport().status, "error");
    assert.match(h.controller.getTransport().errorMessage ?? "", /official listening link/i);
    assert.equal(h.engine.getCurrentId(), null);
    console.log("ok - radio/podcast switching stops the old source and blocks simultaneous playback");
  }

  {
    // Rapid switches while an async engine is still loading only load the last track.
    const engine = createFakeEngine();
    let resolveEngine!: (value: AudioEngine) => void;
    const enginePromise = new Promise<AudioEngine>((resolve) => {
      resolveEngine = resolve;
    });
    let factoryCalls = 0;
    const scheduler = createScheduler();
    const controller = createAudioController({
      engineFactory: () => {
        factoryCalls += 1;
        return enginePromise;
      },
      storage: createMemoryStorage(),
      now: scheduler.now,
      schedule: scheduler.schedule,
      cancel: scheduler.cancel,
    });
    const first = radioTrack({ gameId: "async-a" });
    const second = podcastTrack({ episodeId: "async-b" });
    controller.play(first);
    controller.play(second);
    resolveEngine(engine);
    await settle();
    assert.equal(factoryCalls, 1);
    assert.deepEqual(
      engine.loads.map((entry) => entry.track.id),
      [second.id],
      "only the latest selection loads after the engine becomes ready",
    );
    assert.equal(controller.getTransport().status, "loading");
    console.log("ok - late engine creation loads only the newest selection");
  }

  // =========================================================================
  // 7. Network interruptions: on-demand stall, errors and recovery
  // =========================================================================
  {
    const h = createHarness();
    const track = podcastTrack();
    h.controller.play(track);
    h.engine.emitProgress(30, 600);
    assert.equal(h.controller.getTransport().status, "playing");

    // Mid-episode buffering: never keep saying playing while the playhead is stuck.
    h.scheduler.advance(8_000);
    assert.equal(h.controller.getTransport().status, "loading");
    assert.equal(h.controller.getTransport().errorMessage, null);
    h.engine.emitProgress(31, 600);
    assert.equal(h.controller.getTransport().status, "playing", "buffering can recover within the second window");

    h.engine.emitProgress(50, 600);
    h.scheduler.advance(8_000);
    assert.equal(h.controller.getTransport().status, "loading");
    h.scheduler.advance(8_000);
    assert.equal(h.controller.getTransport().status, "error");
    assert.match(h.controller.getTransport().errorMessage ?? "", /Could not play this episode/);
    assert.doesNotMatch(h.controller.getTransport().errorMessage ?? "", /StallError|timeout|undefined/i);
    assert.equal(
      h.controller.getSavedProgress().episodes[track.progressKey!].position,
      50,
      "a failed episode keeps its place",
    );

    // Online event retries once from the saved place.
    const loads = h.engine.loads.length;
    h.controller.handleOnline();
    assert.equal(h.engine.loads.length, loads + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 50);
    assert.equal(h.controller.getTransport().status, "loading");
    h.engine.emitProgress(52, 600);
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.controller.getTransport().errorMessage, null);

    // Direct network error.
    h.controller.pause();
    const resumeLoads = h.engine.loads.length;
    h.controller.resume();
    assert.equal(h.engine.loads.length, resumeLoads, "pause then resume reuses the loaded episode");
    h.engine.emitProgress(60, 600);
    h.engine.emitError(Object.assign(new Error("socket hang up"), { name: "NetworkError" }));
    assert.equal(h.controller.getTransport().status, "error");
    assert.match(h.controller.getTransport().errorMessage ?? "", /Could not play this episode/);
    assert.equal(h.engine.getCurrentId(), null, "failed session is released");
    const beforeOnline = h.engine.loads.length;
    h.controller.handleOnline();
    assert.equal(h.engine.loads.length, beforeOnline + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 60);

    // Autoplay blocked -> friendly tap-to-play message and manual retry.
    h.engine.emitError(Object.assign(new Error("play blocked"), { name: "NotAllowedError" }));
    assert.equal(h.controller.getTransport().status, "error");
    assert.match(h.controller.getTransport().errorMessage ?? "", /Tap play to start audio/);
    const retryLoads = h.engine.loads.length;
    h.controller.retry();
    assert.equal(h.engine.loads.length, retryLoads + 1);
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 60, "retry resumes from the saved place");
    console.log("ok - on-demand buffering, friendly errors and online recovery");
  }

  // =========================================================================
  // 8. Video -> audio transitions and remote/output pause handling
  // =========================================================================
  {
    const h = createHarness();
    const track = podcastTrack();
    h.controller.play(track);
    h.engine.emitProgress(20, 600);

    // Video starts: pause audio and wait for the user to resume after the video.
    h.controller.pause();
    assert.equal(h.controller.getTransport().status, "paused");
    assert.ok(h.engine.calls.includes(`pause:${track.id}`));
    h.controller.resume();
    assert.equal(h.controller.getTransport().status, "loading");
    h.engine.emitProgress(21, 600);
    assert.equal(h.controller.getTransport().status, "playing");

    // Phone call / headphone pause from the engine.
    h.engine.emitPaused("interruption");
    assert.equal(h.controller.getTransport().status, "paused");
    assert.match(h.controller.getTransport().notice ?? "", /Tap Play to continue/);
    h.controller.resume();
    h.engine.emitPlaying();
    assert.equal(h.controller.getTransport().status, "playing");
    assert.equal(h.controller.getTransport().notice, null);

    // Lock-screen or headphone Play resumes the engine without the app UI.
    h.engine.emitPaused("interruption");
    assert.equal(h.controller.getTransport().status, "paused");
    h.engine.emitPlaying();
    assert.equal(h.controller.getTransport().status, "playing", "remote Play updates the app state");
    assert.equal(h.controller.getTransport().notice, null);

    // Output device change: pause with a friendly notice; user resumes manually.
    h.engine.emitOutput("external");
    assert.equal(h.controller.getTransport().status, "paused");
    assert.match(h.controller.getTransport().notice ?? "", /audio output changed/);
    h.controller.resume();
    h.engine.emitPlaying();
    assert.equal(h.controller.getTransport().status, "playing");

    h.engine.emitPaused("output");
    assert.equal(h.controller.getTransport().status, "paused");
    assert.match(h.controller.getTransport().notice ?? "", /audio output changed/);

    // A paused live stream resumes at the live edge (fresh load), never stale buffer.
    const live = radioTrack();
    h.controller.play(live);
    await settle();
    h.engine.emitProgress(4, 0);
    h.controller.pause();
    const pauseCalls = h.engine.calls.length;
    h.controller.resume();
    await settle();
    assert.equal(h.controller.getTransport().status, "loading");
    const resumeCalls = h.engine.calls.slice(pauseCalls);
    assert.ok(resumeCalls.includes(`stop:${live.id}`));
    assert.ok(resumeCalls.includes(`load:${live.id}`));
    assert.equal(h.engine.loads.at(-1)?.options.startAt, 0);
    console.log("ok - video/audio handoff, interruption pause, output change and live resume");
  }

  // =========================================================================
  // 9. Stop/destroy cleanup and pagehide flush
  // =========================================================================
  {
    const h = createHarness();
    const track = podcastTrack();
    h.controller.play(track);
    h.engine.emitProgress(18, 600);
    h.scheduler.advance(3_000);
    h.engine.emitProgress(25, 600);
    h.controller.handlePageHide();
    assert.equal(h.controller.getSavedProgress().episodes[track.progressKey!].position, 25);

    h.controller.stop();
    assert.equal(h.controller.getTransport().status, "idle");
    assert.equal(h.controller.getTransport().currentTrack, null);
    assert.equal(h.controller.getPlayback().position, 0);
    assert.equal(h.controller.getPlayback().duration, 0);
    assert.equal(h.engine.getCurrentId(), null);
    assert.ok(h.engine.calls.includes(`stop:${track.id}`));

    // Destroy while playing flushes the current place and destroys the engine.
    h.controller.play(podcastTrack({ episodeId: "episode-destroy" }));
    h.engine.emitProgress(35, 600);
    h.scheduler.advance(3_000);
    h.engine.emitProgress(44, 600);
    h.controller.destroy();
    assert.equal(h.controller.getSavedProgress().episodes["mac-sports-connection::episode-destroy"].position, 44);
    assert.ok(h.engine.calls.includes("destroy"));
    const callsAfterDestroy = h.engine.calls.length;
    h.controller.play(track);
    assert.equal(h.engine.calls.length, callsAfterDestroy, "destroyed controller does nothing");
    console.log("ok - pagehide flush, stop cleanup and destroy cleanup");
  }

  // =========================================================================
  // 10. Navigation during playback (provider + hooks integration)
  // =========================================================================
  {
    const React = await import("react");
    const { act } = React;
    const { createRoot } = await import("react-dom/client");
    const {
      AudioPlayerProvider,
      useAudioPlayback,
      useAudioSavedProgress,
      useAudioTransport,
    } = await import("../client/src/context/AudioPlayerContext");

    const engine = createFakeEngine();
    const scheduler = createScheduler();
    const storage = createMemoryStorage();
    const controller = createAudioController({
      engineFactory: () => engine,
      storage,
      now: scheduler.now,
      schedule: scheduler.schedule,
      cancel: scheduler.cancel,
    });
    const track = podcastTrack();
    type TransportApi = ReturnType<typeof useAudioTransport>;
    let pageApi: TransportApi | null = null;

    function PageA() {
      const audioState = useAudioTransport();
      pageApi = audioState;
      return React.createElement(
        "div",
        { id: "page-a" },
        `${audioState.status}|${audioState.currentTrack?.title ?? "none"}`,
      );
    }

    function PageB() {
      const audioState = useAudioTransport();
      const playback = useAudioPlayback();
      const saved = useAudioSavedProgress();
      const savedPosition = saved.episodes[track.progressKey!]?.position ?? 0;
      return React.createElement(
        "div",
        { id: "page-b" },
        `${audioState.status}|${audioState.currentTrack?.title ?? "none"}|${playback.position}|${savedPosition}`,
      );
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          AudioPlayerProvider,
          { controller },
          React.createElement(PageA),
        ),
      );
    });
    await act(async () => {
      pageApi!.play(track);
    });
    assert.match(container.textContent ?? "", /^loading\|Episode One$/);

    await act(async () => {
      engine.emitProgress(10, 600);
    });
    assert.match(container.textContent ?? "", /^playing\|Episode One$/);
    await act(async () => {
      scheduler.advance(3_000);
      engine.emitProgress(47, 600);
    });
    const callsBeforeNavigate = engine.calls.length;

    // Navigate to another page while audio plays: no pause, stop or restart.
    await act(async () => {
      root.render(
        React.createElement(
          AudioPlayerProvider,
          { controller },
          React.createElement(PageB),
        ),
      );
    });
    assert.match(
      container.textContent ?? "",
      /^playing\|Episode One\|47\|47$/,
      "the new page sees live playback and saved progress",
    );
    assert.equal(engine.getCurrentId(), track.id);
    assert.equal(engine.calls.length, callsBeforeNavigate, "navigation does not touch audio playback");

    await act(async () => {
      root.unmount();
    });
    assert.ok(engine.calls.includes("destroy"), "leaving the app tears down the engine");
    assert.equal(
      JSON.parse(storage.getItem(KEY) ?? "{}").episodes?.[track.progressKey!]?.position,
      47,
      "saved progress survives provider teardown",
    );
    container.remove();
    console.log("ok - navigation during playback keeps audio running and progress saved");
  }

  // =========================================================================
  // 11. YouTube helper and video page wiring
  // =========================================================================
  {
    assert.equal(youTubePlayerStateFromMessage(JSON.stringify({ event: "onStateChange", info: 1 })), 1);
    assert.equal(
      youTubePlayerStateFromMessage(JSON.stringify({ event: "infoDelivery", info: { playerState: 3, currentTime: 1 } })),
      3,
    );
    assert.equal(youTubePlayerStateFromMessage({ playerState: 0 }), 0);
    assert.equal(youTubePlayerStateFromMessage("not json"), null);
    assert.equal(youTubePlayerStateFromMessage({ event: "infoDelivery", info: {} }), null);
    assert.equal(isYouTubePlayingState(1), true);
    assert.equal(isYouTubePlayingState(3), true);
    assert.equal(isYouTubePlayingState(2), false);
    assert.equal(isYouTubePlayingState(null), false);
    const embed = youTubeEmbedUrl("abc123", "https://mobile-maction.example");
    assert.ok(embed.startsWith("https://www.youtube.com/embed/abc123?"));
    assert.match(embed, /enablejsapi=1/);
    assert.match(embed, /rel=0/);
    assert.match(embed, /autoplay=1/);
    assert.match(embed, /origin=https%3A%2F%2Fmobile-maction\.example/);
    assert.equal(youTubeWatchUrl("abc123"), "https://www.youtube.com/watch?v=abc123");

    const highlight = read("client/src/pages/HighlightPlayerPage.tsx");
    includesAll("HighlightPlayerPage", highlight, [
      "useAudioTransport",
      "pauseAudio()",
      "YoutubePlayer.initialize",
      "fullscreen: true",
      "youTubeEmbedUrl",
      "youTubeWatchUrl",
      "youTubePlayerStateFromMessage",
      "isYouTubePlayingState",
      "event.source !== frame.contentWindow",
      "allowFullScreen",
      "Open on YouTube",
      "Return to the highlight feed",
      "Highlight not listed",
      "Back to Highlights",
      "MAC_YOUTUBE_URL",
      "webStarted ? (",
      "Tap to play highlight video",
    ]);
    const nativeStart = highlight.slice(
      highlight.indexOf("const playInNativeApp"),
      highlight.indexOf("const startWebVideo"),
    );
    assert.ok(nativeStart.length > 0);
    assert.ok(
      nativeStart.indexOf("pauseAudio()") >= 0 &&
        nativeStart.indexOf("pauseAudio()") < nativeStart.indexOf("YoutubePlayer.initialize"),
      "native video pauses audio before the player opens",
    );
    const webStart = highlight.slice(
      highlight.indexOf("const startWebVideo"),
      highlight.indexOf("const announceEmbed"),
    );
    assert.ok(webStart.length > 0);
    assert.ok(
      webStart.indexOf("pauseAudio()") >= 0 &&
        webStart.indexOf("pauseAudio()") < webStart.indexOf("setWebStarted(true)"),
      "web embed pauses audio before the iframe can load",
    );
    const appSource = read("client/src/App.tsx");
    includesAll("App", appSource, [
      "<AudioPlayerProvider>",
      "<AudioPlayerBar />",
      "scrollPositions.current[location]",
      "mainRef.current?.scrollTo(0, scrollPositions.current[location] ?? 0)",
      "ErrorBoundary key={location}",
    ]);
    assert.ok(
      appSource.indexOf("<AudioPlayerProvider>") < appSource.indexOf("<Switch>"),
      "audio provider lives above the router",
    );
    assert.ok(
      appSource.indexOf("</main>") < appSource.indexOf("<AudioPlayerBar />"),
      "mini player sits outside the routed content",
    );
    console.log("ok - YouTube embed state handling and video-to-audio page wiring");
  }

  // =========================================================================
  // 12. Native adapter: plugin mapping, lock-screen events, output changes
  // =========================================================================
  {
    const plugin = createFakeNativePlugin();
    const engine = await createNativeAudioEngine(async () => ({
      NativeAudioPlayer: plugin as any,
    }));
    const handlers: {
      playing: string[];
      paused: Array<{ id: string; reason?: string }>;
      ended: string[];
      progress: Array<{ id: string; position: number; duration: number }>;
      output: string[];
      errors: string[];
    } = { playing: [], paused: [], ended: [], progress: [], output: [], errors: [] };
    engine.setHandlers({
      onPlaying: (id) => handlers.playing.push(id),
      onPaused: (id, reason) => handlers.paused.push({ id, reason }),
      onEnded: (id) => handlers.ended.push(id),
      onError: (id) => handlers.errors.push(id),
      onProgress: (id, position, duration) => handlers.progress.push({ id, position, duration }),
      onOutputChange: (output) => handlers.output.push(output),
    });

    const track = podcastTrack();
    await engine.load(track, { startAt: 120, rate: 1.25, autoplay: true });
    const startCall = plugin.calls.find((call) => call.method === "start");
    assert.ok(startCall?.args?.items?.[0], "native start receives a media item");
    const item = startCall!.args.items[0];
    assert.equal(item.id, track.id);
    assert.equal(item.title, "Episode One");
    assert.equal(item.subtitle, "MAC Sports Connection · Andy Sneddon");
    assert.equal(item.audioUri, track.streamUrl);
    assert.equal(item.imageUri, track.artworkUrl);
    assert.ok(plugin.calls.some((call) => call.method === "setRate" && call.value === 1.25));
    assert.ok(plugin.calls.some((call) => call.method === "seekTo" && call.position === 120));
    assert.equal(plugin.snapshot().state, "playing", "seekTo resumes from the saved position");
    assert.deepEqual(handlers.playing, [track.id]);
    assert.deepEqual(handlers.progress, [], "seek confirmation is not reported as progress");

    // Progress only counts while the plugin reports playing.
    plugin.emit("progress", { id: track.id, position: 121, duration: 600 });
    assert.deepEqual(handlers.progress, [{ id: track.id, position: 121, duration: 600 }]);

    // Lock-screen / headphone pause arrives as an interruption; remote play resumes.
    plugin.emit("audioPlayerChange", {
      id: track.id,
      state: "paused",
      position: 121,
      duration: 600,
    });
    assert.deepEqual(handlers.paused.at(-1), { id: track.id, reason: "interruption" });
    plugin.emit("progress", { id: track.id, position: 500, duration: 600 });
    assert.equal(handlers.progress.length, 1, "paused native progress is ignored");

    plugin.emit("audioPlayerChange", {
      id: track.id,
      state: "playing",
      position: 121,
      duration: 600,
    });
    assert.equal(handlers.playing.at(-1), track.id);

    // Output route change and resync against the plugin's current state.
    plugin.emit("audioOutputChange", { output: "speaker" });
    assert.deepEqual(handlers.output, ["speaker"]);
    await engine.resync();
    plugin.setSnapshotForTest({ state: "paused" });
    await engine.resync();
    assert.deepEqual(handlers.paused.at(-1), { id: track.id, reason: "external" });

    // A track without artwork passes an empty imageUri (plugin requires a string).
    plugin.calls.length = 0;
    const live = radioTrack();
    await engine.load(live, { startAt: 0, rate: 1, autoplay: true });
    const liveItem = plugin.calls.find((call) => call.method === "start")!.args.items[0];
    assert.equal(liveItem.imageUri, "");
    assert.equal(liveItem.subtitle, "Live radio · WKZO");
    assert.ok(plugin.calls.some((call) => call.method === "play"));

    await engine.destroy();
    assert.ok(plugin.calls.some((call) => call.method === "stop"));
    console.log("ok - native adapter metadata, lock-screen events, resync and output changes");
  }

  {
    // Native adapter through the controller: remote pause, output change, resync.
    const plugin = createFakeNativePlugin();
    const scheduler = createScheduler();
    const storage = createMemoryStorage();
    const controller = createAudioController({
      engineFactory: () => createNativeAudioEngine(async () => ({ NativeAudioPlayer: plugin as any })),
      storage,
      now: scheduler.now,
      schedule: scheduler.schedule,
      cancel: scheduler.cancel,
    });
    const track = podcastTrack();
    controller.play(track);
    await settle();
    assert.equal(controller.getTransport().status, "playing");
    plugin.emit("progress", { id: track.id, position: 30, duration: 600 });
    assert.equal(controller.getPlayback().position, 30);

    // Phone call / lock-screen pause.
    plugin.emit("audioPlayerChange", {
      id: track.id,
      state: "paused",
      position: 30,
      duration: 600,
    });
    assert.equal(controller.getTransport().status, "paused");
    assert.match(controller.getTransport().notice ?? "", /Tap Play to continue/);

    // Output route change after the pause updates the friendly notice.
    plugin.emit("audioOutputChange", { output: "speaker" });
    assert.match(controller.getTransport().notice ?? "", /audio output changed/);

    // User resumes; remote play comes from the plugin.
    controller.resume();
    await settle();
    assert.equal(controller.getTransport().status, "playing");
    assert.equal(controller.getTransport().notice, null);

    // App returns from background: resync sees a paused plugin and updates the UI.
    plugin.setSnapshotForTest({ state: "paused" });
    controller.handleAppVisible();
    await settle();
    assert.equal(controller.getTransport().status, "paused");
    assert.match(controller.getTransport().notice ?? "", /Tap Play to continue/);

    controller.resume();
    await settle();
    assert.equal(controller.getTransport().status, "playing");
    plugin.emit("audioPlayerChange", {
      id: track.id,
      state: "completed",
      position: 600,
      duration: 600,
    });
    assert.equal(controller.getTransport().status, "ended");
    assert.equal(controller.getSavedProgress().episodes[track.progressKey!].completed, true);

    // User pause goes through the engine and ignores its own pause echo.
    controller.play(podcastTrack({ episodeId: "episode-native-2" }));
    await settle();
    assert.equal(controller.getTransport().status, "playing");
    controller.pause();
    await settle();
    assert.equal(controller.getTransport().status, "paused");
    assert.equal(controller.getTransport().notice, null);

    // Lock-screen Play after an app pause: the plugin resumes and emits playing.
    const activeId = plugin.snapshot().id;
    plugin.setSnapshotForTest({ state: "playing" });
    plugin.emit("audioPlayerChange", {
      id: activeId,
      state: "playing",
      position: 0,
      duration: 600,
    });
    assert.equal(controller.getTransport().status, "playing", "lock-screen Play resumes playback state");
    plugin.emit("progress", { id: activeId, position: 2, duration: 600 });
    assert.equal(controller.getPlayback().position, 2);
    controller.destroy();
    await settle();
    console.log("ok - native playback through controller handles background, interruption and completion");
  }

  // =========================================================================
  // 13. Static media wiring and native configuration
  // =========================================================================
  {
    const contextSource = read("client/src/context/AudioPlayerContext.tsx");
    includesAll("AudioPlayerContext", contextSource, [
      "useSyncExternalStore",
      "Capacitor.isNativePlatform() ? createNativeAudioEngine() : createWebAudioEngine()",
      "window.addEventListener(\"online\", onOnline)",
      "window.addEventListener(\"pagehide\", onPageHide)",
      "document.addEventListener(\"visibilitychange\", onVisibility)",
      "controller.destroy()",
      "setRate: controller.setRate",
    ]);

    const barSource = read("client/src/components/AudioPlayerBar.tsx");
    includesAll("AudioPlayerBar", barSource, [
      "aria-label=\"Audio player\"",
      "Live Audio",
      "Connecting…",
      "Reconnecting…",
      "Audio unavailable",
      "Episode complete",
      "AudioSeekBar",
      "AudioSkipButtons",
      "PlaybackSpeedSelect",
      "app-audio-external",
      "Stop audio",
      "attributionLine",
    ]);

    const podcastSource = read("client/src/pages/PodcastPage.tsx");
    assert.ok(!podcastSource.includes("new Audio("), "PodcastPage no longer creates its own audio element");
    includesAll("PodcastPage", podcastSource, [
      "useAudioTransport",
      "useAudioSavedProgress",
      "useAudioPlayback",
      "podcastTrackForEpisode",
      "Resume at",
      "Completed",
      "Progress is saved on this device. No account needed.",
      "AudioSeekBar",
      "AudioSkipButtons",
      "PlaybackSpeedSelect",
      "CurrentEpisodeControls",
      "ShowRateControl",
      "episode-controls",
    ]);

    const soundSource = read("client/src/components/SchoolSoundCard.tsx");
    includesAll("SchoolSoundCard", soundSource, [
      "schoolSoundTrack",
      "useAudioTransport",
      "{track && (",
      "const handleAudio",
    ]);
    const soundData = read("client/src/data/macSchoolSounds.ts");
    includesAll("macSchoolSounds", soundData, ["audioUrl"]);

    const liveCard = read("client/src/components/LiveGameCard.tsx");
    includesAll("LiveGameCard", liveCard, [
      "useAudioTransport",
      "radioTrackForGame",
      "officialAudioLink",
      "fallbackLink",
    ]);
    const gameDetails = read("client/src/pages/GameDetails.tsx");
    includesAll("GameDetails", gameDetails, [
      "useAudioTransport",
      "radioTrackForGame",
      "officialAudioLink",
      "audio.note",
      "official listening link",
    ]);

    const styles = read("client/src/theme/gameday.css");
    includesAll("gameday.css", styles, [
      ".app-audio-row",
      ".app-audio-panel",
      ".app-audio-seek",
      ".app-audio-skips",
      ".app-audio-rate",
      ".episode-badge",
      ".episode-controls",
      ".app-audio-external",
    ]);

    const mediaService = read("server/services/gameMediaService.ts");
    includesAll("gameMediaService", mediaService, [
      "https://www.wmhw.org/listen-online-mountain-915",
      "WMHW's official listening page",
      "The station stream did not respond",
      "probeAudioUrl(direct)",
    ]);

    const nativeEngineSource = read("client/src/lib/nativeAudioEngine.ts");
    includesAll("nativeAudioEngine", nativeEngineSource, [
      "\"audioPlayerChange\"",
      "\"progress\"",
      "\"audioOutputChange\"",
      "NativeAudioPlayer.start",
      "audioUri: track.streamUrl",
      "imageUri: track.artworkUrl || \"\"",
      "subtitle: attributionLine(track)",
      "NativeAudioPlayer.seekTo",
      "resync",
      "NativeAudioPlayer.getState",
      "destroy",
    ]);
    assert.ok(!nativeEngineSource.includes("new Audio"), "native adapter never creates an HTML audio element");
    const webEngineSource = read("client/src/lib/webAudioEngine.ts");
    includesAll("webAudioEngine", webEngineSource, [
      "new Audio()",
      "el.preload = \"none\"",
      "Math.abs(time - lastReportedTime) < PROGRESS_EPSILON",
      "handlers.onPaused(activeId, \"external\")",
    ]);
    const controllerSource = read("client/src/lib/audioController.ts");
    includesAll("audioController", controllerSource, [
      "Audio player was closed.",
      "AUDIO_RECONNECT_DELAYS_MS = [2_000, 5_000, 10_000]",
    ]);

    const pkg = JSON.parse(read("package.json"));
    assert.equal(pkg.dependencies["@smartcompanion/native-audio-player"], "^3.0.0");
    assert.ok(pkg.scripts["test:services"].includes("tsx scripts/verify-multimedia-playback.ts"));

    const infoPlist = read("ios/App/App/Info.plist");
    assert.match(
      infoPlist,
      /<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*?<string>audio<\/string>[\s\S]*?<\/array>/,
      "iOS Info.plist declares the audio background mode",
    );
    const packageSwift = read("ios/App/CapApp-SPM/Package.swift");
    includesAll("Package.swift", packageSwift, [
      "SmartcompanionNativeAudioPlayer",
      "node_modules/@smartcompanion/native-audio-player",
    ]);
    const androidSettings = read("android/capacitor.settings.gradle");
    includesAll("android/capacitor.settings.gradle", androidSettings, [
      "smartcompanion-native-audio-player",
      "node_modules/@smartcompanion/native-audio-player/android",
    ]);
    const androidBuild = read("android/app/capacitor.build.gradle");
    assert.ok(androidBuild.includes("implementation project(':smartcompanion-native-audio-player')"));
    const pluginManifestPath = path.join(
      ROOT,
      "node_modules/@smartcompanion/native-audio-player/android/src/main/AndroidManifest.xml",
    );
    assert.ok(fs.existsSync(pluginManifestPath), "native audio plugin is installed");
    const pluginManifest = fs.readFileSync(pluginManifestPath, "utf8");
    includesAll("native audio plugin manifest", pluginManifest, [
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "app.smartcompanion.audio.AudioPlayerService",
      "android:foregroundServiceType=\"mediaPlayback\"",
      "androidx.media3.session.MediaSessionService",
      "androidx.media3.session.MediaButtonReceiver",
      "android.intent.action.MEDIA_BUTTON",
    ]);
    console.log("ok - static media wiring and native background-audio configuration");
  }

  // =========================================================================
  // 14. Official audio links, radio provider resolution and fallbacks
  // =========================================================================
  {
    assert.equal(officialAudioLink(null), null);
    assert.equal(
      officialAudioLink({ provider: "Bad", externalUrl: "javascript:alert(1)" } as any),
      null,
    );
    assert.deepEqual(
      officialAudioLink({
        provider: "Varsity Network",
        externalUrl: "https://thevarsitynetwork.com/audioapplink/content/x",
        externalLabel: "Open on Varsity Network",
      }),
      {
        url: "https://thevarsitynetwork.com/audioapplink/content/x",
        label: "Open on Varsity Network",
      },
    );
    assert.deepEqual(
      officialAudioLink({ provider: "WKZO", externalUrl: "https://wkzo.com/listen" }),
      { url: "https://wkzo.com/listen", label: "Open WKZO" },
    );

    const radio = radioTrackForGame({
      gameId: "g-radio",
      title: "Toledo at Bowling Green",
      audio: {
        available: true,
        provider: "WKZO",
        streamUrl: "/api/audio/proxy?url=x",
        externalUrl: "https://wkzo.com/listen",
        externalLabel: "Open on WKZO",
      },
    });
    assert.ok(radio);
    assert.equal(radio.id, "radio:g-radio");
    assert.equal(radio.kind, "live");
    assert.equal(radio.streamUrl, "/api/audio/proxy?url=x");
    assert.equal(radio.externalUrl, "https://wkzo.com/listen");
    assert.equal(
      radioTrackForGame({
        gameId: "g-radio",
        title: "x",
        audio: {
          available: false,
          provider: "WKZO",
          streamUrl: "/api/audio/proxy?url=x",
        },
      }),
      null,
      "unavailable streams are never turned into a playable track",
    );

    const episode = parsePodcastFeed(`<rss><channel><title>Show</title>
      <itunes:image href="https://example.test/channel.jpg" />
      <item><title>Ep</title><guid>ep-1</guid><enclosure url="https://example.test/e1.mp3" />
      <itunes:duration>12:34</itunes:duration></item></channel></rss>`).episodes[0];
    const podcast = podcastTrackForEpisode({
      showId: "mac-sports-connection",
      showName: "MAC Sports Connection",
      host: "Andy Sneddon",
      fallbackArtworkUrl: "https://example.test/fallback.jpg",
      episode,
      externalUrl: "https://example.test/show",
      externalLabel: "Open show page",
    });
    assert.equal(podcast.title, "Ep");
    assert.equal(podcast.subtitle, "MAC Sports Connection");
    assert.equal(podcast.provider, "Andy Sneddon");
    assert.equal(podcast.artworkUrl, "https://example.test/channel.jpg");
    assert.equal(podcast.durationSeconds, 754);
    assert.equal(podcast.externalUrl, "https://example.test/show");
    assert.equal(podcast.progressKey, "mac-sports-connection::ep-1");

    assert.equal(
      schoolSoundTrack({ id: "s1", title: "Fight Song", schoolId: "ohio" } as any),
      null,
      "school songs without an authorized HTTPS recording stay lyrics-only",
    );
    assert.equal(
      schoolSoundTrack({
        id: "s2",
        title: "Fight Song",
        schoolId: "ohio",
        audioUrl: "http://example.test/song.mp3",
      } as any),
      null,
      "plain HTTP school audio is not authorized",
    );
    const soundTrack = schoolSoundTrack({
      id: "s3",
      title: "Fight Song",
      schoolId: "ohio",
      audioUrl: "https://example.test/song.mp3",
    } as any);
    assert.ok(soundTrack);
    assert.equal(soundTrack.kind, "on_demand");
    assert.equal(soundTrack.category, "school_sound");
    assert.equal(soundTrack.streamUrl, "https://example.test/song.mp3");
    console.log("ok - official fallback links, school audio authorization and track builders");
  }

  {
    const mediaService = await import("../server/services/gameMediaService");
    mediaService.resetGameMediaCacheForTests();
    const requested: string[] = [];
    const wkzoPage = `<html><script>var src = "https://playerservices.streamtheworld.com/api/livestream-redirect/WKZOAM.mp3";</script></html>`;
    const iheartPage = `<html><script>window.__STATE__ = {"stream":640};</script></html>`;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.includes("wkzo.com")) {
        if (url.includes("fail")) return new Response("nope", { status: 503 });
        return new Response(wkzoPage, { status: 200 });
      }
      if (url.includes("us.api.iheart.com/api/v2/content/liveStations/640")) {
        return new Response(
          JSON.stringify({
            hits: [{ streams: { secure_shoutcast_stream: "http://stream.revma.ihrhls.com/zc3520" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("iheart.com")) return new Response(iheartPage, { status: 200 });
      if (url.includes("thevarsitynetwork.com/content-api")) {
        return new Response("[]", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch in radio check: ${url}`);
    }) as typeof fetch;

    const game = (id: string, raw: string, video = ""): Game =>
      ({
        id,
        sport: "Football",
        startTime: "2027-01-02T17:00:00.000Z",
        links: { s_audio: raw, s_video: video },
      }) as unknown as Game;

    const wkzoRaw = "https://www.wkzo.com/radio/";
    const wkzo = await mediaService.resolveGameMedia(game("radio-wkzo", wkzoRaw));
    assert.ok(wkzo.audio?.available, "WKZO resolves to a direct stream");
    assert.equal(
      wkzo.audio?.streamUrl,
      "https://playerservices.streamtheworld.com/api/livestream-redirect/WKZOAM.mp3",
    );
    assert.equal(wkzo.audio?.externalUrl, wkzoRaw);
    assert.equal(wkzo.audio?.externalLabel, "Open on WKZO");

    const iheartRaw = "https://640whlo.iheart.com/";
    const iheart = await mediaService.resolveGameMedia(game("radio-iheart", iheartRaw));
    assert.ok(iheart.audio?.available, "iHeart station resolves to its stream");
    assert.equal(iheart.audio?.streamUrl, "https://stream.revma.ihrhls.com/zc3520");
    assert.equal(iheart.audio?.externalUrl, iheartRaw);
    assert.equal(iheart.audio?.provider, "iHeartRadio");

    const varsityRaw = "https://thevarsitynetwork.com/feed/source/oas-13";
    const varsity = await mediaService.resolveGameMedia(
      game("radio-varsity", varsityRaw, "https://www.youtube.com/watch?v=abc123"),
    );
    assert.equal(varsity.audio?.available, false, "no listed live event falls back instead of guessing");
    assert.equal(varsity.audio?.externalUrl, varsityRaw);
    assert.equal(varsity.audio?.externalLabel, "Open on Varsity Network");
    assert.equal(varsity.audio?.streamUrl, undefined);
    assert.ok(
      varsity.watch.some(
        (link) => link.href === "https://www.youtube.com/watch?v=abc123" && link.kind === "event",
      ),
      "official YouTube highlight links remain available",
    );

    // Failed provider lookup still offers the official listening page, not an error.
    const failedRaw = "https://www.wkzo.com/fail";
    const failed = await mediaService.resolveGameMedia(game("radio-failed", failedRaw));
    assert.equal(failed.audio?.available, false);
    assert.equal(failed.audio?.externalUrl, failedRaw);
    assert.equal(failed.audio?.externalLabel, "Open on WKZO");
    assert.equal(failed.audio?.streamUrl, undefined);
    assert.ok(requested.some((url) => url.includes("wkzo.com")));
    console.log("ok - radio provider resolution returns official fallbacks when unavailable");
  }

  console.log("All multimedia playback regression checks passed.");
  dom.window.close();
  process.exit(0);
} finally {
  globalThis.fetch = originalFetch;
}
