/**
 * Sport season calendar for MAC sports.
 *
 * Replaces hardcoded season years in the importers. Every importer asks this
 * module for the current season label, previous seasons and refresh cadence
 * using a reference date. The reference date can be overridden with
 * SPORTS_REFERENCE_DATE (YYYY-MM-DD) or an explicit Date, which lets tests
 * simulate future athletic years (2027-28, 2028-29) without changing code.
 *
 * Season label families:
 *   - academic: split academic year such as "2026-27" (swimming, tennis, golf,
 *     rowing, wrestling, basketball). New season starts July 1.
 *   - start-year: calendar/fall sports labeled by the starting year ("2026"
 *     for football, field hockey, soccer, volleyball, cross country, fall).
 *     XC/football/fall sports roll over July 1.
 *   - ending-year: gymnastics season labeled by the ending calendar year
 *     ("2027" for the Jan-Apr 2027 season). New season starts July 1.
 *   - calendar: spring sports labeled by the calendar year ("2027" lacrosse,
 *     baseball, softball). New season starts January 1.
 *
 * The phase (active / approaching / out_of_season) drives the sport-specific
 * refresh schedule so active sports refresh more often than out-of-season
 * sports. Nothing here fetches or fabricates data.
 */

export const SPORT_SEASON_RULES = {
  football: { label: "start-year", rolloverMonth: 7, active: [8, 9, 10, 11, 12, 1], approaching: [6, 7] },
  mbball: { label: "academic", rolloverMonth: 7, active: [11, 12, 1, 2, 3], approaching: [9, 10] },
  wbball: { label: "academic", rolloverMonth: 7, active: [11, 12, 1, 2, 3], approaching: [9, 10] },
  wswim: { label: "academic", rolloverMonth: 7, active: [10, 11, 12, 1, 2, 3], approaching: [9] },
  gym: { label: "ending-year", rolloverMonth: 7, active: [1, 2, 3, 4], approaching: [11, 12] },
  wrestling: { label: "academic", rolloverMonth: 7, active: [11, 12, 1, 2, 3], approaching: [9, 10] },
  track: { label: "academic", rolloverMonth: 7, active: [12, 1, 2, 3, 4, 5, 6], approaching: [9, 10, 11] },
  xc: { label: "start-year", rolloverMonth: 7, active: [8, 9, 10, 11], approaching: [7] },
  fhockey: { label: "start-year", rolloverMonth: 7, active: [8, 9, 10, 11], approaching: [7] },
  wlax: { label: "calendar", rolloverMonth: 1, active: [2, 3, 4, 5], approaching: [12, 1] },
  wsoc: { label: "start-year", rolloverMonth: 7, active: [8, 9, 10, 11], approaching: [7] },
  wvball: { label: "start-year", rolloverMonth: 7, active: [8, 9, 10, 11], approaching: [7] },
  baseball: { label: "calendar", rolloverMonth: 1, active: [2, 3, 4, 5, 6], approaching: [12, 1] },
  softball: { label: "calendar", rolloverMonth: 1, active: [2, 3, 4, 5, 6], approaching: [12, 1] },
  mgolf: { label: "academic", rolloverMonth: 7, active: [9, 10, 11, 12, 1, 2, 3, 4, 5], approaching: [8] },
  wgolf: { label: "academic", rolloverMonth: 7, active: [9, 10, 11, 12, 1, 2, 3, 4, 5], approaching: [8] },
  mten: { label: "academic", rolloverMonth: 7, active: [9, 10, 11, 1, 2, 3, 4, 5], approaching: [8, 12] },
  wten: { label: "academic", rolloverMonth: 7, active: [9, 10, 11, 1, 2, 3, 4, 5], approaching: [8, 12] },
  rowing: { label: "academic", rolloverMonth: 7, active: [3, 4, 5, 9, 10, 11], approaching: [2] },
};

/** Default refresh cadence by phase. Active sports refresh every 12 hours. */
export const REFRESH_CADENCE_HOURS = {
  active: 12,
  approaching: 48,
  out_of_season: 168,
};

