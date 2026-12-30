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

// Score assignment uses the calendar's canonical home/away ids, not site.home.
const awayGame = calendarGame({
  id: "away-ohio",
  homeTeamId: "ohio",
  awayTeamId: "toledo",
  homeTeamName: "Ohio",
  awayTeamName: "Toledo",
  homeTeamSchoolName: "Ohio",
  awayTeamSchoolName: "Toledo",
  scheduledTime: "2026-10-17T16:00:00Z",
});
const awayMerged = mergeSchoolSchedule(
  [awayGame],
  [siteGame({ date: "2026-10-17", opponent: "Ohio", home: false, result: "W, 27-20" })],
  "toledo",
  "football",
);
assert.equal(awayMerged.length, 1);
assert.equal(awayMerged[0].game?.status, "final");
assert.equal(awayMerged[0].game?.homeTeamScore, 20, "the home team keeps the opponent's score when the school is away");
assert.equal(awayMerged[0].game?.awayTeamScore, 27, "the school's score stays on the away side");
assert.equal(awayMerged[0].conflict, undefined);
console.log("ok - school-site results fill home and away scores from calendar ids");

// Neutral site: the site marks the game as home, but the calendar says the
// school is away. Matching is allowed for one candidate, but scores must stay
// on the calendar's sides.
const neutralMerged = mergeSchoolSchedule(
  [awayGame],
  [siteGame({ date: "2026-10-17", opponent: "Ohio", home: true, result: "W, 31-14" })],
  "toledo",
  "football",
);
assert.equal(neutralMerged.length, 1, "a neutral-site home flag does not stop a single clear match");
assert.equal(neutralMerged[0].game?.homeTeamScore, 14, "the site home flag never moves the school's score");
assert.equal(neutralMerged[0].game?.awayTeamScore, 31);
console.log("ok - neutral-site home flags do not flip the scoreboard");

// Canonical ids and aliases match exact team names; partial names do not.
const umassMerged = mergeSchoolSchedule(
  [
    calendarGame({
      id: "umass-game",
      awayTeamId: "massachusetts",
      awayTeamName: "UMass",
      awayTeamSchoolName: "UMass",
      scheduledTime: "2026-09-19T16:00:00Z",
    }),
  ],
  [siteGame({ date: "2026-09-19", opponent: "Massachusetts", home: true, result: "W, 21-10" })],
  "toledo",
  "football",
);
assert.equal(umassMerged.length, 1, "a canonical school id and an alias name describe the same team");
assert.equal(umassMerged[0].game?.homeTeamScore, 21);

const miamiAmbiguous = mergeSchoolSchedule(
  [
    calendarGame({
      id: "miami-fl-game",
      awayTeamId: "miamifl",
      awayTeamName: "Miami (FL)",
      awayTeamSchoolName: "Miami (FL)",
      scheduledTime: "2026-11-07T19:00:00Z",
    }),
  ],
  [siteGame({ date: "2026-11-07", opponent: "Miami (OH)", home: true, result: "W, 24-10" })],
  "toledo",
  "football",
);
assert.equal(miamiAmbiguous.length, 2, "Miami (FL) must not match Miami (OH)");
assert.equal(miamiAmbiguous.find((entry) => entry.kind === "calendar")?.game?.status, "scheduled");

// A bare "Miami" (no campus) is ambiguous and must not match either campus.
const bareMiami = mergeSchoolSchedule(
  [
    calendarGame({
      id: "miami-oh-game",
      awayTeamId: "miamioh",
      awayTeamName: "Miami (OH)",
      awayTeamSchoolName: "Miami (OH)",
      scheduledTime: "2026-11-07T19:00:00Z",
    }),
  ],
  [siteGame({ date: "2026-11-07", opponent: "Miami", home: true, result: "W, 24-10" })],
  "toledo",
  "football",
);
assert.equal(bareMiami.length, 2, "a bare Miami name must not be matched to a campus");
assert.equal(bareMiami.find((entry) => entry.kind === "calendar")?.game?.status, "scheduled");

const michiganAmbiguous = mergeSchoolSchedule(
  [
    calendarGame({
      id: "michigan-state-game",
      awayTeamId: "michiganstate",
      awayTeamName: "Michigan State",
      awayTeamSchoolName: "Michigan State",
      scheduledTime: "2026-09-12T16:00:00Z",
    }),
  ],
  [siteGame({ date: "2026-09-12", opponent: "Michigan", home: true, result: "L, 10-24" })],
  "toledo",
  "football",
);
assert.equal(michiganAmbiguous.length, 2, "Michigan must not match Michigan State by partial name");

