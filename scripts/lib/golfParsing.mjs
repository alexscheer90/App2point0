/**
 * Golf results parsing shared by scripts/fetch-mac-stats.mjs and the sports
 * data checks.
 *
 * Sources:
 *   - School Sidearm golf schedule pages. Newer Sidearm pages ship the whole
 *     schedule in a Nuxt payload; older templates render the same result text
 *     in the scoreboard and game cards. Only numbers printed by the source are
 *     kept. "No Team Score" stays empty instead of becoming zero.
 *   - Golfstat public leaderboards (results.golfstat.com), which are plain
 *     HTML tables built from positioned <div> cells. Player and team
 *     leaderboards are parsed into rounds and totals.
 *
 * Nothing here invents a score. Missing rounds, cuts, ties or team results
 * leave the related field null/omitted.
 */

const PLACEHOLDER_RESULTS = new Set([
  "",
  "-",
  "--",
  "tbd",
  "tba",
  "cancelled",
  "canceled",
  "postponed",
  "ppd",
  "no contest",
]);

/** Decode the HTML entities Sidearm and Golfstat pages use. */
export function decodeGolfEntities(value) {
  const named = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
    ndash: "-",
    mdash: "-",
    rsquo: "'",
    lsquo: "'",
    ldquo: '"',
    rdquo: '"',
    dagger: "\u2020",
    Dagger: "\u2020",
  };
  return String(value ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return " ";
      }
    })
    .replace(/&#(\d+);/g, (_match, code) => {
      try {
        return String.fromCodePoint(Number(code));
      } catch {
        return " ";
      }
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => named[name] ?? match);
}