/** Providers used by each sport. Used by monitoring and refresh scheduling. */
export const SPORT_PROVIDERS = {
  football: ["ncaa", "sidearm", "mac"],
  mbball: ["ncaa", "sidearm", "mac"],
  wbball: ["ncaa", "sidearm", "mac"],
  baseball: ["ncaa", "sidearm", "mac"],
  softball: ["ncaa", "sidearm", "mac"],
  wsoc: ["ncaa", "sidearm", "mac"],
  wvball: ["ncaa", "sidearm", "mac"],
  fhockey: ["ncaa", "sidearm", "mac"],
  wlax: ["ncaa", "sidearm", "mac"],
  wswim: ["swimcloud", "sidearm"],
  gym: ["roadtonationals", "sidearm"],
  wrestling: ["sidearm", "flowrestling", "trackwrestling"],
  track: ["tfrrs", "sidearm"],
  xc: ["tfrrs", "sidearm"],
  mgolf: ["sidearm", "golfstat", "clippd"],
  wgolf: ["sidearm", "golfstat", "clippd"],
  mten: ["sidearm"],
  wten: ["sidearm"],
  rowing: ["sidearm"],
};

function pad2(value) {
  return String(value).padStart(2, "0");
}

function isoDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error("A valid reference Date is required");
  }
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** Parse an optional reference date from env or argument. */
export function resolveReferenceDate(input) {
  const raw = input ?? process.env.SPORTS_REFERENCE_DATE ?? null;
  if (raw === null || raw === "" || raw === undefined) return new Date();
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) throw new Error("Invalid reference date");
    return new Date(raw.getTime());
  }
  const text = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) {
    throw new Error(`Invalid reference date "${text}"; use YYYY-MM-DD`);
  }
  const parsed = new Date(`${text.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid reference date "${text}"`);
  return parsed;
}

/** The rollover year for a sport on a given UTC date. */
export function seasonStartYear(sportId, date = new Date()) {
  const rule = SPORT_SEASON_RULES[sportId];
  if (!rule) throw new Error(`Unknown sport for season calendar: ${sportId}`);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  if (rule.label === "calendar") return year;
  if (rule.label === "ending-year") return month >= rule.rolloverMonth ? year : year - 1;
  return month >= rule.rolloverMonth ? year : year - 1;
}

/** Build the season label from a season start year. */
export function seasonLabelFromStartYear(sportId, startYear) {
  const rule = SPORT_SEASON_RULES[sportId];
  if (!rule) throw new Error(`Unknown sport for season calendar: ${sportId}`);
  if (rule.label === "academic") {
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  }
  if (rule.label === "ending-year") return String(startYear + 1);
  return String(startYear);
}

/** Parse a season label into its start and end years. */
export function seasonYearRange(sportId, label) {
  const text = String(label ?? "").trim();
  const academic = text.match(/^(\d{4})-(\d{2})$/);
  if (academic) {
    const start = Number(academic[1]);
    const end = Math.floor(start / 100) * 100 + Number(academic[2]);
    return { startYear: start, endYear: end === start ? start + 1 : end };
  }
  const single = text.match(/^(\d{4})$/);
  if (single) {
    const year = Number(single[1]);
    const rule = SPORT_SEASON_RULES[sportId];
    if (rule?.label === "ending-year") return { startYear: year - 1, endYear: year };
    return { startYear: year, endYear: year };
  }
  return null;
}

function phaseFor(rule, month) {
  if (rule.active.includes(month)) return "active";
  if (rule.approaching.includes(month)) return "approaching";
  return "out_of_season";
}

/**
 * Current season for one sport.
 *
 * @returns {{
 *   sportId: string, label: string, startYear: number, endYear: number,
 *   phase: "active"|"approaching"|"out_of_season", cadenceHours: number,
 *   referenceDate: string
 * }}
 */