const idBeatsName = mergeSchoolSchedule(
  [
    calendarGame({
      id: "ohio-state-id-game",
      awayTeamId: "ohiostate",
      awayTeamName: "Ohio",
      awayTeamSchoolName: "Ohio",
      scheduledTime: "2026-09-26T16:00:00Z",
    }),
  ],
  [siteGame({ date: "2026-09-26", opponent: "Ohio", home: true, result: "W, 28-14" })],
  "toledo",
  "football",
);
assert.equal(idBeatsName.length, 2, "a canonical Ohio State id beats a conflicting Ohio name");
assert.equal(idBeatsName.find((entry) => entry.kind === "calendar")?.game?.status, "scheduled");
console.log("ok - canonical team ids and exact names gate schedule matches");

// Doubleheader: two games against the same opponent on the same day pair
// one-to-one by clock time, even when the site lists them in reverse order.
const doubleheader = mergeSchoolSchedule(
  [
    calendarGame({
      id: "dh-1",
      sportId: "baseball",
      awayTeamId: "bowlinggreen",
      awayTeamName: "Bowling Green",
      awayTeamSchoolName: "Bowling Green",
      scheduledTime: "2026-04-04T17:00:00Z",
    }),
    calendarGame({
      id: "dh-2",
      sportId: "baseball",
      awayTeamId: "bowlinggreen",
      awayTeamName: "Bowling Green",
      awayTeamSchoolName: "Bowling Green",
      scheduledTime: "2026-04-04T21:00:00Z",
    }),
  ],
  [
    siteGame({
      date: "2026-04-04T17:00:00",
      sportId: "baseball",
      opponent: "Bowling Green",
      home: true,
      result: "L, 3-4",
    }),
    siteGame({
      date: "2026-04-04T13:00:00",
      sportId: "baseball",
      opponent: "Bowling Green",
      home: true,
      result: "W, 5-2",
    }),
  ],
  "toledo",
  "baseball",
);
assert.equal(doubleheader.length, 2, "doubleheader rows collapse one-to-one");
const dh1 = doubleheader.find((entry) => entry.game?.id === "dh-1");
const dh2 = doubleheader.find((entry) => entry.game?.id === "dh-2");
assert.equal(dh1?.game?.homeTeamScore, 5, "the 1 p.m. game gets the 1 p.m. result");
assert.equal(dh1?.game?.awayTeamScore, 2);
assert.equal(dh2?.game?.homeTeamScore, 3, "the 5 p.m. game gets the 5 p.m. result");
assert.equal(dh2?.game?.awayTeamScore, 4);
assert.equal(doubleheader.filter((entry) => entry.kind === "site").length, 0);

// Same-day doubleheaders with the same clock time are resolved by an exact
// ESPN event id. Without it the rows must stay unmerged.
const eventIdDoubleheader = mergeSchoolSchedule(
  [
    calendarGame({
      id: "espn-1",
      sportId: "baseball",
      awayTeamId: "kentstate",
      awayTeamName: "Kent State",
      awayTeamSchoolName: "Kent State",
      scheduledTime: "2026-04-05T17:00:00Z",
      links: { espn: "401111" },
    }),
    calendarGame({
      id: "espn-2",
      sportId: "baseball",
      awayTeamId: "kentstate",
      awayTeamName: "Kent State",
      awayTeamSchoolName: "Kent State",
      scheduledTime: "2026-04-05T17:00:00Z",
      links: { espn: "402222" },
    }),
  ],
  [
    siteGame({
      date: "2026-04-05T13:00:00",
      sportId: "baseball",
      opponent: "Kent State",
      home: true,
      result: "W, 1-0",
      eventId: "402222",
    }),
    siteGame({
      date: "2026-04-05T13:00:00",
      sportId: "baseball",
      opponent: "Kent State",
      home: true,
      result: "L, 0-1",
      eventId: "401111",
    }),
  ],
  "toledo",
  "baseball",
);
assert.equal(eventIdDoubleheader.length, 2);
assert.equal(
  eventIdDoubleheader.find((entry) => entry.game?.id === "espn-1")?.game?.awayTeamScore,
  1,
  "an exact event id selects the first doubleheader game",
);
assert.equal(
  eventIdDoubleheader.find((entry) => entry.game?.id === "espn-2")?.game?.homeTeamScore,
  1,
  "an exact event id selects the second doubleheader game",
);

