/**
 * SwimCloud public JSON API helpers for MAC women's swimming & diving.
 *
 * The SwimCloud website HTML is behind a Cloudflare challenge, but the JSON
 * endpoints used by its own pages answer a normal GET with a browser user
 * agent. School swimming schedule pages link to these same top-times views.
 *
 * Endpoints used by scripts/fetch-mac-stats.mjs:
 *   GET https://www.swimcloud.com/api/teams/:id/
 *   GET https://www.swimcloud.com/api/splashes/top_times/
 *       ?team_id=:id&gender=F&season_id=:season&event=:encoded&dont_group=false&page=1
 *
 * `event` is `stroke|distance|course`. Stroke 1 is freestyle, 2 backstroke,
 * 3 breaststroke, 4 butterfly, 5 individual medley, 6 freestyle relay,
 * 7 medley relay, and H diving (distance 1 = 1-meter, 3 = 3-meter).
 * `eventtime` is a number of seconds for races and points for diving.
 *
 * The API returns one best performance per swimmer when `dont_group=false`.
 * Relays come back from the same endpoint with no swimmer (`swimmer_id: null`,
 * `numlegs: 4`) and a team display name, so they are parsed separately.
 *
 * Nothing here fills a missing value with zero. A missing event is absent from
 * the player's stats map.
 */

/**
 * Verified SwimCloud team ids for the nine MAC women's swimming & diving
 * schools. Checked against /api/teams/:id/ on 2027-01-01.
 */
export const SWIMCLOUD_TEAM_IDS = {
  akron: 209,
  ballstate: 221,
  bowlinggreen: 230,
  buffalo: 185,
  easternmichigan: 235,
  massachusetts: 421,
  miamioh: 426,
  ohio: 408,
  toledo: 319,
};

/**
 * Individual events offered by SwimCloud's top-times endpoint for women's
 * college swimming (short-course yards). `key` is the generated player stat
 * key; values are seconds (or points for diving).
 */
export const SWIM_EVENTS = [
  { event: "1|50|1", key: "swim50FreeSeconds", stroke: "Free", distance: 50, diving: false, label: "50 Free" },
  { event: "1|100|1", key: "swim100FreeSeconds", stroke: "Free", distance: 100, diving: false, label: "100 Free" },
  { event: "1|200|1", key: "swim200FreeSeconds", stroke: "Free", distance: 200, diving: false, label: "200 Free" },
  { event: "1|500|1", key: "swim500FreeSeconds", stroke: "Free", distance: 500, diving: false, label: "500 Free" },
  { event: "1|1000|1", key: "swim1000FreeSeconds", stroke: "Free", distance: 1000, diving: false, label: "1000 Free" },
  { event: "1|1650|1", key: "swim1650FreeSeconds", stroke: "Free", distance: 1650, diving: false, label: "1650 Free" },
  { event: "2|50|1", key: "swim50BackSeconds", stroke: "Back", distance: 50, diving: false, label: "50 Back" },
  { event: "2|100|1", key: "swim100BackSeconds", stroke: "Back", distance: 100, diving: false, label: "100 Back" },
  { event: "2|200|1", key: "swim200BackSeconds", stroke: "Back", distance: 200, diving: false, label: "200 Back" },
  { event: "3|50|1", key: "swim50BreastSeconds", stroke: "Breast", distance: 50, diving: false, label: "50 Breast" },
  { event: "3|100|1", key: "swim100BreastSeconds", stroke: "Breast", distance: 100, diving: false, label: "100 Breast" },
  { event: "3|200|1", key: "swim200BreastSeconds", stroke: "Breast", distance: 200, diving: false, label: "200 Breast" },
  { event: "4|50|1", key: "swim50FlySeconds", stroke: "Fly", distance: 50, diving: false, label: "50 Fly" },
  { event: "4|100|1", key: "swim100FlySeconds", stroke: "Fly", distance: 100, diving: false, label: "100 Fly" },
  { event: "4|200|1", key: "swim200FlySeconds", stroke: "Fly", distance: 200, diving: false, label: "200 Fly" },
  { event: "5|100|1", key: "swim100IMSeconds", stroke: "IM", distance: 100, diving: false, label: "100 IM" },
  { event: "5|200|1", key: "swim200IMSeconds", stroke: "IM", distance: 200, diving: false, label: "200 IM" },
  { event: "5|400|1", key: "swim400IMSeconds", stroke: "IM", distance: 400, diving: false, label: "400 IM" },
  { event: "H|1", key: "swim1MeterDivingPoints", stroke: "Diving", distance: 1, diving: true, label: "1-Meter Diving" },
  { event: "H|3", key: "swim3MeterDivingPoints", stroke: "Diving", distance: 3, diving: true, label: "3-Meter Diving" },
];

/**
 * Relay events from the same endpoint. Relay rows have no individual swimmer,
 * so they are team results and use a separate parser.
 */