export function getSportSeason(sportId, date = new Date()) {
  const rule = SPORT_SEASON_RULES[sportId];
  if (!rule) throw new Error(`Unknown sport for season calendar: ${sportId}`);
  const startYear = seasonStartYear(sportId, date);
  const label = seasonLabelFromStartYear(sportId, startYear);
  const month = date.getUTCMonth() + 1;
  const phase = phaseFor(rule, month);
  return {
    sportId,
    label,
    startYear,
    endYear: rule.label === "ending-year" || rule.label === "academic" ? startYear + 1 : startYear,
    phase,
    cadenceHours: REFRESH_CADENCE_HOURS[phase],
    referenceDate: isoDate(date),
  };
}

/** Current season label for one sport. */
export function currentSeasonLabel(sportId, date = new Date()) {
  return getSportSeason(sportId, date).label;
}

/** Current season labels for every known sport. */
export function currentSeasonLabels(date = new Date()) {
  const result = {};
  for (const sportId of Object.keys(SPORT_SEASON_RULES)) {
    result[sportId] = currentSeasonLabel(sportId, date);
  }
  return result;
}

/** Previous season label immediately before the current one. */
export function previousSeasonLabel(sportId, date = new Date()) {
  const current = getSportSeason(sportId, date);
  return seasonLabelFromStartYear(sportId, current.startYear - 1);
}

/**
 * Ordered season labels: current first, then older seasons newest-first.
 * `count` is the total number of labels returned including the current one.
 */
export function recentSeasonLabels(sportId, date = new Date(), count = 3) {
  const limit = Math.max(1, Number(count) || 1);
  const current = getSportSeason(sportId, date);
  const labels = [];
  for (let offset = 0; offset < limit; offset += 1) {
    const label = seasonLabelFromStartYear(sportId, current.startYear - offset);
    if (!labels.includes(label)) labels.push(label);
  }
  return labels;
}

/**
 * Sports whose refresh is due on the reference date given the last successful
 * refresh timestamp per sport. Force ignores cadence but still returns sports.
 */
export function getDueSports(date = new Date(), state = {}, { force = false } = {}) {
  const now = date.getTime();
  const due = [];
  for (const sportId of Object.keys(SPORT_SEASON_RULES)) {
    const season = getSportSeason(sportId, date);
    const last = state?.sports?.[sportId]?.lastSuccessAt ?? null;
    const lastMs = last ? Date.parse(last) : NaN;
    const elapsedHours = Number.isFinite(lastMs) ? (now - lastMs) / 3600000 : Infinity;
    const isDue = force || !Number.isFinite(lastMs) || elapsedHours >= season.cadenceHours;
    due.push({
      sportId,
      season: season.label,
      phase: season.phase,
      cadenceHours: season.cadenceHours,
      lastSuccessAt: last,
      due: isDue,
      reason: force
        ? "forced"
        : !Number.isFinite(lastMs)
          ? "never refreshed"
          : isDue
            ? `cadence ${season.cadenceHours}h elapsed`
            : `next refresh in ${Math.max(0, Math.ceil(season.cadenceHours - elapsedHours))}h`,
    });
  }
  return due;
}

/** ISO date string for tests and monitoring. */
export function referenceIsoDate(date = new Date()) {
  return isoDate(date);
}

/** Sports sponsored by the app that have season rules. */
export const CALENDAR_SPORT_IDS = Object.keys(SPORT_SEASON_RULES);

/**
 * Build a sport/provider refresh plan for the reference date. The plan is pure
 * and testable: it does not fetch anything.
 */
export function buildRefreshPlan(date = new Date(), state = {}, { force = false } = {}) {
  const sports = getDueSports(date, state, { force });
  const due = sports.filter((entry) => entry.due);
  return {
    referenceDate: isoDate(date),
    generatedAt: new Date().toISOString(),
    dueSports: due.map((entry) => entry.sportId),
    // FloWrestling and Trackwrestling have no authorized access in this
    // project; official school Sidearm sources are the wrestling fallback.
    providers: [
      ...new Set(
        due
          .flatMap((entry) => SPORT_PROVIDERS[entry.sportId] || [])
          .filter((provider) => !["flowrestling", "trackwrestling"].includes(provider)),
      ),
    ].sort(),
    sports,
    skipped: sports.filter((entry) => !entry.due).map((entry) => ({ sportId: entry.sportId, reason: entry.reason })),
  };
}