const ambiguousDoubleheader = mergeSchoolSchedule(
  [
    calendarGame({
      id: "amb-1",
      sportId: "baseball",
      awayTeamId: "bowlinggreen",
      awayTeamName: "Bowling Green",
      awayTeamSchoolName: "Bowling Green",
      scheduledTime: "2026-04-06T17:00:00Z",
    }),
    calendarGame({
      id: "amb-2",
      sportId: "baseball",
      awayTeamId: "bowlinggreen",
      awayTeamName: "Bowling Green",
      awayTeamSchoolName: "Bowling Green",
      scheduledTime: "2026-04-06T17:00:00Z",
    }),
  ],
  [
    siteGame({
      date: "2026-04-06",
      sportId: "baseball",
      opponent: "Bowling Green",
      home: true,
      result: "W, 2-1",
    }),
  ],
  "toledo",
  "baseball",
);
assert.equal(ambiguousDoubleheader.length, 3, "an unclear doubleheader row stays separate");
assert.equal(ambiguousDoubleheader.filter((entry) => entry.kind === "calendar").every((entry) => entry.game?.status === "scheduled"), true);
assert.equal(ambiguousDoubleheader.filter((entry) => entry.kind === "site").length, 1);
console.log("ok - doubleheaders pair one-to-one by time or event id, never by guess");

// Invalid dates on either side never merge.
const invalidCalendarDate = mergeSchoolSchedule(
  [calendarGame({ id: "bad-calendar-date", scheduledTime: "not-a-date" })],
  [siteGame({ date: "2026-10-03", opponent: "Ohio", home: true, result: "W, 31-14" })],
  "toledo",
  "football",
);
assert.equal(invalidCalendarDate.length, 2, "a calendar row with an invalid date does not merge");
assert.equal(invalidCalendarDate.find((entry) => entry.kind === "calendar")?.game?.status, "scheduled");
assert.equal(invalidCalendarDate.find((entry) => entry.kind === "calendar")?.timestamp, Number.MAX_SAFE_INTEGER);
assert.equal(invalidCalendarDate.find((entry) => entry.kind === "site")?.kind, "site");

const invalidSiteDate = mergeSchoolSchedule(
  [calendarGame({ id: "valid-calendar-date" })],
  [siteGame({ date: "2026-02-30", opponent: "Ohio", home: true, result: "W, 31-14" })],
  "toledo",
  "football",
);
assert.equal(invalidSiteDate.length, 2, "a site row with an impossible date does not merge");
assert.equal(invalidSiteDate.find((entry) => entry.kind === "calendar")?.game?.status, "scheduled");
console.log("ok - invalid dates never merge and stay last");

// Conflicting finals: the calendar final stays, and the site report is flagged.
const conflictMerged = mergeSchoolSchedule(
  [
    calendarGame({
      id: "conflict-game",
      status: "final",
      homeTeamScore: 31,
      awayTeamScore: 14,
      homeScore: 31,
      awayScore: 14,
    }),
  ],
  [siteGame({ date: "2026-10-03", opponent: "Ohio", home: true, result: "L, 14-31" })],
  "toledo",
  "football",
);
assert.equal(conflictMerged.length, 1);
const conflictEntry = conflictMerged[0];
assert.equal(conflictEntry.game?.homeTeamScore, 31, "a conflicting site score never overwrites the calendar final");
assert.equal(conflictEntry.game?.awayTeamScore, 14);
assert.equal(conflictEntry.siteResult, "L, 14-31");
assert.equal(conflictEntry.conflict?.reason, "score");
assert.equal(conflictEntry.conflict?.calendar.schoolScore, 31);
assert.equal(conflictEntry.conflict?.site.schoolScore, 14);

const outcomeConflict = mergeSchoolSchedule(
  [
    calendarGame({
      id: "outcome-conflict-game",
      status: "final",
      homeTeamScore: 31,
      awayTeamScore: 14,
      homeScore: 31,
      awayScore: 14,
    }),
  ],
  [siteGame({ date: "2026-10-03", opponent: "Ohio", home: true, result: "L, 31-14" })],
  "toledo",
  "football",
);
assert.equal(outcomeConflict[0].game?.homeTeamScore, 31);
assert.equal(outcomeConflict[0].conflict?.reason, "outcome", "a contradictory W/L label is flagged too");
console.log("ok - conflicting final results are flagged, not overwritten");

assert.equal(easternDateKey("2026-09-05T00:30:00Z"), "2026-09-04", "late UTC is the previous day in Eastern time");
assert.equal(easternDateKey("2026-10-03T16:00:00Z"), "2026-10-03");
assert.equal(easternDateKey("2026-10-03"), "2026-10-03", "a date-only value keeps its calendar day");
assert.equal(easternDateKey("not-a-date"), "");
console.log("ok - school schedules merge calendar and school-site rows without duplicates");

console.log("All reliability checks passed.");