export const SWIM_RELAY_EVENTS = [
  { event: "6|200|1", key: "swim200FreeRelaySeconds", stroke: "Free Relay", distance: 200, diving: false, label: "200 Free Relay" },
  { event: "6|400|1", key: "swim400FreeRelaySeconds", stroke: "Free Relay", distance: 400, diving: false, label: "400 Free Relay" },
  { event: "6|800|1", key: "swim800FreeRelaySeconds", stroke: "Free Relay", distance: 800, diving: false, label: "800 Free Relay" },
  { event: "7|200|1", key: "swim200MedleyRelaySeconds", stroke: "Medley Relay", distance: 200, diving: false, label: "200 Medley Relay" },
  { event: "7|400|1", key: "swim400MedleyRelaySeconds", stroke: "Medley Relay", distance: 400, diving: false, label: "400 Medley Relay" },
];

const EVENTS_BY_KEY = new Map(SWIM_EVENTS.map((entry) => [entry.key, entry]));
const RELAY_EVENTS_BY_KEY = new Map(SWIM_RELAY_EVENTS.map((entry) => [entry.key, entry]));

const STROKE_BY_CODE = {
  "1": "Free",
  "2": "Back",
  "3": "Breast",
  "4": "Fly",
  "5": "IM",
  "6": "Free Relay",
  "7": "Medley Relay",
  H: "Diving",
};

const TIMED_STROKES = new Set(["1", "2", "3", "4", "5", "6", "7"]);

function round2(value) {
  return Number(value.toFixed(2));
}

/** Coerce a SwimCloud numeric string (seconds or points) to a finite number. */
export function parseSwimTimeSeconds(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? round2(value) : null;
  }
  const text = String(value ?? "").trim();
  if (!text) return null;
  // Colon times ("1:52.37", "16:45.10") are accepted in case a feed returns a
  // formatted time instead of SwimCloud's usual seconds string.
  if (text.includes(":")) {
    const parts = text.split(":").map((part) => Number(part));
    if (parts.some((part) => !Number.isFinite(part))) return null;
    let seconds = 0;
    for (const part of parts) seconds = seconds * 60 + part;
    return Number.isFinite(seconds) ? round2(seconds) : null;
  }
  const number = Number(text.replace(/,/g, ""));
  return Number.isFinite(number) ? round2(number) : null;
}

function eventConfigFrom(input) {
  if (!input) return null;
  if (typeof input === "string") {
    return EVENTS_BY_KEY.get(input) || SWIM_EVENTS.find((entry) => entry.event === input) || null;
  }
  if (typeof input === "object") return input;
  return null;
}

/** Stat key for a SwimCloud individual event's fields. */
export function swimStatKeyForEvent(eventDistance, eventStroke, eventCourse) {
  const stroke = String(eventStroke ?? "").trim();
  const distance = Number(eventDistance);
  if (!stroke || !Number.isFinite(distance)) return null;
  const course = String(eventCourse ?? "").trim().toUpperCase();
  // Top-times views are short-course yards ("Y"). An empty course is how the
  // API reports diving rows. Other courses are not mixed into yard times.
  if (course && course !== "Y") return null;
  const match = SWIM_EVENTS.find(
    (entry) =>
      entry.stroke === STROKE_BY_CODE[stroke] &&
      entry.distance === distance,
  );
  return match?.key ?? null;
}

/** Stat key for a SwimCloud relay event's fields. */
export function swimRelayStatKeyForEvent(eventDistance, eventStroke, eventCourse) {
  const stroke = String(eventStroke ?? "").trim();
  const distance = Number(eventDistance);
  if (!stroke || !Number.isFinite(distance)) return null;
  const course = String(eventCourse ?? "").trim().toUpperCase();
  if (course && course !== "Y") return null;
  const match = SWIM_RELAY_EVENTS.find(
    (entry) => entry.stroke === STROKE_BY_CODE[stroke] && entry.distance === distance,
  );
  return match?.key ?? null;
}

/** Readable label for a SwimCloud stat key, or null when it is not one. */
export function swimEventLabel(key) {
  return EVENTS_BY_KEY.get(key)?.label || RELAY_EVENTS_BY_KEY.get(key)?.label || null;
}

function normalizeSwimmerName(row) {
  const swimmer = row?.swimmer && typeof row.swimmer === "object" ? row.swimmer : null;
  const preferred =
    (typeof swimmer?.display_name === "string" && swimmer.display_name.trim()) ||
    (typeof row?.display_name === "string" && row.display_name.trim()) ||
    (typeof swimmer?.name === "string" && swimmer.name.trim()) ||
    "";
  if (!preferred) return "";
  // Some records use "Last, First". Convert to "First Last" only for display;
  // the stable key is always the numeric SwimCloud swimmer id.
  if (preferred.includes(",")) {
    const [last, first] = preferred.split(",");
    const converted = `${first.trim()} ${last.trim()}`.trim();
    return converted || preferred;
  }
  return preferred.replace(/\s+/g, " ").trim();
}

