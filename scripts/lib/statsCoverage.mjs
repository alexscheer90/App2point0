/**
 * Individual statistics coverage report.
 *
 * Counts players with finite numbers, not players with a stats object: an
 * empty object means "statistics not reported", while a real 0 is a reported
 * number. The breakdown covers school, sport and season so a missing school or
 * season is visible, not hidden in one overall total.
 */

function numericEntries(stats) {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return [];
  return Object.entries(stats).filter(
    ([, value]) => typeof value === "number" && Number.isFinite(value),
  );
}

function keyOf(...parts) {
  return parts.join("\u0001");
}

function addTo(map, key, create) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key);
}

export function buildStatsCoverage(players, options = {}) {
  const list = Array.isArray(players) ? players : [];
  const bySchoolSport = new Map();
  const bySchool = new Map();
  const bySport = new Map();
  const bySeasonSport = new Map();
  const bySchoolSportSeason = new Map();

  let playersWithCurrentStats = 0;
  let playersWithAnyStats = 0;
  let seasonLines = 0;
  let seasonLinesWithStats = 0;
  let statValues = 0;
  let zeroValues = 0;

  const schoolSportEntry = (player) => {
    const key = keyOf(player.schoolId, player.sportId);
    return addTo(bySchoolSport, key, () => ({
      schoolId: player.schoolId,
      sportId: player.sportId,
      players: 0,
      currentWithStats: 0,
      anyWithStats: 0,
      seasonLinesWithStats: 0,
      seasons: new Set(),
    }));
  };

  for (const player of list) {
    if (!player || typeof player !== "object") continue;
    const schoolSport = schoolSportEntry(player);
    schoolSport.players += 1;

    const school = addTo(bySchool, player.schoolId, () => ({
      schoolId: player.schoolId,
      players: 0,
      currentWithStats: 0,
      anyWithStats: 0,
      seasonLinesWithStats: 0,
    }));
    school.players += 1;

    const sport = addTo(bySport, player.sportId, () => ({
      sportId: player.sportId,
      players: 0,
      currentWithStats: 0,
      anyWithStats: 0,
      seasonLinesWithStats: 0,
    }));
    sport.players += 1;

    const currentNumeric = numericEntries(player.stats);
    let hasAny = currentNumeric.length > 0;
    if (hasAny) {
      playersWithCurrentStats += 1;
      schoolSport.currentWithStats += 1;
      school.currentWithStats += 1;
      sport.currentWithStats += 1;
    }

    const lines = Array.isArray(player.seasonStats) ? player.seasonStats : [];
    const seenSeasons = new Set();
    for (const line of lines) {
      if (!line || typeof line !== "object") continue;
      seasonLines += 1;
      const entries = numericEntries(line.stats);
      if (entries.length === 0) continue;
      seasonLinesWithStats += 1;
      statValues += entries.length;
      zeroValues += entries.filter(([, value]) => value === 0).length;
      if (!hasAny) {
        hasAny = true;
      }
      schoolSport.seasonLinesWithStats += 1;
      school.seasonLinesWithStats += 1;
      sport.seasonLinesWithStats += 1;
      if (line.season) {
        schoolSport.seasons.add(line.season);
        if (!seenSeasons.has(line.season)) {
          seenSeasons.add(line.season);
          const seasonSport = addTo(bySeasonSport, keyOf(line.season, player.sportId), () => ({
            season: line.season,
            sportId: player.sportId,
            players: new Set(),
            statLines: 0,
            statValues: 0,
          }));
          seasonSport.players.add(player.id);
          seasonSport.statLines += 1;
          seasonSport.statValues += entries.length;

          const triple = addTo(
            bySchoolSportSeason,
            keyOf(player.schoolId, player.sportId, line.season),
            () => ({
              schoolId: player.schoolId,
              sportId: player.sportId,
              season: line.season,
              players: new Set(),
              statLines: 0,
              statValues: 0,
            }),
          );
          triple.players.add(player.id);
          triple.statLines += 1;
          triple.statValues += entries.length;
        }
      }
    }

    if (hasAny) {
      playersWithAnyStats += 1;
      schoolSport.anyWithStats += 1;
      school.anyWithStats += 1;
      sport.anyWithStats += 1;
    }
  }

  const sortText = (a, b) => String(a).localeCompare(String(b));
  const schoolSort = (a, b) => sortText(a.schoolId, b.schoolId) || sortText(a.sportId, b.sportId);
  const seasonSort = (a, b) => sortText(b.season, a.season) || sortText(a.sportId, b.sportId);

  return {
    generatedAt: new Date().toISOString(),
    updatedAt: options.updatedAt ?? null,
    totals: {
      players: list.length,
      playersWithCurrentStats,
      playersWithAnyStats,
      playersWithoutStats: list.length - playersWithAnyStats,
      seasonLines,
      seasonLinesWithStats,
      statValues,
      zeroValues,
    },
    bySchool: [...bySchool.values()].sort((a, b) => sortText(a.schoolId, b.schoolId)),
    bySport: [...bySport.values()].sort((a, b) => sortText(a.sportId, b.sportId)),
    bySchoolSport: [...bySchoolSport.values()]
      .map((entry) => ({ ...entry, seasons: [...entry.seasons].sort().reverse() }))
      .sort(schoolSort),
    bySeasonSport: [...bySeasonSport.values()]
      .map((entry) => ({ ...entry, players: entry.players.size }))
      .sort(seasonSort),
    bySchoolSportSeason: [...bySchoolSportSeason.values()]
      .map((entry) => ({ ...entry, players: entry.players.size }))
      .sort(
        (a, b) =>
          sortText(a.schoolId, b.schoolId) ||
          sortText(a.sportId, b.sportId) ||
          sortText(b.season, a.season),
      ),
  };
}

