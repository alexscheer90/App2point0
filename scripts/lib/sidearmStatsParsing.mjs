/**
 * School Sidearm cumulative statistics parsing and player matching.
 *
 * Each school's Sidearm site publishes one cumulative stats page per team and
 * season (/sports/<sport>/stats/<year>). The page ships every player's totals
 * as JSON in its __NUXT_DATA__ payload. That page is the primary source for
 * individual player statistics; NCAA leaderboards cover only the national
 * leaders, so most roster athletes never appeared there.
 *
 * Rules kept here so they can be tested without the network:
 * - a stat the source marks with -1, blank or "-" is unavailable and is left
 *   out; a real 0 from the source is kept as 0;
 * - rows are matched to roster athletes by Sidearm roster bio id first, then
 *   by an exact full name, then by a unique jersey number plus last name. A
 *   conflicting bio id blocks a name-only match, so two athletes with the same
 *   name never share stats;
 * - football publishes separate position-group lists with the same generic
 *   column names, so those keys carry their category prefix;
 * - baseball and softball repeat the same player in hitting, fielding and
 *   pitching lists. Their ambiguous columns (strikeouts, picked off) carry the
 *   category prefix so a two-way player keeps both numbers;
 * - earlier seasons are kept next to new ones, and previously verified numbers
 *   fill any season or key that a failed or partial import did not return.
 */

import { normalizeName } from "./rosterParsing.mjs";

const PAYLOAD_META = new Set([
  "playerName",
  "playerUrl",
  "playerImageUrl",
  "playerUniform",
  "playerUniform2",
  "playerRosterBioId",
  "nameFromStats",
  "isAFooterStat",
  "number",
  "meetsMinHittingStats",
  "meetsMinPitchingStats",
  "meetsMinFieldingStats",
]);

// Fields repeated by every category for the same player; they are not prefixed.
const SHARED_STAT_FIELDS = new Set(["gamesPlayed", "gamesStarted", "gamesPlayedAndStarted"]);

const AGGREGATE_ROWS = new Set(["team", "opponents", "total", "totals"]);

// How many games a player got into, as opposed to what they did in them.
const BIGGEST_WINS = new Set([
  "gamesPlayed",
  "gamesStarted",
  "gamesPlayedAndStarted",
  "appearances",
  "minutesPlayed",
  "setsPlayed",
]);

// Columns some school templates publish that describe the page, not the player.
const IGNORED_ARCHIVE_FIELDS = new Set(["count", "matches", "seconds", "totalTimeInSeconds"]);

// Columns whose meaning depends on the category list in these sports.
const CATEGORY_AMBIGUOUS_FIELDS = {
  baseball: new Set(["strikeouts", "pickedOff"]),
  softball: new Set(["strikeouts", "pickedOff"]),
};

