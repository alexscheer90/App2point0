# Scores and live updates

This note says where each score comes from, how live scores refresh in the app,
and what is still needed for a native phone lock-screen widget.

## 1. Where scores come from

| Source | Sports | Notes |
| --- | --- | --- |
| MAC calendar feed | every MAC sport | Schedule only. It has no scores. |
| ESPN | football, men's and women's basketball, baseball, women's soccer (`wsoc`), volleyball, field hockey (`fhockey`), lacrosse (`wlax`) | Full scores, live clock, stats. |
| NCAA scoreboard | softball, baseball, field hockey (`fhockey`), women's soccer (`wsoc`), volleyball, lacrosse (`wlax`) | Fills the gaps. Softball is no longer in the ESPN API. |

The server picks the source in `/api/espn/scores`. If ESPN has a path for the
sport, ESPN answers. If it does not, the NCAA service answers. The app's own
sport ids (`wsoc`, `fhockey`, `wlax`, and the rest in `client/src/data/macSports.ts`)
are mapped to each provider in `server/services/espnScoreboardService.ts` and
`server/services/ncaaScoreboardService.ts`. Do not add a new sport id without a
mapping and a coverage check.

### Conflicts, duplicates and doubleheaders

- Provider copies of the same event are merged into one game. A fresh final
  score beats a live or scheduled copy from another provider; between two
  finals, the stronger provider wins (ESPN, then NCAA, then Sidearm, then MAC).
  Two scores from different providers are never mixed into one game.
- When two providers disagree on a final score, the kept score is used and the
  other score is stored in `scoreConflicts` so the difference is visible.
- If one provider lists home and away teams in the opposite order, its score is
  swapped to match before merging.
- Two different provider ids from the same provider never merge, so two games
  of a baseball or softball doubleheader stay separate even 30 minutes apart.
  For baseball and softball, copies from different providers must start within
  one hour; other sports allow up to 90 minutes. A baseball or softball record
  with no start time is not merged by day alone.
- Verified final scores stay final. A later live or scheduled copy from another
  feed cannot downgrade them, and a fresh final replaces an older final copy.

### Snapshots after a server restart

Successful scoreboard snapshots are saved in the SQLite
`scoreboard_snapshots` table (retained for 7 days) and loaded on the first
scoreboard request after a restart. If a provider is down after the restart,
unfinished games from the loaded snapshot are marked `stale` and finished games
stay final, instead of the board going empty.

Cached game records are also saved in SQLite (`cached_games`) and loaded on the
first game lookup after a restart. A shared `/games/:id` link opens from that
saved copy before the calendar or score feeds run again. Non-final games are
kept for 7 days. Verified final games are kept for 180 days (up to 5,000 saved
records), so a shared final game link keeps working after the short-term
calendar cache drops it. Finals older than 7 days stay openable by link but do
not appear in recent game lists. A fresh verified final can replace an older
final, but no live, scheduled or stale copy can overwrite a verified final
score.

Set `NCAA_API_BASE` to run your own copy of the NCAA mirror. The default is the
public mirror at `https://ncaa-api.henrygd.me`.

### Sports with no free score feed

Nine of the 19 MAC sports have a score feed today: baseball, men's basketball,
women's basketball, field hockey, football, lacrosse, women's soccer, softball
and volleyball. The other ten use the schedule and standings only: cross
country, men's golf, women's golf, gymnastics, men's swimming and diving,
women's swimming and diving, men's tennis, women's tennis, track and field,
and wrestling. `npm run test:services` checks this list against the provider
mappings, so a sport id cannot silently lose its feed.

These sports have no working public scoreboard today:

- ESPN: `wrestling`, `gymnastics`, `tennis` and `golf` return `400` (unknown sport).
- NCAA scoreboard: the same sports are not in the feed. Only the sports in the
  table above are there.

For these sports the app still shows the MAC schedule, the game time and the
team logos. It shows no score, because there is no score to read. It does not
invent one. Individual statistics are separate from the live score feed: the
stats refresh imports school-published wrestling PDFs and tennis cumulative
records, while gymnastics and swimming/diving publish no cumulative player
statistics (see `README.md`).

To add them later, write one more provider with the same shape as
`server/services/ncaaScoreboardService.ts` and call it from `/api/espn/scores`:

- Gymnastics: `roadtonationals.com` publishes team totals per meet.
- Wrestling: TrackWrestling and the school Sidearm pages publish dual results.
- Tennis: the school Sidearm pages publish final match scores.