/** Plain text from one HTML fragment; scripts and comments never leak in. */
export function stripGolfHtml(value) {
  return decodeGolfEntities(
    String(value ?? "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\?xml[\s\S]*?\?>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u00a0\t\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanGolfText(value) {
  return stripGolfHtml(value)
    .replace(/\u2020/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseNuxtPayload(html) {
  const match = String(html ?? "").match(/id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** Nuxt stores state in a flat array; integers point at other array entries. */
function resolveNuxtValue(array, value, depth = 0) {
  if (depth > 12) return undefined;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < array.length) {
    const target = array[value];
    if (Array.isArray(target)) {
      return target.map((entry) => resolveNuxtValue(array, entry, depth + 1));
    }
    if (target && typeof target === "object") {
      const resolved = {};
      for (const [key, entry] of Object.entries(target)) {
        resolved[key] = resolveNuxtValue(array, entry, depth + 1);
      }
      return resolved;
    }
    return target;
  }
  return value;
}

const MONTHS = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function toIsoDate(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const text = raw.match(/\b([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (text) {
    const month = MONTHS[text[1].toLowerCase()];
    const day = Number(text[2]);
    const year = Number(text[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return null;
}

/** "T3rd", "T4", "6th", "5th" -> 6 / 4 / 3 / 5. Ties keep their numeric place. */
function parsePlaceToken(raw) {
  const text = String(raw ?? "").trim();
  const match = text.match(/^T?\s*-?\s*(\d+)(?:st|nd|rd|th)?$/i);
  if (!match) return null;
  const place = Number(match[1]);
  return Number.isFinite(place) && place > 0 ? place : null;
}

function nullableText(raw) {
  const text = cleanGolfText(raw);
  if (!text || text === "-" || text === "--") return null;
  return text;
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = cleanGolfText(value);
    if (text && !PLACEHOLDER_RESULTS.has(text.toLowerCase())) return text;
  }
  return "";
}

/**
 * Parse one Sidearm golf result string into team placement and score.
 *
 * Supported official formats seen on school pages:
 *   "6th of 12 Teams / 857 (-7)"        -> place 6, field 12, score 857, par -7
 *   "T3rd of 13 Teams / 860 (+8)"       -> place 3, field 13, score 860, par +8
 *   "No Team Score"                     -> all null (a real result, not zero)
 *   "623/5th"                           -> score 623, place 5
 *   "2nd (+28,298-290 - 588)"           -> place 2, par +28, score 588
 *   "12th, (+57, 312-301-308 - 921)"    -> place 12, par +57, score 921
 */
export function parseGolfTeamResult(raw) {
  const empty = { teamPlace: null, fieldSize: null, teamScore: null, toPar: null };
  const rawText = cleanGolfText(raw).replace(/[\u2013\u2014]/g, "-");
  if (!rawText) return empty;
  const lower = rawText.toLowerCase();
  if (lower === "no team score" || PLACEHOLDER_RESULTS.has(lower)) return empty;

  // Place of N Teams / score (toPar)
  let match = rawText.match(
    /^(T\s*)?(\d+)(?:st|nd|rd|th)?\s+of\s+(\d+)\s+Teams?\b\s*(?:[\/|-]\s*)?(?:(\d{3,4})\b)?\s*(?:\(\s*([+-]?\d+|E)\s*\))?/i,
  );
  if (match) {
    return {
      teamPlace: Number(match[2]),
      fieldSize: Number(match[3]),
      teamScore: match[4] ? Number(match[4]) : null,
      toPar: match[5] ? match[5].toUpperCase() : null,
    };
  }

  // Score/place format used by some schools' scoreboard rows: "933/5th".
  match = rawText.match(/^(\d{3,4})\s*\/\s*(T\s*)?(\d+)(?:st|nd|rd|th)?\b/i);
  if (match) {
    return {
      teamPlace: Number(match[3]),
      fieldSize: null,
      teamScore: Number(match[1]),
      toPar: null,
    };
  }

  // Place (toPar, round-round - total) format used by Akron and others.
  match = rawText.match(
    /^(T\s*)?(\d+)(?:st|nd|rd|th)?\s*,?\s*\(\s*([+-]?\d+|E)\s*(?:,\s*([^)]*?))?\)/i,
  );
  if (match) {
    const inside = (match[4] ?? "").replace(/[\u2013\u2014]/g, "-").trim();
    let teamScore = null;
    if (inside) {
      const total = inside.match(/(?:^|\s)-\s*(\d{3,4})\s*$/);
      if (total) {
        teamScore = Number(total[1]);
      } else if (/^\d{3,4}$/.test(inside)) {
        teamScore = Number(inside);
      }
    }
    return {
      teamPlace: Number(match[2]),
      fieldSize: null,
      teamScore,
      toPar: match[3].toUpperCase(),
    };
  }

  // A bare place is still a real team finish ("5th") when no score is shown.
  match = rawText.match(/^(T\s*)?(\d+)(?:st|nd|rd|th)\b/i);
  if (match) {
    return { teamPlace: Number(match[2]), fieldSize: null, teamScore: null, toPar: null };
  }

  return empty;
}

function golfstatTidFromUrls(urls) {
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw) continue;
    const url = decodeGolfEntities(raw);
    if (!/golfstat\.com/i.test(url)) continue;
    const match = url.match(/[?&](?:amp;)?tid=(\d+)/i) || url.match(/\btid=(\d+)/i);
    if (match) return match[1];
  }
  return null;
}

function buildScheduleEvent({ date, eventName, rawResult, tid, scheduled }) {
  const name = cleanGolfText(eventName);
  if (!name) return null;
  const resultText = cleanGolfText(rawResult);
  const realResult = resultText && !PLACEHOLDER_RESULTS.has(resultText.toLowerCase());
  const parsed = realResult ? parseGolfTeamResult(resultText) : {
    teamPlace: null,
    fieldSize: null,
    teamScore: null,
    toPar: null,
  };
  let status = null;
  if (realResult) status = "completed";
  else if (scheduled) status = "scheduled";
  return {
    date: date ?? null,
    eventName: name,
    teamPlace: parsed.teamPlace,
    fieldSize: parsed.fieldSize,
    teamScore: parsed.teamScore,
    toPar: parsed.toPar,
    tid: tid ?? null,
    status,
  };
}

function eventDedupeKey(event) {
  return `${normalizeKey(event.eventName)}|${event.date ?? ""}`;
}

function dedupeEvents(events) {
  const byKey = new Map();
  for (const event of events) {
    if (!event) continue;
    const key = eventDedupeKey(event);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, event);
      continue;
    }
    // Keep the richer row when the same event/date appears in two copies
    // (for example the scoreboard slider and the schedule card list).
    const score = (row) =>
      (row.status === "completed" ? 4 : row.status === "scheduled" ? 1 : 0) +
      (row.teamScore !== null ? 2 : 0) +
      (row.teamPlace !== null ? 1 : 0) +
      (row.tid ? 1 : 0);
    if (score(event) > score(existing)) byKey.set(key, event);
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return 0;
  });
}

function parseNuxtGolfSchedule(html) {
  const array = parseNuxtPayload(html);
  if (!Array.isArray(array)) return [];
  const events = [];
  const seenIds = new Set();
  for (let index = 0; index < array.length; index += 1) {
    const raw = array[index];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    if (!("opponent" in raw) || !("date" in raw)) continue;
    if (!("result" in raw)) continue;
    if (!("media" in raw) && !("game_links" in raw) && !("game_state_display" in raw)) continue;
    let game;
    try {
      game = resolveNuxtValue(array, index);
    } catch {
      continue;
    }
    if (!game || typeof game !== "object") continue;
    const id = game.id ?? null;
    if (id !== null && seenIds.has(id)) continue;
    const opponent = game.opponent;
    const opponentName =
      typeof opponent === "string"
        ? opponent
        : opponent && typeof opponent === "object"
          ? opponent.title ?? opponent.name ?? opponent.full_name
          : null;
    // Some schools name the golf tournament in `tournament.title` and use
    // `opponent` for the host school; others use the tournament as opponent.
    const tournament = game.tournament;
    const tournamentName =
      typeof tournament === "string"
        ? tournament
        : tournament && typeof tournament === "object"
          ? tournament.title ?? tournament.name
          : null;
    const eventName = cleanGolfText(tournamentName) || cleanGolfText(game.event_name) || opponentName;
    if (!eventName) continue;
    const resultObj =
      game.result && typeof game.result === "object" && !Array.isArray(game.result)
        ? game.result
        : null;
    const rawResult = resultObj
      ? firstNonEmpty(
          resultObj.prescore_info,
          resultObj.postscore_info,
          resultObj.team_score,
          resultObj.opponent_score,
        )
      : "";
    const stateText = String(game.game_state_display ?? game.status ?? "").toLowerCase();
    const scheduled = !rawResult && /sched|upcoming/.test(stateText);
    const urls = [];
    if (game.media && typeof game.media === "object") {
      if (game.media.stats && typeof game.media.stats === "object") urls.push(game.media.stats.url);
      const files = Array.isArray(game.media.gamefiles) ? game.media.gamefiles : [];
      for (const file of files) {
        if (file && typeof file === "object") urls.push(file.gamefileLink, file.url);
      }
    }
    if (Array.isArray(game.game_links)) {
      for (const link of game.game_links) {
        if (typeof link === "string") urls.push(link);
        else if (link && typeof link === "object") urls.push(link.url, link.href);
      }
    }
    const event = buildScheduleEvent({
      date: toIsoDate(game.date),
      eventName,
      rawResult,
      tid: golfstatTidFromUrls(urls),
      scheduled,
    });
    if (!event) continue;
    if (id !== null) seenIds.add(id);
    events.push(event);
  }
  return dedupeEvents(events);
}

function golfstatTidsFromHtml(html) {
  const map = new Map();
  for (const match of String(html ?? "").matchAll(/<a\b[^>]*href="([^"]*golfstat\.com[^"]*)"[^>]*>/gi)) {
    const href = decodeGolfEntities(match[1]);
    const tid = href.match(/[?&](?:amp;)?tid=(\d+)/i)?.[1] || href.match(/\btid=(\d+)/i)?.[1];
    if (!tid) continue;
    const tag = match[0];
    const label = tag.match(/aria-label="([^"]*)"/i)?.[1] ?? tag.match(/title="([^"]*)"/i)?.[1];
    if (!label) continue;
    const text = cleanGolfText(label);
    const hint = text.match(/(?:^|\s)(?:vs\.?|versus|at)\s+(.*?)\s+on\s+/i)?.[1] ?? null;
    if (hint) {
      const key = normalizeKey(hint);
      if (!map.has(key)) map.set(key, tid);
    }
  }
  return map;
}

function parseHtmlGolfSchedule(html) {
  const events = [];
  const tidyMap = golfstatTidsFromHtml(html);
  const source = String(html ?? "");
  for (const match of source.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)) {
    const text = cleanGolfText(match[1]);
    const eventMatch = text.match(
      /^Completed Event:\s*(.+?)\s+(?:versus|vs\.?|at)\s+(.+?)\s+on\s+([A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})\s*(.*)$/i,
    );
    if (!eventMatch) continue;
    const eventName = eventMatch[2].trim();
    const dateText = eventMatch[3];
    const tail = eventMatch[4].replace(/^[\s,;:|\-]+/, "").trim();
    const date = toIsoDate(dateText);
    const tid = date ? tidyMap.get(normalizeKey(eventName)) ?? null : null;
    const event = buildScheduleEvent({
      date,
      eventName,
      rawResult: tail,
      tid,
      scheduled: false,
    });
    if (event) events.push(event);
  }
  return dedupeEvents(events);
}

/**
 * Parse a school Sidearm golf schedule page.
 *
 * Returns one object per schedule entry:
 *   { date, eventName, teamPlace, fieldSize, teamScore, toPar, tid, status }
 * `status` is "completed" only when the source prints real result text (for
 * example "6th of 12 Teams / 857 (-7)" or "No Team Score"). Scheduled events
 * have null result fields. The same event/date shown in both the scoreboard
 * and the schedule list is returned once.
 */
export function parseSidearmGolfSchedule(html) {
  const fromNuxt = parseNuxtGolfSchedule(html);
  if (fromNuxt.length > 0) return fromNuxt;
  return parseHtmlGolfSchedule(html);
}

/**
 * Number placed first in a Golfstat place cell ("T4" -> 4). Null when the
 * cell is blank, a dash or a cut/withdrawal marker.
 */
function parseGolfstatPlace(raw) {
  const text = cleanGolfText(raw);
  const match = text.match(/^T?\s*-?\s*(\d+)$/i);
  return match ? Number(match[1]) : null;
}

function parseGolfstatNumber(raw) {
  const text = cleanGolfText(raw);
  if (!text) return null;
  const cleaned = text.replace(/[†*]/g, "").trim();
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Cells in a Golfstat leaderboard row are divs with a pixel width. */
function getGolfstatCells(rowHtml) {
  const starts = [
    ...String(rowHtml ?? "").matchAll(
      /<div[^>]*style="[^"]*border\s*:\s*1px solid silver;\s*width\s*:\s*(\d+)px[^"]*"[^>]*>/gi,
    ),
  ];
  const cells = [];
  for (let i = 0; i < starts.length; i += 1) {
    const match = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1].index : rowHtml.length;
    const inner = rowHtml.slice(match.index + match[0].length, end);
    const rounds = [
      ...inner.matchAll(/<round_score>\s*([+-]?\d+(?:\.\d+)?)\s*<\/round_score>/gi),
    ]
      .map((round) => Number(round[1]))
      .filter((value) => Number.isFinite(value));
    cells.push({
      width: Number(match[1]),
      text: cleanGolfText(inner),
      rounds,
    });
  }
  return cells;
}

function readRoundCells(cells, fromIndex) {
  const rounds = [];
  let lastRoundIndex = -1;
  for (let i = fromIndex; i < cells.length; i += 1) {
    if (cells[i].rounds.length > 0) {
      rounds.push(...cells[i].rounds);
      lastRoundIndex = i;
    }
  }
  if (rounds.length === 0) {
    // Some pages do not emit <round_score>; the cells after Today, except the
    // final Total cell, hold numeric round scores.
    for (let i = fromIndex; i < cells.length - 1; i += 1) {
      const value = parseGolfstatNumber(cells[i].text);
      if (value !== null) {
        rounds.push(value);
        lastRoundIndex = i;
      }
    }
  }
  let total = null;
  const startAfter = lastRoundIndex >= 0 ? lastRoundIndex + 1 : fromIndex;
  for (let i = cells.length - 1; i >= startAfter; i -= 1) {
    const value = parseGolfstatNumber(cells[i].text);
    if (value !== null) {
      total = value;
      break;
    }
  }
  return { rounds, total };
}

function parseGolfstatMetadata(html) {
  const text = stripGolfHtml(html);
  const header = text.match(/^(player|team)\s*-\s*(.*?)\s*-\s*(\d{4}-\d{2}-\d{2})\b/i);
  const title = header ? header[2].trim() : null;
  const date = header ? header[3] : null;
  let course = null;
  const leaderboard = text.match(/\b(?:Player|Team)\s+Leaderboard\s+(.*?)\s+Par\s+\d+/i);
  if (leaderboard) {
    course = leaderboard[1].trim().replace(/[\s-]+$/, "") || null;
  }
  return { title, date, course };
}

/**
 * Parse a Golfstat public leaderboard page (pg=player or pg=team).
 *
 * Returns:
 *   {
 *     title, date, course,
 *     players: [{ place, name, team, toPar, today, rounds, total }],
 *     teams:   [{ place, team, toPar, rounds, total }]
 *   }
 * Place "T4" is returned as numeric 4; a blank/dash place is null. Round
 * scores are numbers only when the page prints a number. A total is null when
 * the page leaves it blank (cut, withdrawn or in progress).
 */
export function parseGolfstatLeaderboard(html) {
  const source = String(html ?? "");
  const meta = parseGolfstatMetadata(source);
  const players = [];
  const teams = [];
  const seenPlayers = new Set();
  const seenTeams = new Set();

  for (const part of source.split(/<div[^>]*style="[^"]*color:\s*black;\s*[^"]*"[^>]*>/i)) {
    if (!/border\s*:\s*1px solid silver;\s*width\s*:\s*\d+px/i.test(part)) continue;
    const cells = getGolfstatCells(part);
    if (cells.length < 7) continue;
    const name = cells[2]?.text ?? "";
    const team = cells[3]?.text ?? "";
    if (!name || /^player$/i.test(name) || /^team$/i.test(name)) continue;
    const place = parseGolfstatPlace(cells[0]?.text);
    const { rounds, total } = readRoundCells(cells, 7);
    const toPar = nullableText(cells[4]?.text);
    const today = nullableText(cells[6]?.text);
    const key = `${normalizeKey(name)}|${normalizeKey(team)}|${place ?? ""}|${total ?? ""}|${rounds.join(",")}`;
    if (seenPlayers.has(key)) continue;
    seenPlayers.add(key);
    players.push({
      place,
      name,
      team,
      toPar,
      today,
      rounds,
      total,
    });
  }

  for (const part of source.split(
    /<div[^>]*style="[^"]*background-color:\s*#[0-9a-fA-F]{6};\s*white-space:\s*nowrap;[^"]*"[^>]*>/i,
  )) {
    if (!/border\s*:\s*1px solid silver;\s*width\s*:\s*\d+px/i.test(part)) continue;
    const cells = getGolfstatCells(part);
    if (cells.length < 6) continue;
    const team = cells[2]?.text ?? "";
    if (!team || /^(team|player)$/i.test(team)) continue;
    if (/^(team|player)$/i.test(cells[3]?.text ?? "")) continue;
    if (!/getTeamScorecard\(/i.test(part) && parseGolfstatPlace(cells[0]?.text) === null) continue;
    const place = parseGolfstatPlace(cells[0]?.text);
    const { rounds, total } = readRoundCells(cells, 6);
    const toPar = nullableText(cells[3]?.text);
    const key = `${normalizeKey(team)}|${place ?? ""}|${total ?? ""}|${rounds.join(",")}`;
    if (seenTeams.has(key)) continue;
    seenTeams.add(key);
    teams.push({
      place,
      team,
      toPar,
      rounds,
      total,
    });
  }

  return {
    title: meta.title,
    date: meta.date,
    course: meta.course,
    players,
    teams,
  };
}

/** Lowercase, accent-free name used to match leaderboard rows to rosters. */
export function normalizeGolfName(name) {
  return normalizeKey(name);
}

/**
 * Summarize one school's Golfstat player rows across tournaments.
 *
 * Input is an array of player rows (as returned by
 * parseGolfstatLeaderboard().players) filtered to that school. Rows may carry
 * an `eventId`, `eventName` or `tid` property; when present, eventsPlayed is
 * the number of distinct values, otherwise each row counts as one event.
 *
 * The result is keyed by normalized player name. Only attributes supported by
 * printed numbers are included:
 *   roundsPlayed, scoringAverage, lowRound, bestFinish, eventsPlayed
 * A player without rounds has no scoringAverage/lowRound key; a player without
 * a numeric finish has no bestFinish key. Nothing is zero-filled.
 */
export function summarizeGolfPlayers(playersForSchool) {
  const groups = new Map();
  const rows = Array.isArray(playersForSchool) ? playersForSchool : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const name = cleanGolfText(row.name);
    if (!name) continue;
    const key = normalizeGolfName(name);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = {
        rounds: [],
        places: [],
        events: new Set(),
      };
      groups.set(key, group);
    }
    const rounds = Array.isArray(row.rounds) ? row.rounds : [];
    for (const round of rounds) {
      if (typeof round === "number" && Number.isFinite(round)) group.rounds.push(round);
    }
    const place = row.place;
    if (typeof place === "number" && Number.isFinite(place) && place > 0) {
      group.places.push(place);
    }
    const eventId = row.eventId ?? row.eventName ?? row.tournament ?? row.tid;
    group.events.add(eventId !== undefined && eventId !== null && eventId !== "" ? String(eventId) : Symbol("row"));
  }

  const summary = {};
  for (const [key, group] of groups) {
    const entry = { eventsPlayed: group.events.size };
    if (group.rounds.length > 0) {
      const total = group.rounds.reduce((sum, value) => sum + value, 0);
      entry.roundsPlayed = group.rounds.length;
      entry.scoringAverage = Number((total / group.rounds.length).toFixed(2));
      entry.lowRound = Math.min(...group.rounds);
    }
    if (group.places.length > 0) entry.bestFinish = Math.min(...group.places);
    summary[key] = entry;
  }
  return summary;
}

/**
 * Convert one summarizeGolfPlayers() entry into the player stat keys used by
 * the app. Missing values are omitted; real zeros (none possible here except
 * counts) stay numbers.
 */
export function golfPlayerStatsToStatKeys(entry) {
  const stats = {};
  if (!entry || typeof entry !== "object") return stats;
  if (Number.isFinite(entry.roundsPlayed)) stats.golfRoundsPlayed = entry.roundsPlayed;
  if (Number.isFinite(entry.scoringAverage)) stats.golfScoringAverage = entry.scoringAverage;
  if (Number.isFinite(entry.lowRound)) stats.golfLowRound = entry.lowRound;
  if (Number.isFinite(entry.bestFinish)) stats.golfBestFinish = entry.bestFinish;
  if (Number.isFinite(entry.eventsPlayed)) stats.golfEventsPlayed = entry.eventsPlayed;
  return stats;
}

/**
 * Summarize a team's Sidearm golf schedule events.
 *
 * Multi-day rows for one tournament (for example "Rocket Classic" on Sep 14
 * and Sep 15) are merged into one tournament using the final played row with
 * a result. Only completed events with real result text count.
 *
 * Returns stat keys:
 *   golfEvents             number of completed tournament events
 *   golfBestFinish         best numeric team place (only when one exists)
 *   golfWins               first-place finishes (only when places exist)
 *   golfTopFiveFinishes    top-five finishes (only when places exist)
 * A scoring average is not returned because the schedule summary does not
 * give a trustworthy round count; no round count is guessed.
 */
export function summarizeGolfTeamSchedule(events) {
  const groups = new Map();
  const list = Array.isArray(events) ? events : [];
  for (const event of list) {
    if (!event || event.status !== "completed") continue;
    const eventName = cleanGolfText(event.eventName);
    if (!eventName) continue;
    const key = normalizeKey(eventName);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }

  const finalEvents = [];
  for (const rows of groups.values()) {
    const sorted = [...rows].sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
    let chosen = null;
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const row = sorted[i];
      if (
        (typeof row.teamPlace === "number" && Number.isFinite(row.teamPlace)) ||
        (typeof row.teamScore === "number" && Number.isFinite(row.teamScore))
      ) {
        chosen = row;
        break;
      }
    }
    if (!chosen) chosen = sorted[sorted.length - 1];
    finalEvents.push(chosen);
  }

  const summary = {};
  if (finalEvents.length === 0) return summary;
  summary.golfEvents = finalEvents.length;
  const places = finalEvents
    .map((event) => event.teamPlace)
    .filter((place) => typeof place === "number" && Number.isFinite(place) && place > 0);
  if (places.length > 0) {
    summary.golfBestFinish = Math.min(...places);
    summary.golfWins = places.filter((place) => place === 1).length;
    summary.golfTopFiveFinishes = places.filter((place) => place <= 5).length;
  }
  return summary;
}