const SPORT_NAMES = {
  baseball: "Baseball",
  fhockey: "Field Hockey",
  football: "Football",
  gym: "Gymnastics",
  mbball: "Men's Basketball",
  mten: "Men's Tennis",
  softball: "Softball",
  wbball: "Women's Basketball",
  wlax: "Women's Lacrosse",
  wrestling: "Wrestling",
  wsoc: "Women's Soccer",
  wswim: "Women's Swimming & Diving",
  wten: "Women's Tennis",
  wvball: "Women's Volleyball",
  xc: "Cross Country",
  track: "Track & Field",
  mgolf: "Men's Golf",
  wgolf: "Women's Golf",
  rowing: "Women's Rowing",
};

const SCHOOL_NAMES = {
  akron: "Akron",
  ballstate: "Ball State",
  bowlinggreen: "Bowling Green",
  buffalo: "Buffalo",
  centralmichigan: "Central Michigan",
  easternmichigan: "Eastern Michigan",
  kentstate: "Kent State",
  massachusetts: "Massachusetts",
  miamioh: "Miami (OH)",
  ohio: "Ohio",
  sacramentostate: "Sacramento State",
  toledo: "Toledo",
  westernmichigan: "Western Michigan",
  appstate: "App State",
  bellarmine: "Bellarmine",
  bloomsburg: "Bloomsburg",
  clarion: "Clarion",
  delaware: "Delaware",
  detroitmercy: "Detroit Mercy",
  drake: "Drake",
  edinboro: "Edinboro",
  georgemason: "George Mason",
  highpoint: "High Point",
  jmu: "James Madison",
  lockhaven: "Lock Haven",
  longwood: "Longwood",
  omaha: "Omaha",
  rider: "Rider",
  robertmorris: "Robert Morris",
  siuedwardsville: "SIUE",
  temple: "Temple",
  uic: "UIC",
  youngstownstate: "Youngstown State",
};

function pct(part, total) {
  if (!total) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

function displayUpdatedAt(value) {
  if (!value) return "not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/** Readable Markdown report with school, sport and season breakdowns. */
export function formatStatsCoverageMarkdown(coverage) {
  const { totals } = coverage;
  const lines = [];
  lines.push("# Individual statistics coverage");
  lines.push("");
  lines.push(`Generated: ${coverage.generatedAt}`);
  lines.push(`Last successful statistical update: ${displayUpdatedAt(coverage.updatedAt)}`);
  lines.push("");
  lines.push("A missing stat means the school did not publish a number. A real 0 is a reported number.");
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Players | ${totals.players} |`);
  lines.push(
    `| Players with current-season stats | ${totals.playersWithCurrentStats} (${pct(totals.playersWithCurrentStats, totals.players)}) |`,
  );
  lines.push(
    `| Players with stats in any season | ${totals.playersWithAnyStats} (${pct(totals.playersWithAnyStats, totals.players)}) |`,
  );
  lines.push(`| Players with no reported stats | ${totals.playersWithoutStats} |`);
  lines.push(`| Player-season lines | ${totals.seasonLines} |`);
  lines.push(`| Player-season lines with stats | ${totals.seasonLinesWithStats} |`);
  lines.push(`| Reported stat values | ${totals.statValues} |`);
  lines.push(`| Reported zero values | ${totals.zeroValues} |`);
  lines.push("");
  lines.push("## Coverage by school and sport");
  lines.push("");
  lines.push("| School | Sport | Players | Current season | Any season | Seasons with stats |");
  lines.push("| --- | --- | ---: | ---: | ---: | --- |");
  for (const row of coverage.bySchoolSport) {
    lines.push(
      `| ${SCHOOL_NAMES[row.schoolId] || row.schoolId} | ${SPORT_NAMES[row.sportId] || row.sportId} | ${row.players} | ${row.currentWithStats} | ${row.anyWithStats} | ${row.seasons.join(", ") || "—"} |`,
    );
  }
  lines.push("");
  lines.push("## Coverage by season and sport");
  lines.push("");
  lines.push("| Season | Sport | Players with stats | Stat lines | Stat values |");
  lines.push("| --- | --- | ---: | ---: | ---: |");
  for (const row of coverage.bySeasonSport) {
    lines.push(
      `| ${row.season} | ${SPORT_NAMES[row.sportId] || row.sportId} | ${row.players} | ${row.statLines} | ${row.statValues} |`,
    );
  }
  lines.push("");
  lines.push("## Coverage by school, sport and season");
  lines.push("");
  lines.push("| School | Sport | Season | Players with stats | Stat lines | Stat values |");
  lines.push("| --- | --- | --- | ---: | ---: | ---: |");
  for (const row of coverage.bySchoolSportSeason) {
    lines.push(
      `| ${SCHOOL_NAMES[row.schoolId] || row.schoolId} | ${SPORT_NAMES[row.sportId] || row.sportId} | ${row.season} | ${row.players} | ${row.statLines} | ${row.statValues} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}