A paid college sports feed is the other option. It costs money, but it gives one
API for every sport.

## 2. Live scoring

Live scores refresh in two places:

- **Scores list:** the server watches the whole scoreboard of each sport that
  has a live or soon-to-start game, then sends changes over the WebSocket.
- **Game details page:** the server refreshes that one game from its provider,
  and the page reads it again on a timer while the game can change. The
  WebSocket also sends scoreboard changes.

The app has no pinned live score card. The old pin feature and its follow and
unfollow routes are removed.

### The Scores list

A list of live games must not cost one request per game. So the server watches
the whole scoreboard of a sport instead:

1. A scores request (`/api/espn/scores`) returns the day's games. The server
   notes each sport that has a game in progress, or a game that starts within
   30 minutes.
2. Every 30 seconds it reads that scoreboard again, fresh, for those sports only.
   One call covers every game on the board. The watch uses the same shared
   `getScoreboard` path as `/api/espn/scores`: ESPN and NCAA copies are
   reconciled, verified finals are kept, and a failed provider returns its last
   verified snapshot with stale markers. Simultaneous readers share one
   in-flight provider request per sport, source and date.
3. Changed games go out as a `scoresUpdate` message on `/ws` to every open page.
   If a provider change switches the kept game id, the update is matched by
   teams and start time so the cached row and its shared link stay the same.
4. `useLiveBoardScores` writes the change into the daily scores cache, so the
   list redraws with no extra request from the page. A single update does not
   clear the feed-level stale warning; the next scores refresh clears it.
- A failed refresh or two failed board polls mark a live game stale. The stale
  marker is kept until fresh provider data arrives.
- A refresh that falls back to a stale scoreboard copy counts as a failed
  refresh and marks unfinished games stale; a game with no provider copy (for
  example a sport with no score feed) is not marked stale just for that.
- A board stops after its last game is final, or after 3 empty polls.

### The game details page

The page opens from a score card, so its game id can be a MAC calendar id
(`mac-137116`), not an ESPN id. The MAC feed can also call a game final many
hours after its start, while the provider still shows it in progress.

1. `GET /api/games/:gameId` asks the provider again when the game starts within
   12 hours of now. It uses the shared scoreboard path and the same twin
   matching as the scoreboard watch, so `IU Indy` and `IU Indianapolis` count
   as one team and NCAA-only sports can find their twin too.
2. One provider call per game per 15 seconds, however many pages ask.
   Simultaneous readers wait for that same refresh instead of getting an old
   copy.
3. The page reads the game again while it is live (15 seconds) or scheduled
   (60 seconds), and for a short time after the start while a "final" label can
   still be wrong.
4. A `scoresUpdate` message for that game is written into the page cache, so a
   score change redraws with no new request.

### The live card

A live score card on the Scores page shows three things:

1. The period, in the words of the sport: "3rd Quarter", "2nd Half" or
   "Top 7th". `formatGamePeriod` in `client/src/utils/gamePeriod.ts` builds it
   from `sportId`, `period` and `periodDetail`.

For baseball and softball, `periodDetail` holds the half: `Top` or `Bottom`.
ESPN sends it in `status.type.detail` ("Top 7th"), and `inningHalf` in
`server/services/espnScoreboardService.ts` reads it for the list, the
scoreboard watch and the game details page. The NCAA feed sends it as `currentPeriod`
("Top 6th"). If no provider gives the half, the card shows only the inning, for
example "7th Inning".
2. The clock, when the sport has one. `0:00` is hidden, because the clock is
   stopped between periods.
3. The two scores.

Women's college basketball has four quarters; the men's game has two halves, so
`wbball` and `mbball` use different words.

A close-game label also depends on the sport. A tied live game shows "Tied
game" early. "Close game" uses the final period or later and a sport-specific
margin: football Q4/OT by 8 or fewer; men's basketball half 2/OT by 6 or fewer;
women's basketball Q4/OT by 6 or fewer; baseball inning 8+ by 2 or fewer;
softball inning 6+ by 2 or fewer; soccer and field hockey final period by 1;
lacrosse Q4+ by 2 or fewer; hockey P3+ by 1. Final and non-live games have no
close-game label.

### Game links and team logos

The MAC calendar feed has no team logos. It writes the watch and listen links
in the game text, not in their own fields:

- `Streaming Video: <url>` becomes `links.s_video`.
- `Streaming Audio: <url>` becomes `links.s_audio`.
- `<s:links><s:livestats>` becomes `links.s_livestats`.

