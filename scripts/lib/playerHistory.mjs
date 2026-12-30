/**
 * Carry verified historical player rows forward across roster changes.
 *
 * A school roster page is the source for the current team. Athletes who leave
 * the roster (transfer, graduation, or a roster page that drops them) must not
 * take their verified statistics with them. A successful roster read keeps
 * every previously stored athlete who has recorded statistics in any season,
 * even when the current roster no longer lists that athlete. Roster-only rows
 * with no statistics are not carried: they are not statistics, and the current
 * roster is the source of truth for who is on the team now.
 *
 * A roster group that could not be read is handled separately by the fetch
 * script, which keeps every previous row for that group.
 */

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasFiniteNumbers(stats) {
  if (!isPlainObject(stats)) return false;
  return Object.values(stats).some(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
}

/** True when a stored player has at least one recorded number in any season. */
export function hasRecordedPlayerStats(player) {
  if (!isPlainObject(player)) return false;
  if (hasFiniteNumbers(player.stats)) return true;
  const lines = Array.isArray(player.seasonStats) ? player.seasonStats : [];
  return lines.some((line) => hasFiniteNumbers(line?.stats));
}

/** Copy a stored player row so the new generation cannot mutate the previous one. */
export function cloneVerifiedPlayer(player, fallbackSeason) {
  return {
    ...player,
    stats: { ...(player.stats || {}) },
    seasonStats: Array.isArray(player.seasonStats)
      ? player.seasonStats.map((line) => ({
          season: line.season,
          stats: { ...(line.stats || {}) },
          ...(line.updatedAt ? { updatedAt: line.updatedAt } : {}),
        }))
      : [{ season: fallbackSeason, stats: {} }],
  };
}

function identityName(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Add previously stored players with recorded statistics to a current roster
 * map when they are missing from it. Current rows win: a previous row with the
 * same id, name or Sidearm bio id inside the same school and sport is skipped,
 * so the caller's preserve step can merge its verified numbers.
 *
 * Returns the rows that were carried forward.
 */
export function carryForwardVerifiedPlayers(
  playerMap,
  previousRows,
  { schoolId, sportId, fallbackSeason, keyFor = (player) => player.id },
) {
  const current = [...playerMap.values()].filter(
    (player) => player?.schoolId === schoolId && player?.sportId === sportId,
  );
  const ids = new Set(current.map((player) => player.id).filter(Boolean));
  const names = new Set(
    current.map((player) => identityName(player.name)).filter(Boolean),
  );
  const bioIds = new Set(
    current
      .map((player) => (player.rosterBioId ? String(player.rosterBioId) : ""))
      .filter(Boolean),
  );

  const carried = [];
  for (const previous of previousRows || []) {
    if (!previous || previous.schoolId !== schoolId || previous.sportId !== sportId) continue;
    if (!hasRecordedPlayerStats(previous)) continue;
    const name = identityName(previous.name);
    const bioId = previous.rosterBioId ? String(previous.rosterBioId) : "";
    if (
      (previous.id && ids.has(previous.id)) ||
      (name && names.has(name)) ||
      (bioId && bioIds.has(bioId))
    ) {
      continue;
    }
    const row = cloneVerifiedPlayer(previous, fallbackSeason);
    playerMap.set(keyFor(row), row);
    if (row.id) ids.add(row.id);
    if (name) names.add(name);
    if (bioId) bioIds.add(bioId);
    carried.push(row);
  }
  return carried;
}