function capitalise(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** Read the Nuxt state array embedded in a Sidearm page. */
export function parseNuxtPayload(html) {
  const match = String(html || "").match(/id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** Nuxt serializes state as a flat array in which integers index other entries. */
export function resolvePayload(array, value, depth = 0) {
  if (depth > 12) return undefined;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < array.length) {
    const target = array[value];
    if (Array.isArray(target)) return target.map((entry) => resolvePayload(array, entry, depth + 1));
    if (target && typeof target === "object") {
      const resolved = {};
      for (const [key, entry] of Object.entries(target)) {
        resolved[key] = resolvePayload(array, entry, depth + 1);
      }
      return resolved;
    }
    return target;
  }
  return value;
}

/** "Gleason, Tucker" -> "gleason tucker" -> normalized "tucker gleason". */
export function personKey(raw) {
  let name = String(raw || "").trim();
  if (name.includes(",")) {
    const [last, first] = name.split(",");
    name = `${first.trim()} ${last.trim()}`;
  }
  return normalizeName(name);
}

/** Convert one published cell into a number; -1, "-" and blanks mean unavailable. */
export function archiveNumber(raw, key) {
  if (raw === null || raw === undefined) return undefined;
  const text = String(raw).replace(/[%,]/g, "").trim();
  if (text === "" || text === "-") return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  // Sidearm writes -1 for a column that does not apply to this player.
  if (value === -1) return undefined;
  if (/percentage/i.test(key)) {
    return Math.abs(value) <= 1 ? Number((value * 100).toFixed(1)) : value;
  }
  return value;
}

/** Named fields per category, plus whatever is nested a level down. */
function flattenStatRow(row) {
  const leaves = [];
  const walk = (source, group) => {
    for (const [key, value] of Object.entries(source)) {
      if (PAYLOAD_META.has(key)) continue;
      if (value && typeof value === "object") {
        walk(value, key.replace(/Stats$/i, "").toLowerCase());
      } else {
        leaves.push({ leaf: key, group, value });
      }
    }
  };
  walk(row, "");
  return leaves;
}

function rosterField(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
}

/** Sidearm bio id from the row, or from the trailing number of its bio URL. */
export function statsEntryBioId(row) {
  const direct = rosterField(row?.playerRosterBioId);
  if (direct && direct !== "-1") return direct;
  const url = String(row?.playerUrl || "");
  const match = url.match(/\/roster\/[^/]+\/(\d+)(?:[/?#]|$)/);
  return match ? match[1] : undefined;
}

/**
 * Every player's totals for one published season, keyed by Sidearm bio id when
 * available. Values are `{ name, bioId, number, stats }`.
 */
export function parseSidearmSeason(html, sportId) {
  const array = parseNuxtPayload(html);
  if (!array) return new Map();
  const holder = array.find(
    (entry) =>
      entry && typeof entry === "object" && !Array.isArray(entry) && "overallIndividualStats" in entry,
  );
  if (!holder) return new Map();
  const overall = resolvePayload(array, holder.overallIndividualStats);
  if (!overall || typeof overall !== "object") return new Map();

  const rows = [];
  const collect = (value, category) => {
    if (Array.isArray(value)) {
      for (const row of value) {
        if (!row || typeof row !== "object" || row.isAFooterStat) continue;
        const name = String(row.playerName || "").trim();
        if (!name || AGGREGATE_ROWS.has(name.toLowerCase())) continue;
        rows.push({
          name,
          number: rosterField(row.playerUniform),
          bioId: statsEntryBioId(row),
          category,
          leaves: flattenStatRow(row),
        });
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (/conference/i.test(key)) continue;
      const label = key.replace(/^individual/i, "").replace(/Stats$/i, "").toLowerCase();
      collect(child, label || category);
    }
  };
  collect(overall, "");
  if (rows.length === 0) return new Map();

  // A nested column name that appears in more than one nested group needs its
  // group in the key, otherwise two different numbers land under one label.
  const groupsByLeaf = new Map();
  for (const row of rows) {
    for (const { leaf, group } of row.leaves) {
      if (!group) continue;
      if (!groupsByLeaf.has(leaf)) groupsByLeaf.set(leaf, new Set());
      groupsByLeaf.get(leaf).add(group);
    }
  }
  const ambiguous = CATEGORY_AMBIGUOUS_FIELDS[sportId] ?? new Set();
  const keyFor = (leaf, group, category) => {
    if (group) {
      if ((groupsByLeaf.get(leaf)?.size || 0) <= 1) return leaf;
      return group + capitalise(leaf);
    }
    if (SHARED_STAT_FIELDS.has(leaf)) return leaf;
    if (sportId === "football" && category) return category + capitalise(leaf);
    if (ambiguous.has(leaf) && category) return category + capitalise(leaf);
    return leaf;
  };

  const byPlayer = new Map();
  for (const row of rows) {
    const key = row.bioId ? `bio:${row.bioId}` : `name:${personKey(row.name)}`;
    if (!key) continue;
    const player = byPlayer.get(key) || {
      name: row.name,
      bioId: row.bioId,
      number: row.number,
      stats: {},
    };
    if (!player.number && row.number) player.number = row.number;
    for (const { leaf, group, value } of row.leaves) {
      // The payload repeats grouped stats as flattened copies (attackStatsKills
      // next to attackStats.kills); the grouped form is the one to keep.
      if (IGNORED_ARCHIVE_FIELDS.has(leaf) || /^[a-z0-9]+Stats[A-Z]/.test(leaf)) continue;
      const statKey = keyFor(leaf, group, row.category);
      const number = archiveNumber(value, statKey);
      if (number === undefined) continue;
      // Keep a real 0 from the source. -1 / blank values were already dropped,
      // so a zero here means zero, not "unavailable".
      const existing = player.stats[statKey];
      if (existing === undefined) {
        player.stats[statKey] = number;
      } else if (BIGGEST_WINS.has(statKey)) {
        player.stats[statKey] = Math.max(existing, number);
      } else if (existing === 0 && number !== 0) {
        player.stats[statKey] = number;
      }
    }
    byPlayer.set(key, player);
  }
  for (const [key, player] of byPlayer) {
    if (Object.keys(player.stats).length === 0) byPlayer.delete(key);
  }
  return byPlayer;
}

/** Jersey numbers compare without leading zeros or spaces. */
export function normalizeJerseyNumber(raw) {
  const text = String(raw ?? "").trim().replace(/^#/, "");
  if (!text) return "";
  return text.replace(/^0+(?=\d)/, "");
}

/** Build the lookup tables used to match a stats row to one roster athlete. */
export function createRosterIndex(players) {
  const byBioId = new Map();
  const byName = new Map();
  const byNameTokens = new Map();
  const byNumberLastName = new Map();
  for (const player of players) {
    if (!player || typeof player.name !== "string") continue;
    const bioId = rosterField(player.rosterBioId);
    if (bioId) {
      if (!byBioId.has(bioId)) byBioId.set(bioId, []);
      byBioId.get(bioId).push(player);
    }
    const nameKey = personKey(player.name);
    if (nameKey) {
      if (!byName.has(nameKey)) byName.set(nameKey, []);
      byName.get(nameKey).push(player);
      // School stat pages print "Last, First" while rosters print "First Last".
      // Comparing sorted tokens catches the same exact name in either order.
      const tokenKey = nameKey.split(" ").sort().join(" ");
      if (!byNameTokens.has(tokenKey)) byNameTokens.set(tokenKey, []);
      byNameTokens.get(tokenKey).push(player);
    }
    const lastName = nameKey.split(" ").pop();
    const number = normalizeJerseyNumber(player.number);
    if (lastName && number) {
      const key = `${lastName}|${number}`;
      if (!byNumberLastName.has(key)) byNumberLastName.set(key, []);
      byNumberLastName.get(key).push(player);
    }
  }
  return { byBioId, byName, byNameTokens, byNumberLastName };
}

function uniqueMatch(candidates) {
  return Array.isArray(candidates) && candidates.length === 1 ? candidates[0] : null;
}

/** Add a bio id learned from a stats row so later seasons find the athlete. */
function rememberBioId(index, bioId, player) {
  if (!bioId) return;
  const existing = index.byBioId.get(bioId);
  if (!existing) index.byBioId.set(bioId, [player]);
}

/**
 * First names agree when they are equal, one is an initial, or one is a
 * prefix of the other ("Mike" / "Michael"). Used only when a stale bio id on
 * a stats page already disagrees with the roster bio id.
 */
function firstNamesCompatible(entryName, rosterName) {
  const entryKey = personKey(entryName);
  const rosterKey = personKey(rosterName);
  const entryFirst = entryKey.split(" ")[0] ?? "";
  const rosterFirst = rosterKey.split(" ")[0] ?? "";
  if (!entryFirst || !rosterFirst) return false;
  if (entryFirst === rosterFirst) return true;
  if (entryFirst[0] !== rosterFirst[0]) return false;
  return (
    entryFirst.length === 1 ||
    rosterFirst.length === 1 ||
    entryFirst.startsWith(rosterFirst) ||
    rosterFirst.startsWith(entryFirst)
  );
}

/**
 * Accept a name or jersey match, but on a bio id conflict require extra proof:
 * the same jersey number for an exact full-name match, or compatible first
 * names for a jersey-number + last-name match. The conflicting bio id becomes
 * an alias so later seasons that use the same old id still find the athlete;
 * the roster page's bio id stays the canonical value on the player.
 */
function acceptNameMatch(candidate, entry, bioId, index, proof) {
  const rosterBio = rosterField(candidate.rosterBioId);
  if (bioId && rosterBio && bioId !== rosterBio) {
    if (!proof()) return null;
    rememberBioId(index, bioId, candidate);
    return candidate;
  }
  if (bioId && !rosterBio) {
    candidate.rosterBioId = bioId;
    rememberBioId(index, bioId, candidate);
  }
  return candidate;
}

/**
 * Match one stats row to a roster athlete. Returns null when the row cannot be
 * tied to exactly one athlete; a full-name or jersey match is rejected when the
 * two rows carry different Sidearm bio ids.
 */
export function matchStatsEntry(entry, index) {
  if (!entry || !index) return null;
  const bioId = rosterField(entry.bioId);

  if (bioId) {
    const byBio = uniqueMatch(index.byBioId.get(bioId));
    if (byBio) return byBio;
    const anybodyWithBio = index.byBioId.get(bioId);
    if (anybodyWithBio && anybodyWithBio.length > 1) return null;
  }

  const nameKey = personKey(entry.name);
  let byName = uniqueMatch(index.byName.get(nameKey));
  if (!byName && nameKey) {
    const tokenKey = nameKey.split(" ").sort().join(" ");
    byName = uniqueMatch(index.byNameTokens?.get(tokenKey));
  }
  if (byName) {
    return acceptNameMatch(byName, entry, bioId, index, () => {
      const entryNumber = normalizeJerseyNumber(entry.number);
      const rosterNumber = normalizeJerseyNumber(byName.number);
      return Boolean(entryNumber && rosterNumber && entryNumber === rosterNumber);
    });
  }

  const lastName = nameKey.split(" ").pop();
  const number = normalizeJerseyNumber(entry.number);
  if (lastName && number) {
    const candidate = uniqueMatch(index.byNumberLastName.get(`${lastName}|${number}`));
    if (candidate) {
      return acceptNameMatch(candidate, entry, bioId, index, () =>
        firstNamesCompatible(entry.name, candidate.name),
      );
    }
  }
  return null;
}

/** True when a stats object has at least one finite number (zero counts). */
export function hasNumericStats(stats) {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return false;
  return Object.values(stats).some((value) => typeof value === "number" && Number.isFinite(value));
}

function numericStats(stats) {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return {};
  return Object.fromEntries(
    Object.entries(stats).filter(([, value]) => typeof value === "number" && Number.isFinite(value)),
  );
}

function seasonRank(label) {
  const match = String(label).match(/(\d{4})(?:\s*-\s*(\d{2,4}))?/);
  if (!match) return 0;
  const start = Number(match[1]);
  let end = start;
  if (match[2]) {
    end = Number(match[2]);
    if (match[2].length === 2) {
      end += Math.floor(start / 100) * 100 + (end < start % 100 ? 100 : 0);
    }
  }
  return start * 10000 + end;
}

/** Sort season labels newest first, keeping the current season at the top. */
export function sortSeasonLabels(labels, currentSeason) {
  return [...new Set(labels)].sort((a, b) => {
    if (a === currentSeason) return -1;
    if (b === currentSeason) return 1;
    return seasonRank(b) - seasonRank(a) || b.localeCompare(a);
  });
}

/**
 * Merge a generated player's current numbers and earlier-season history with
 * numbers already verified in the committed data.
 *
 * `history` is an object or Map of season label -> stats. New numbers win for
 * any season or key they contain; previously verified numbers fill every gap,
 * so a failed or partial page fetch cannot erase known statistics. A real zero
 * counts as a number, so it is kept too.
 */
export function preserveSeasonStats({ currentSeason, currentStats, history = {}, previousPlayer = null }) {
  const currentLine = { season: currentSeason, stats: numericStats(currentStats) };
  const lines = new Map();
  lines.set(currentSeason, currentLine);

  const entries = history instanceof Map ? [...history.entries()] : Object.entries(history || {});
  for (const [label, stats] of entries) {
    if (!label) continue;
    const clean = numericStats(stats);
    if (!hasNumericStats(clean)) continue;
    if (label === currentSeason) {
      currentLine.stats = { ...clean, ...currentLine.stats };
      continue;
    }
    const existing = lines.get(label);
    if (!existing) {
      lines.set(label, { season: label, stats: clean });
    } else {
      existing.stats = { ...clean, ...existing.stats };
    }
  }

  if (previousPlayer) {
    const previousLines = Array.isArray(previousPlayer.seasonStats) ? previousPlayer.seasonStats : [];
    for (const line of previousLines) {
      if (!line || typeof line.season !== "string") continue;
      const old = numericStats(line.stats);
      if (!hasNumericStats(old)) continue;
      if (line.season === currentSeason) {
        currentLine.stats = { ...old, ...currentLine.stats };
      } else {
        const existing = lines.get(line.season);
        if (!existing) {
          lines.set(line.season, { season: line.season, stats: old });
        } else {
          existing.stats = { ...old, ...existing.stats };
        }
      }
    }
  }

  const order = sortSeasonLabels([...lines.keys()], currentSeason);
  const seasonStats = order
    .map((label) => {
      const line = lines.get(label);
      if (!line) return null;
      if (label !== currentSeason && !hasNumericStats(line.stats)) return null;
      return { season: label, stats: line.stats };
    })
    .filter(Boolean);

  return {
    stats: currentLine.stats,
    seasonStats,
  };
}