The details page shows a Game Links chip only for a link with an address. With
no link, the section is hidden.

For a MAC calendar game, `GET /api/games/:gameId` also reads the ESPN copy of
the game. It fills `homeTeamLogo`, `awayTeamLogo` and `links.espn` (the ESPN game
page). This is why the opponent logo is no longer a placeholder. A late game can
be on the next day in UTC, so the ESPN scoreboard of the day before is checked
too.

### Stats tab

`GET /api/espn/game-stats` returns `teams` (team totals) and `players` (one table
per team and per stat type). Each table has `labels` for the column headers and
one `values` list per player. The values keep the order of the labels. ESPN
supplies both, so the app never builds a stat value itself.

### Endpoints

- `GET /api/live/score/:gameId` returns the compact score object shown below.
- `GET /api/espn/scores?sportId=all&date=YYYYMMDD` returns:
  - `games`: deduplicated games from ESPN and NCAA.
  - `updatedAt` / `lastSuccessAt`: the latest successful provider fetch, not the time of this request. Both are `null` when no provider call has succeeded yet.
  - `stale`: true when at least one score feed failed and the app is showing a last verified snapshot.
  - `unavailable`: true when every score feed for the request failed. An empty `games` list with `unavailable: false` means the feeds answered and there are no games.
  - `feeds`: one entry per sport and source with `status`, `lastSuccessAt` and an optional `error`. There is no cap on the number of sports.
- A score is shown only for `live` or `final` games. A passed start time never makes a game final. Postponed, canceled, delayed and suspended statuses come from provider status or explicit calendar text and carry `statusDetail` when available.
- `GET /api/live/score/:gameId` also includes `stale` and `statusDetail` when relevant. It does not start any polling.
- `GET /api/status` reports feed health for the MAC calendar, standings, scores, news, highlights and school schedules, plus the stored error count and whether the durable SQLite store is available. It is for monitoring; the app does not show a feed-health panel.
- Scores are limited to 120 requests per minute per caller, game details to 240 and stats to 60. A broad limit of 300 requests per minute covers all `/api` routes.

```json
{
  "score": {
    "gameId": "espn-401927371",
    "sportId": "mbball",
    "awayTeam": "Evansville Purple Aces",
    "homeTeam": "Ball State Cardinals",
    "awayScore": 76,
    "homeScore": 67,
    "status": "final",
    "periodLabel": "Final",
    "clock": "0:00",
    "situation": null,
    "dataSource": "espn",
    "updatedAt": "2026-12-09T04:22:11.000Z"
  }
}
```

A phone widget needs only this reply. It does not need the full game object.

## 3. Native Live Activities and lock-screen scores (2.1.0, updated in 2.1.1)

Version 2.1.0 added **Follow Live** on the Scores list and Game Details. Version
2.1.1 fixes iOS Live Activities by registering `LiveActivityPlugin()` in the
app bridge, bundling team logos in the widget extension, and syncing the
ActivityKit push token on start, rotation and launch. On a native iPhone or
Android build Follow Live starts a live score card outside the app:

- **iOS:** an ActivityKit Live Activity shown on the Lock Screen and in the
  Dynamic Island, rendered by the embedded WidgetKit/SwiftUI extension
  (`CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`).
- **Android:** an ongoing notification in the silent live-score channel,
  promoted to an Android 16 Live Update where the system supports it and
  otherwise shown as an ongoing notification.
- **Website:** a browser cannot show a native activity. Follow Live on the
  website adds the game to the reader's specific-game notification list
  instead, so the card is honest about what it can do.

Automated checks and unsigned native compilation pass for 2.1.1. Signed
Codemagic delivery and physical-device Lock Screen/Dynamic Island
rendering/delivery are **NOT VERIFIED** until the steps in
`docs/push-notifications-live-activities-setup.md` and the checklist in
`docs/v2.1.1-verification-report.md` are completed.

### Supported sports

Live Activities cover the nine MAC sports with reliable score feeds:
`football`, `mbball`, `wbball`, `baseball`, `softball`, `wsoc`, `wvball`,
`fhockey` and `wlax`. The other ten MAC sports have no reliable free score
feed, so Follow Live is not offered for them and no score is invented. A
finished or unsupported game returns a clear error from the server.

### What the card shows