function isTeamRow(row) {
  if (!row || typeof row !== "object") return true;
  if (row.swimmer_id === null || row.swimmer_id === undefined) return true;
  if (!row.swimmer || typeof row.swimmer !== "object") return true;
  if (Number(row.numlegs) > 1) return true;
  // A swimmer's leg on a relay can still be a legitimate individual result
  // (a leadoff split, for example). Those rows keep the swimmer and numlegs=1,
  // so only relay rows without an individual swimmer are skipped here.
  const first = String(row.swimmer.first_name ?? "").trim().toLowerCase();
  const last = String(row.swimmer.last_name ?? "").trim().toLowerCase();
  const name = `${first} ${last}`.trim();
  // Diving teams appear as synthetic swimmers such as "W-Diving A-Team".
  if (/(?:^|\s)(?:a|b|c|d)-team(?:\s|$)/i.test(name)) return true;
  if (/diving/.test(first) || /relay/.test(last) || /relay/.test(first)) return true;
  return false;
}

/**
 * Parse one SwimCloud top-times response for one individual event.
 *
 * Returns a Map keyed by `swimmer:<id>` with
 * `{ swimmerId, name, stats: { [eventKey]: value } }`.
 * Timed events keep the lowest time; diving keeps the highest score. Missing or
 * non-finite values are skipped, never zero-filled. Relay/team rows are skipped
 * here and handled by parseSwimcloudRelayTopTimes.
 */
export function parseSwimcloudTopTimes(json, eventConfig) {
  const config = eventConfigFrom(eventConfig);
  const rows = Array.isArray(json)
    ? json
    : Array.isArray(json?.results)
      ? json.results
      : [];
  const entries = new Map();
  if (rows.length === 0) return entries;

  for (const row of rows) {
    if (isTeamRow(row)) continue;
    const value = parseSwimTimeSeconds(row.eventtime);
    if (value === null) continue;
    const configKey = config?.key ?? null;
    const derivedKey = swimStatKeyForEvent(row.eventdistance, row.eventstroke, row.eventcourse);
    const key = derivedKey || configKey;
    if (!key) continue;
    const eventMeta = EVENTS_BY_KEY.get(key) || config || null;
    const strokeCode = String(row.eventstroke ?? "").trim();
    const diving = eventMeta?.diving ?? strokeCode === "H";
    // A zero race time is not a real performance; keep a reported diving score
    // of zero only if a source ever supplies one.
    if (!diving && value <= 0) continue;
    if (diving && value < 0) continue;

    const swimmerIdRaw = row.swimmer_id ?? row.swimmer?.id;
    if (swimmerIdRaw === null || swimmerIdRaw === undefined) continue;
    const swimmerId = String(swimmerIdRaw);
    const name = normalizeSwimmerName(row);
    if (!name) continue;
    const mapKey = `swimmer:${swimmerId}`;
    const existing = entries.get(mapKey);
    if (!existing) {
      entries.set(mapKey, {
        swimmerId,
        name,
        stats: { [key]: value },
      });
      continue;
    }
    if (!existing.name && name) existing.name = name;
    const previous = existing.stats[key];
    const better =
      previous === undefined
        ? true
        : diving
          ? value > previous
          : value < previous;
    if (better) existing.stats[key] = value;
  }
  return entries;
}

/**
 * Parse one SwimCloud top-times response for one relay event. Relay rows have
 * no individual swimmer, so this returns team-level stats:
 * `{ stats: { [eventKey]: bestSeconds } }`, or null when no relay time exists.
 */
export function parseSwimcloudRelayTopTimes(json, eventConfig) {
  const config = eventConfigFrom(eventConfig);
  const rows = Array.isArray(json)
    ? json
    : Array.isArray(json?.results)
      ? json.results
      : [];
  let best = null;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    // Relay rows have no individual swimmer. Skip individual rows if a feed
    // ever mixes them into a relay query.
    const isRelay =
      row.swimmer_id === null ||
      row.swimmer_id === undefined ||
      Number(row.numlegs) > 1 ||
      !row.swimmer;
    if (!isRelay) continue;
    const value = parseSwimTimeSeconds(row.eventtime);
    if (value === null || value <= 0) continue;
    const key =
      swimRelayStatKeyForEvent(row.eventdistance, row.eventstroke, row.eventcourse) ||
      config?.key ||
      null;
    if (!key) continue;
    const previous = best?.stats?.[key];
    if (previous === undefined || value < previous) {
      best = { stats: { [key]: value } };
    }
  }
  return best;
}

/**
 * Merge several parsed event maps into one map keyed by SwimCloud swimmer id.
 * Useful because scripts fetch each event separately.
 */
export function mergeSwimcloudEntries(target, source) {
  const map = target instanceof Map ? target : new Map();
  for (const [key, entry] of source || []) {
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        swimmerId: entry.swimmerId,
        name: entry.name,
        stats: { ...(entry.stats || {}) },
      });
      continue;
    }
    if (!existing.name && entry.name) existing.name = entry.name;
    existing.stats = { ...(existing.stats || {}), ...(entry.stats || {}) };
  }
  return map;
}

/** True when a SwimCloud row is an individual timed/diving performance. */
export function isSwimcloudIndividualRow(row) {
  return !isTeamRow(row);
}

/** True for a timed (non-diving) stroke code. */
export function isTimedSwimStroke(stroke) {
  return TIMED_STROKES.has(String(stroke ?? "").trim());
}
