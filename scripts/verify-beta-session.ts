/**
 * Regression test for the beta session tracker (client/src/lib/betaMonitoring.ts).
 *
 * Reproduces the background timer bug: the once-a-minute timer called the
 * resume handler, so a hidden or backgrounded app reset its session and sent a
 * new app_open every minute. This test uses fake window/document/localStorage
 * and fetch objects, drives the real installed listeners and timer callback,
 * and checks that:
 *   - hidden timer ticks and hidden focus/resume/pageshow events send nothing;
 *   - trackAppOpen and trackFeature send nothing while hidden;
 *   - a genuine visible return sends one app_open and one screen_view;
 *   - duplicate focus/pageshow/visibility/timer events do not duplicate them;
 *   - timer ticks in a visible session do not start extra sessions;
 *   - a missed resume event is handled once by the timer when visible again.
 */

import assert from "node:assert/strict";

type Listener = () => void;

const documentListeners = new Map<string, Set<Listener>>();
const windowListeners = new Map<string, Set<Listener>>();
const storageValues = new Map<string, string>();
const fetchCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
let intervalCallback: Listener | null = null;
let intervalMs = 0;
let intervalCleared = false;

const fakeDocument = {
  visibilityState: "visible",
  addEventListener(type: string, listener: Listener) {
    if (!documentListeners.has(type)) documentListeners.set(type, new Set());
    documentListeners.get(type)!.add(listener);
  },
  removeEventListener(type: string, listener: Listener) {
    documentListeners.get(type)?.delete(listener);
  },
};

const fakeWindow = {
  location: { pathname: "/schools/toledo", origin: "http://localhost", protocol: "http:", host: "localhost" },
  localStorage: {
    getItem(key: string) {
      return storageValues.has(key) ? storageValues.get(key)! : null;
    },
    setItem(key: string, value: string) {
      storageValues.set(key, String(value));
    },
    removeItem(key: string) {
      storageValues.delete(key);
    },
  },
  setInterval(callback: Listener, ms: number) {
    intervalCallback = callback;
    intervalMs = ms;
    intervalCleared = false;
    return 1;
  },
  clearInterval() {
    intervalCleared = true;
  },
  addEventListener(type: string, listener: Listener) {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set());
    windowListeners.get(type)!.add(listener);
  },
  removeEventListener(type: string, listener: Listener) {
    windowListeners.get(type)?.delete(listener);
  },
};

function dispatchDocument(type: string) {
  for (const listener of [...(documentListeners.get(type) ?? [])]) listener();
}

function dispatchWindow(type: string) {
  for (const listener of [...(windowListeners.get(type) ?? [])]) listener();
}

async function settle() {
  // Beta events now await the one-way installation key before fetch starts.
  await new Promise((resolve) => setTimeout(resolve, 25));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function tick(times = 1) {
  assert.ok(intervalCallback, "the session tracker installed a timer");
  for (let index = 0; index < times; index += 1) intervalCallback!();
}

function events() {
  return fetchCalls.map((call) => call.body);
}

function eventNames() {
  return events().map((body) => `${body.event}${body.feature ? `:${body.feature}` : ""}`);
}

function clearCalls() {
  fetchCalls.length = 0;
}

async function run() {
  storageValues.set("mac-beta-diagnostics-v1", "on");
  storageValues.set("mac-beta-install-id-v1", "beta-test-install-0001");

  (globalThis as unknown as { window: unknown }).window = fakeWindow;
  (globalThis as unknown as { document: unknown }).document = fakeDocument;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    fetchCalls.push({ url, body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const beta = await import("../client/src/lib/betaMonitoring");
  beta.resetBetaTrackingForTests();

  // App starts visible: one app_open and the current screen.
  beta.trackAppOpen();
  await settle();
  assert.deepEqual(eventNames(), ["app_open"]);
  clearCalls();
  beta.trackFeature("/schools/toledo");
  await settle();
  assert.deepEqual(eventNames(), ["screen_view:schools"]);
  clearCalls();

  const stop = beta.installBetaSessionTracking();
  assert.equal(intervalMs, 60_000, "the session check runs once a minute");

  // Go to the background and hide the document.
  fakeDocument.visibilityState = "hidden";
  dispatchDocument("visibilitychange");
  dispatchDocument("pause");
  dispatchWindow("blur");
  dispatchWindow("pagehide");

  // Regression: five timer ticks while hidden must send nothing. The old code
  // called resume on each tick and sent app_open every minute in the background.
  tick(5);
  await settle();
  assert.deepEqual(eventNames(), [], "hidden timer ticks must not send app_open or screen_view");

  // Hidden focus/resume/pageshow events are not foreground returns either.
  dispatchWindow("focus");
  dispatchDocument("resume");
  dispatchWindow("pageshow");
  await settle();
  assert.deepEqual(eventNames(), [], "hidden resume/focus/pageshow events must send nothing");

  // Direct calls while hidden send nothing and do not claim the session.
  beta.trackAppOpen();
  beta.trackFeature("/scores");
  await settle();
  assert.deepEqual(eventNames(), [], "direct tracking calls while hidden must send nothing");

  // Genuine visible return: one fresh session and the screen shown now.
  fakeWindow.location.pathname = "/schools/toledo";
  fakeDocument.visibilityState = "visible";
  dispatchDocument("visibilitychange");
  await settle();
  assert.deepEqual(eventNames(), ["app_open", "screen_view:schools"]);

  // Duplicate foreground signals and stable timer ticks add no events.
  dispatchWindow("focus");
  dispatchWindow("pageshow");
  dispatchDocument("resume");
  dispatchDocument("visibilitychange");
  tick(3);
  await settle();
  assert.deepEqual(
    eventNames(),
    ["app_open", "screen_view:schools"],
    "duplicate foreground events and visible timer ticks must not duplicate or re-open the session",
  );

  // A second background/foreground cycle records exactly one new app_open and
  // one current screen for the new session.
  clearCalls();
  fakeDocument.visibilityState = "hidden";
  dispatchDocument("visibilitychange");
  tick(4);
  await settle();
  assert.deepEqual(eventNames(), [], "second hidden period stays silent");
  fakeWindow.location.pathname = "/standings";
  fakeDocument.visibilityState = "visible";
  dispatchDocument("visibilitychange");
  await settle();
  assert.deepEqual(eventNames(), ["app_open", "screen_view:standings"]);

  // Missing the resume event: the timer catches up once when the document is
  // visible again, without waiting for another visibility event.
  clearCalls();
  fakeDocument.visibilityState = "hidden";
  dispatchDocument("visibilitychange");
  await settle();
  fakeDocument.visibilityState = "visible";
  tick(1);
  await settle();
  assert.deepEqual(eventNames(), ["app_open", "screen_view:standings"]);
  clearCalls();
  tick(2);
  await settle();
  assert.deepEqual(eventNames(), [], "visible timer ticks after recovery send nothing");

  stop();
  assert.equal(intervalCleared, true, "stop() clears the timer");
  assert.equal((windowListeners.get("focus") ?? new Set()).size, 0, "stop() removes window listeners");
  assert.equal((documentListeners.get("visibilitychange") ?? new Set()).size, 0, "stop() removes document listeners");

  console.log("ok - beta session tracker ignores hidden timer ticks and sends one app_open per genuine foreground return");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