The shared state (`shared/liveActivities.ts`) is built only from a verified
game record. The Lock Screen and Dynamic Island show the full layout including
school names and team logos. The server sends optional `awayLogoKey` and
`homeLogoKey` values that resolve to bundled local logo assets for all 168
local library teams, with a monogram fallback for unknown teams (2.1.1 removes
remote `AsyncImage`, which Live Activity widgets cannot load). The Android
ongoing notification uses the standard
notification layout and shows school names, scores and game details as text;
it does **not** display team logo images. Both platforms show:

- school names; iOS also shows both team logos when available;
- scores only when the game is `live` or `final`; before play a missing score
  stays null and renders as a dash;
- game status and a status label (`Live`, `Final`, `Postponed`, `Canceled`,
  `Delayed`, `Suspended`);
- sport-aware period text: quarters, halves, innings with Top/Bottom, sets,
  `OT`/`2OT`/`Extra innings` where applicable;
- the clock when the sport has one and it is not `0:00`;
- overtime indicator, final result, optional situation text (for example
  possession/down) and the last update time.

Staleness is shown in two ways. The server carries a `stale` flag from the
feed, and each state has `staleAfterMs` (2 minutes while live, 1 hour for a
non-live game). The iOS widget also compares its clock with `updatedAt`, so an
interrupted feed shows "Score feed interrupted" instead of looking current.
APNs updates carry a matching `stale-date`.

### Start, update and end flow

1. The app generates an activity id and a random installation-scoped
   `activitySecret`, then calls `POST /api/live-activities/start` with
   `platform`, `gameId`, `activityId` and `activitySecret`. The server
   validates the sport and game, stores only the SHA-256 hash of the secret,
   creates a row in `live_activities` (separate from alert subscriptions),
   returns the current verified state and whether push is configured. Repeated
   starts for the same activity are idempotent for the matching secret;
   per-device and per-game limits apply. Rows created by older beta clients
   without a secret keep the activity-id-only path for compatibility.
2. iOS requests an ActivityKit activity with `pushType: .token` and sends its
   current Live Activity push token to
   `POST /api/live-activities/:activityId/token` with the
   `x-live-activity-secret` header; the 2.1.1 plugin also sends
   the existing token after a launch/reattach and every rotation, and
   `getActive` includes `pushToken` so the client can reconcile on launch.
   Android uses the device FCM token. Tokens are stored only on the activity
   row and are distinct from alert tokens. Token rotation replaces the stored
   token; gone tokens are cleared.
3. The server watches the scoreboard of each sport with an active activity.
   Only meaningful state changes (score, period, clock, status, stale flag) are
   pushed. Unchanged polls do not send and do not reset the inactivity timer.
   iOS pushes use `apns-topic:
   CSC-POD.MAC-APP-Like-ESPN.push-type.liveactivity`, `apns-push-type:
   liveactivity` and the content state; Android receives a high-priority FCM
   data message with the state JSON.
4. The reader can stop at any time with the same Follow Live control, which
   calls `DELETE /api/live-activities/:activityId` (or `POST .../stop` from a
   background task) and ends the local activity/notification. No later updates
   are sent after a stop.
5. The server ends an activity automatically when the game is final, cancelled
   or postponed, and closes activities that stay unchanged for 12 hours. End
   pushes include a final state and are retried a limited number of times;
   ended rows are retained briefly and pruned later. The 2.1.1 client also ends
   the native local activity when it receives a finished state and reconciles
   ended server rows on launch.

### Endpoints and checks

- `POST /api/live-activities/start`
- `POST /api/live-activities/:activityId/token`
- `DELETE /api/live-activities/:activityId` and
  `POST /api/live-activities/:activityId/stop`
- `GET /api/live-activities/:activityId`

The routes share a 120-requests-per-minute limiter and never reveal whether a
push token belongs to another activity. New activity rows require the matching
`x-live-activity-secret` header on status, token and stop calls; missing or
wrong credentials get 403, and status responses never include a token, hash or
credential. Client cleanup after a failed native start uses the credential,
and maintenance ends a tokenless row after 30 minutes as `orphaned` so failed
starts do not leave server records behind. `scripts/verify-live-activities.ts`
covers supported sports, period/clock/overtime labels, no-fabrication rules,
APNs/FCM payload shapes, start/update/stop/final/cancel/inactivity lifecycle,
separate token storage, token rotation/gone handling, activity-secret access,
orphan cleanup, dedupe and pruning. `npm run stress:fanout` measures simulated
fan-out up to 1,000 followers on one game. See
`docs/push-notifications-live-activities-setup.md` for APNs/FCM credentials and
iOS/Android build requirements.
