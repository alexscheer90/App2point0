/**
 * Reliability helper checks for the 2.0.2 stabilization pass:
 * - web push endpoints are restricted to real browser push services;
 * - app links and alert payloads only open known in-app screens;
 * - school schedules merge calendar and school-site rows without duplicates,
 *   reconcile final results, and keep older results;
 * - Eastern date keys match the conference time zone.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import { isAllowedWebPushEndpoint } from "../server/lib/pushEndpoint";
import {
  appPathFromLink,
  isAllowedAppPath,
  listenForAppLinks,
  openAppLink,
} from "../client/src/lib/appDeepLink";
import { easternDateKey, mergeSchoolSchedule } from "../client/src/lib/schoolSchedule";
import type { Game } from "../shared/schema";
import type { SchoolSiteGame } from "../client/src/hooks/useSchoolSiteSchedule";

// Web push allowlist: real push services only, default HTTPS port.
assert.equal(isAllowedWebPushEndpoint("https://fcm.googleapis.com/fcm/send/abc123"), true);
assert.equal(isAllowedWebPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
assert.equal(isAllowedWebPushEndpoint("https://web.push.apple.com/abc"), true);
assert.equal(isAllowedWebPushEndpoint("https://wns2-bl2p.notify.windows.com/w/?token=x"), true);
assert.equal(isAllowedWebPushEndpoint("https://evil.example.com/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://fcm.googleapis.com.evil.test/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://fcm.googleapis.com:8443/push"), false);
assert.equal(isAllowedWebPushEndpoint("http://fcm.googleapis.com/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://user:pass@fcm.googleapis.com/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://127.0.0.1/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://localhost/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://[::1]/push"), false);
assert.equal(isAllowedWebPushEndpoint("https://notify.windows.com/push"), false);
assert.equal(isAllowedWebPushEndpoint("not a url"), false);
assert.equal(isAllowedWebPushEndpoint(null), false);
console.log("ok - web push endpoints allow only real push services");

// App links: known in-app screens only, with safe query strings.
assert.equal(isAllowedAppPath("/games/401234567"), true);
assert.equal(isAllowedAppPath("/schools/toledo"), true);
assert.equal(isAllowedAppPath("/podcasts/toledo-football?show=abc"), true);
assert.equal(isAllowedAppPath("/podcast?show=abc"), true);
assert.equal(isAllowedAppPath("/highlights/xyz"), true);
assert.equal(isAllowedAppPath("/blogs/fan/example-post"), true);
assert.equal(isAllowedAppPath("/scenarios?sport=football&picks=g1:alpha"), true);
assert.equal(
  isAllowedAppPath("/news/article?url=https%3A%2F%2Futrockets.com%2Fnews%2Fstory"),
  true,
);
assert.equal(isAllowedAppPath("/news/article?url=javascript%3Aalert(1)"), false);
assert.equal(isAllowedAppPath("/news/article?url=/relative"), false);
assert.equal(isAllowedAppPath("/admin"), false);
assert.equal(isAllowedAppPath("//evil.example.com/games/1"), false);
assert.equal(isAllowedAppPath("/games/1#fragment"), false);
assert.equal(isAllowedAppPath("https://evil.example.com/games/1"), false, "a bare external URL is not an in-app path");

assert.equal(appPathFromLink("/games/1"), "/games/1");
assert.equal(appPathFromLink("https://mobile-maction-api.onrender.com/schools/ohio"), "/schools/ohio");
assert.equal(appPathFromLink("https://evil.example.com/games/1?listen=1"), "/games/1?listen=1");
assert.equal(appPathFromLink("javascript:alert(1)"), null);
assert.equal(appPathFromLink("https://evil.example.com/admin"), null);
assert.equal(appPathFromLink({ url: "/podcasts/show" }), "/podcasts/show");
assert.equal(appPathFromLink({ gameId: "401234567" }), "/games/401234567?listen=1");
assert.equal(appPathFromLink({ gameId: "../bad" }), null);
assert.equal(appPathFromLink({ url: "https://evil.example.com/", gameId: "401234567" }), "/games/401234567?listen=1");
assert.equal(appPathFromLink(null), null);

let delivered: string | null = null;
openAppLink("/schools/toledo");
const stop = listenForAppLinks((path) => {
  delivered = path;
});
assert.equal(delivered, "/schools/toledo", "an early link is delivered when the router is ready");
stop();
console.log("ok - app links open only known in-app screens");

// School schedule merge: calendar/site duplicates collapse, site final results
// fill in scheduled calendar rows, and unmatched older results stay visible.
const calendarGame = (overrides: Partial<Game>): Game =>
  ({
    id: "g1",
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    homeTeamSchoolName: "Toledo",
    awayTeamSchoolName: "Ohio",
    scheduledTime: "2026-10-03T16:00:00Z",
    status: "scheduled",
    ...overrides,
  }) as Game;

const siteGame = (overrides: Partial<SchoolSiteGame>): SchoolSiteGame =>
  ({
    date: "2026-10-03",
    opponent: "Ohio",
    home: true,
    result: null,
    ...overrides,
  }) as SchoolSiteGame;

const merged = mergeSchoolSchedule(
  [
    calendarGame({}),
    calendarGame({
      id: "g2",
      awayTeamId: "buffalo",
      awayTeamName: "Buffalo",
      awayTeamSchoolName: "Buffalo",
      scheduledTime: "2026-10-10T16:00:00Z",
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 17,
      homeScore: 24,
      awayScore: 17,
    }),
  ],
  [
    siteGame({ result: "W, 31-14" }),
    siteGame({ date: "2026-09-05", opponent: "Kent State", home: true, result: "L, 10-20" }),
    siteGame({ date: "2026-10-10", opponent: "Buffalo", home: true, result: "W, 24-17" }),
    siteGame({ date: "2026-11-01", opponent: "Miami (OH)", home: false, sportId: "mbball", result: "W, 70-65" }),
  ],
  "toledo",
  "football",
);

assert.equal(merged.length, 3, "matched rows are not duplicated and other-sport rows are skipped");
const oct3 = merged.find((entry) => entry.game?.id === "g1")!;
assert.equal(oct3.kind, "calendar");
assert.equal(oct3.game?.status, "final", "a school-site final fills in a scheduled calendar row");
assert.equal(oct3.game?.homeTeamScore, 31);
assert.equal(oct3.game?.awayTeamScore, 14);
assert.equal(oct3.siteResult, "W, 31-14");
const oct10 = merged.find((entry) => entry.game?.id === "g2")!;
assert.equal(oct10.game?.status, "final");
assert.equal(oct10.game?.homeTeamScore, 24, "an existing final result is not overwritten");
const older = merged.find((entry) => entry.kind === "site")!;
assert.equal(older.site?.opponent, "Kent State", "an unmatched older result stays available");
assert.ok(merged[0].timestamp <= merged[1].timestamp && merged[1].timestamp <= merged[2].timestamp, "rows sort by time");
assert.equal(new Set(merged.map((entry) => entry.key)).size, merged.length, "merged keys are unique");

const invalidDate = mergeSchoolSchedule([], [siteGame({ date: "not-a-date", opponent: "Akron" })], "toledo", "football");
assert.equal(invalidDate.length, 1, "rows with invalid dates are kept, not dropped");
assert.equal(invalidDate[0].timestamp, Number.MAX_SAFE_INTEGER);

assert.equal(easternDateKey("2026-09-05T00:30:00Z"), "2026-09-04", "late UTC is the previous day in Eastern time");
assert.equal(easternDateKey("2026-10-03T16:00:00Z"), "2026-10-03");
assert.equal(easternDateKey("2026-10-03"), "2026-10-03", "a date-only value keeps its calendar day");
assert.equal(easternDateKey("not-a-date"), "");
console.log("ok - school schedules merge calendar and school-site rows without duplicates");

console.log("All reliability checks passed.");
