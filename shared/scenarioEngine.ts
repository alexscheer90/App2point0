import type { ScenarioRules } from "./scenarioRules";

export type ScenarioGameStatus = "final" | "scheduled";

export type ScenarioGame = {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  status: ScenarioGameStatus;
  homeScore?: number;
  awayScore?: number;
  winnerId?: string;
  venue?: string;
};

export type ScenarioStanding = {
  schoolId: string;
  name?: string;
  conference: {
    wins: number;
    losses: number;
    ties?: number;
  };
};

export type ScenarioPickMap = Record<string, string>;

/** Turn a shared "gameId:winnerId,..." value into a pick map. */
export function parseScenarioPicks(raw: string): ScenarioPickMap {
  const picks: ScenarioPickMap = {};
  for (const part of raw.split(",")) {
    const separator = part.indexOf(":");
    if (separator <= 0) continue;
    const gameId = part.slice(0, separator);
    const winnerId = part.slice(separator + 1);
    if (gameId && winnerId) picks[gameId] = winnerId;
  }
  return picks;
}

/** Serialize valid picks for the given games into a share-link value. */
export function serializeScenarioPicks(
  picks: ScenarioPickMap,
  games: Array<{ id: string; homeTeamId: string; awayTeamId: string }>,
): string {
  const parts: string[] = [];
  for (const game of games) {
    const winner = picks[game.id];
    if (winner === game.homeTeamId || winner === game.awayTeamId) {
      parts.push(`${game.id}:${winner}`);
    }
  }
  return parts.join(",");
}

export type ScenarioQualification =
  | "semifinal-bye"
  | "quarterfinal-bye"
  | "first-round"
  | "championship"
  | "out"
  | "unresolved"
  | "none";

export type ScenarioRow = {
  schoolId: string;
  name: string;
  wins: number;
  losses: number;
  ties: number;
  pctLabel: string;
  seedStart: number;
  seedEnd: number;
  seedLabel: string;
  tieGroupIndex?: number;
  tieNote?: string;
  unresolvedTie: boolean;
  qualifies: boolean | null;
  qualificationLabel: string;
};

export type ScenarioTieGroup = {
  teamIds: string[];
  seedStart: number;
  seedEnd: number;
  resolved: boolean;
  step: string;
  explanation: string;
  sourceUrl: string;
};

export type ScenarioBracketSide = {
  seed?: number;
  label: string;
  teamId?: string;
  teamIds?: string[];
  tbd: boolean;
  unresolvedSeed?: boolean;
  winnerOf?: string;
};

export type ScenarioBracketGame = {
  label: string;
  high: ScenarioBracketSide;
  low: ScenarioBracketSide;
};

export type ScenarioBracket = {
  kind: "basketball-8";
  firstRound: ScenarioBracketGame[];
  quarterfinals: ScenarioBracketGame[];
  semifinals: ScenarioBracketGame[];
  championship: { label: string };
};

export type ScenarioChampionship = {
  label: string;
  high: ScenarioBracketSide;
  low: ScenarioBracketSide;
};

export type ScenarioEvaluation = {
  rows: ScenarioRow[];
  tieGroups: ScenarioTieGroup[];
  bracket?: ScenarioBracket;
  championship?: ScenarioChampionship;
  remainingGames: number;
  pickedGames: number;
  unpickedGames: number;
  dataIssues: string[];
  noConferenceGames: boolean;
};

type TeamRecord = { wins: number; losses: number; ties: number };
type Frac = { num: number; den: number };

type WorkGame = {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  winnerId: string;
};

type Context = {
  rules: ScenarioRules;
  allGames: ScenarioGame[];
  resolvedGames: WorkGame[];
  scheduledGames: ScenarioGame[];
  pickedIds: Set<string>;
  records: Map<string, TeamRecord>;
  names: Map<string, string>;
  pctGroups: PctGroup[];
};

type PctGroup = { teamIds: string[]; frac: Frac };

type RawSlot = {
  teamIds: string[];
  resolved: boolean;
  step: string;
  explanation: string;
};

type GroupInput = { teamIds: string[]; frac: Frac };

const gcd = (a: number, b: number): number => {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
};

function fractionFromRecord(record: TeamRecord | undefined): Frac {
  const wins = Math.max(0, record?.wins ?? 0);
  const losses = Math.max(0, record?.losses ?? 0);
  const ties = Math.max(0, record?.ties ?? 0);
  const games = wins + losses + ties;
  if (games === 0) return { num: 0, den: 1 };
  const num = 2 * wins + ties;
  const den = 2 * games;
  const divisor = gcd(num, den);
  return { num: num / divisor, den: den / divisor };
}

function compareFrac(a: Frac, b: Frac): number {
  return a.num * b.den - b.num * a.den;
}

function pctLabel(frac: Frac): string {
  if (frac.den === 0) return ".000";
  return (frac.num / frac.den).toFixed(3).replace(/^0/, "");
}

function recordLabel(record: TeamRecord): string {
  return record.ties > 0
    ? `${record.wins}–${record.losses}–${record.ties}`
    : `${record.wins}–${record.losses}`;
}

function groupByFraction(items: GroupInput[]): PctGroup[] {
  const buckets = new Map<string, PctGroup>();
  for (const item of items) {
    const key = `${item.frac.num}/${item.frac.den}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.teamIds.push(item.teamIds[0] ?? "");
    else buckets.set(key, { teamIds: [item.teamIds[0] ?? ""], frac: item.frac });
  }
  return Array.from(buckets.values())
    .map((bucket) => ({
      ...bucket,
      teamIds: bucket.teamIds.filter(Boolean).sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => compareFrac(b.frac, a.frac) || a.teamIds[0].localeCompare(b.teamIds[0]));
}

function uniqueSentences(texts: string[]): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const text of texts) {
    for (const piece of text.split(". ")) {
      const sentence = piece.trim();
      if (!sentence) continue;
      const normalized = sentence.endsWith(".") ? sentence : `${sentence}.`;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result.join(" ");
}

function buildPctGroups(records: Map<string, TeamRecord>, teamIds: string[]): PctGroup[] {
  return groupByFraction(
    teamIds.map((teamId) => ({
      teamIds: [teamId],
      frac: fractionFromRecord(records.get(teamId)),
    })),
  );
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const isPairGame = (game: { homeTeamId: string; awayTeamId: string }, a: string, b: string) =>
  pairKey(game.homeTeamId, game.awayTeamId) === pairKey(a, b);

function hasGameBetween(a: string, b: string, games: WorkGame[]): boolean {
  return games.some((game) => isPairGame(game, a, b));
}

function pendingGamesAmong(teamIds: string[], ctx: Context): number {
  const set = new Set(teamIds);
  return ctx.scheduledGames.filter(
    (game) =>
      !ctx.pickedIds.has(game.id) &&
      set.has(game.homeTeamId) &&
      set.has(game.awayTeamId) &&
      game.homeTeamId !== game.awayTeamId,
  ).length;
}

function teamBeat(winnerId: string, loserId: string, games: WorkGame[]): boolean {
  return games.some(
    (game) =>
      isPairGame(game, winnerId, loserId) &&
      game.winnerId === winnerId,
  );
}

function getRecordAgainst(teamId: string, opponents: Set<string>, games: WorkGame[]): TeamRecord {
  const record: TeamRecord = { wins: 0, losses: 0, ties: 0 };
  for (const game of games) {
    let other: string | null = null;
    if (game.homeTeamId === teamId && opponents.has(game.awayTeamId)) other = game.awayTeamId;
    else if (game.awayTeamId === teamId && opponents.has(game.homeTeamId)) other = game.homeTeamId;
    if (!other) continue;
    if (game.winnerId === teamId) record.wins += 1;
    else record.losses += 1;
  }
  return record;
}

function hasPlayedOpponent(teamId: string, opponentId: string, games: WorkGame[]): boolean {
  return games.some((game) => isPairGame(game, teamId, opponentId));
}

function label(ctx: Context, teamId: string): string {
  return ctx.names.get(teamId) ?? teamId;
}

/**
 * Step IV for football: combined conference win percentage of a team's
 * conference opponents. Opponents come from every scheduled conference game
 * (final or remaining); their records are the current projected records.
 */
function opponentsWinPct(teamId: string, ctx: Context): Frac {
  const opponents = new Set<string>();
  for (const game of ctx.allGames) {
    if (game.homeTeamId === teamId && game.awayTeamId !== teamId) {
      opponents.add(game.awayTeamId);
    } else if (game.awayTeamId === teamId && game.homeTeamId !== teamId) {
      opponents.add(game.homeTeamId);
    }
  }
  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const opponentId of Array.from(opponents)) {
    const record = ctx.records.get(opponentId);
    if (!record) continue;
    wins += record.wins;
    losses += record.losses;
    ties += record.ties;
  }
  const games = wins + losses + ties;
  if (games === 0) return { num: 0, den: 1 };
  const num = 2 * wins + ties;
  const den = 2 * games;
  const divisor = gcd(num, den);
  return { num: num / divisor, den: den / divisor };
}

function pairSlots(
  winner: string,
  loser: string,
  step: string,
  explanation: string,
): RawSlot[] {
  return [
    { teamIds: [winner], resolved: true, step, explanation },
    { teamIds: [loser], resolved: true, step, explanation },
  ];
}

/**
 * Official MAC basketball two-team tiebreaker:
 * A. Head-to-head competition.
 * B. Winning percentage vs ranked conference teams, top to bottom, against
 *    common opponents regardless of the number of times played.
 * C. Coin flip.
 */
function resolveBasketballPair(
  a: string,
  b: string,
  ctx: Context,
  originalGroup: Set<string>,
  trail: string,
): RawSlot[] {
  const notes: string[] = trail ? [trail] : [];
  const h2h = ctx.resolvedGames.filter((game) => isPairGame(game, a, b));
  const pendingH2H = ctx.scheduledGames.filter(
    (game) => isPairGame(game, a, b) && !ctx.pickedIds.has(game.id),
  );
  const recA = getRecordAgainst(a, new Set([b]), ctx.resolvedGames);
  const recB = getRecordAgainst(b, new Set([a]), ctx.resolvedGames);
  const pendingH2HText =
    pendingH2H.length > 0
      ? ` ${pendingH2H.length} unpicked meeting${pendingH2H.length === 1 ? "" : "s"} between them remain.`
      : "";

  if (h2h.length === 0) {
    notes.push(
      pendingH2H.length > 0
        ? `Step A — Head-to-head: no meeting decided yet.${pendingH2HText}`
        : "Step A — Head-to-head: the teams did not meet.",
    );
  } else {
    notes.push(
      `Step A — Head-to-head: ${label(ctx, a)} ${recordLabel(recA)}, ${label(ctx, b)} ${recordLabel(recB)}.${pendingH2HText}`,
    );
  }

  const h2hFracA = fractionFromRecord(recA);
  const h2hFracB = fractionFromRecord(recB);
  if (pendingH2H.length === 0 && h2h.length > 0 && compareFrac(h2hFracA, h2hFracB) !== 0) {
    const winner = compareFrac(h2hFracA, h2hFracB) > 0 ? a : b;
    const loser = winner === a ? b : a;
    return pairSlots(
      winner,
      loser,
      "Step A — Head-to-head",
      notes.join(" "),
    );
  }

  // Step B. Compare against common opponents in ranked order, top to bottom.
  // Teams that are part of the original tied group are skipped because their
  // head-to-head record was already used in Step E or Step A.
  const checked: string[] = [];
  let stepBWinner: string | null = null;
  let stepBText = "";

  for (const group of ctx.pctGroups) {
    const candidates = group.teamIds.filter((id) => !originalGroup.has(id));
    if (candidates.length === 0) continue;
    const common = candidates.filter(
      (id) =>
        hasPlayedOpponent(a, id, ctx.resolvedGames) &&
        hasPlayedOpponent(b, id, ctx.resolvedGames),
    );
    if (common.length === 0) continue;
    const opponentSet = new Set(common);
    const ra = getRecordAgainst(a, opponentSet, ctx.resolvedGames);
    const rb = getRecordAgainst(b, opponentSet, ctx.resolvedGames);
    const fa = fractionFromRecord(ra);
    const fb = fractionFromRecord(rb);
    const opponentName = common.map((id) => label(ctx, id)).join(" / ");
    if (compareFrac(fa, fb) !== 0) {
      stepBWinner = compareFrac(fa, fb) > 0 ? a : b;
      stepBText = `Step B — vs ${opponentName}: ${label(ctx, a)} ${pctLabel(fa)} (${recordLabel(ra)}) vs ${label(ctx, b)} ${pctLabel(fb)} (${recordLabel(rb)}).`;
      break;
    }
    checked.push(
      `vs ${opponentName}: ${label(ctx, a)} ${pctLabel(fa)} (${recordLabel(ra)}), ${label(ctx, b)} ${pctLabel(fb)} (${recordLabel(rb)}) — equal`,
    );
  }

  if (stepBWinner) {
    notes.push(stepBText);
    const loser = stepBWinner === a ? b : a;
    return pairSlots(
      stepBWinner,
      loser,
      "Step B — Ranked common opponents",
      notes.join(" "),
    );
  }

  notes.push(
    checked.length > 0
      ? `Step B — Ranked common opponents: ${checked.join("; ")}.`
      : "Step B — No common ranked conference opponent separated the teams.",
  );
  notes.push(
    "Step C — Coin flip by the conference. This projection cannot predict the coin flip; the tie is flagged unresolved.",
  );

  return [
    {
      teamIds: [a, b].sort((x, y) => x.localeCompare(y)),
      resolved: false,
      step: "Coin flip",
      explanation: notes.join(" "),
    },
  ];
}

/**
 * Official MAC basketball multiple-team tiebreaker:
 * E. Total won-lost record (winning percentage) of games played among the
 *    tied teams.
 * F. Two-team tiebreaker once the tie is reduced to two teams.
 *
 * If Step E still leaves three or more teams level, the published procedure
 * does not define a further team comparison. That case is flagged unresolved
 * instead of inventing a rule.
 */
function resolveBasketballGroup(ids: string[], ctx: Context): RawSlot[] {
  const sorted = ids.slice().sort((a, b) => a.localeCompare(b));
  const groupSet = new Set(sorted);
  const pending = pendingGamesAmong(sorted, ctx);
  const pendingText =
    pending > 0 ? ` ${pending} unpicked game${pending === 1 ? "" : "s"} among tied teams are not counted yet.` : "";
  const records = new Map(
    sorted.map((id) => {
      const opponents = new Set(sorted.filter((other) => other !== id));
      return [id, getRecordAgainst(id, opponents, ctx.resolvedGames)] as const;
    }),
  );
  const stepEText = `Step E — Record among tied teams: ${sorted
    .map((id) => `${label(ctx, id)} ${recordLabel(records.get(id)!)}`)
    .join(", ")}.${pendingText}`;
  const buckets = groupByFraction(
    sorted.map((id) => ({
      teamIds: [id],
      frac: fractionFromRecord(records.get(id)),
    })),
  );

  if (buckets.length === 1 && sorted.length >= 3) {
    return [
      {
        teamIds: sorted,
        resolved: false,
        step: "Coin flip",
        explanation: `${stepEText} Step E did not separate the tie. The published procedure applies the two-team tiebreaker only after the tie is reduced to two teams; with ${sorted.length} teams still tied, the conference coin flip decides. Flagged unresolved.`,
      },
    ];
  }

  const slots: RawSlot[] = [];
  for (const bucket of buckets) {
    if (bucket.teamIds.length === 1) {
      slots.push({
        teamIds: bucket.teamIds,
        resolved: true,
        step: "Step E — Record among tied teams",
        explanation: stepEText,
      });
    } else if (bucket.teamIds.length === 2) {
      slots.push(
        ...resolveBasketballPair(
          bucket.teamIds[0],
          bucket.teamIds[1],
          ctx,
          groupSet,
          stepEText,
        ),
      );
    } else {
      slots.push({
        teamIds: bucket.teamIds,
        resolved: false,
        step: "Coin flip",
        explanation: `${stepEText} Step E did not separate this group. With ${bucket.teamIds.length} teams still tied, the conference coin flip decides. Flagged unresolved.`,
      });
    }
  }
  return slots;
}

/**
 * Official MAC football championship tiebreaker (two or more teams):
 * I. Head-to-head result among tied teams (when every tied team played every
 *    other tied team).
 * II. If not all common opponents, whoever defeated all other tied teams.
 * III. If not applicable, eliminate any team that lost to all other tied teams.
 * IV. Combined win percentage of conference opponents.
 * V. SportSource Analytics Team Rating Score.
 * VI. Commissioner draw / coin toss.
 *
 * Berths are awarded one at a time. The MAC clarification says that after a
 * team earns a Championship Game berth, it is removed and the process restarts
 * at Step I for every remaining eligible team. Only the top two places are
 * berths. A team removed at Step III is eliminated from the tie and finishes
 * below every team still in it. A tie that needs Step V or VI is flagged
 * unresolved instead of picking a winner.
 */

type FootballTopResult = {
  /** The team, or tied group, that takes the next place. */
  block: RawSlot;
  /** The trail of step text used to reach this block. */
  trail: string[];
};

type FootballElimination = {
  id: string;
  explanation: string;
};

/**
 * Find the team, or the tied group that cannot be separated, for the next
 * place in a football tie. Teams left in lower buckets stay eligible for the
 * next place; only the block returned here is placed now.
 */
function describeFootballTop(
  ids: string[],
  ctx: Context,
  trail: string[],
  eliminated: FootballElimination[],
): FootballTopResult {
  const sorted = ids.slice().sort((a, b) => a.localeCompare(b));
  const pending = pendingGamesAmong(sorted, ctx);
  const pendingText =
    pending > 0 ? ` ${pending} unpicked game${pending === 1 ? "" : "s"} among tied teams are not counted yet.` : "";

  const allPairsPlayed = sorted.every((a, index) =>
    sorted.slice(index + 1).every((b) => hasGameBetween(a, b, ctx.resolvedGames)),
  );

  if (allPairsPlayed) {
    const records = new Map(
      sorted.map((id) => {
        const opponents = new Set(sorted.filter((other) => other !== id));
        return [id, getRecordAgainst(id, opponents, ctx.resolvedGames)] as const;
      }),
    );
    const stepIText = `Step I — Head-to-head among tied teams: ${sorted
      .map((id) => `${label(ctx, id)} ${recordLabel(records.get(id)!)}`)
      .join(", ")}.${pendingText}`;
    const nextTrail = [...trail, stepIText];
    const buckets = groupByFraction(
      sorted.map((id) => ({ teamIds: [id], frac: fractionFromRecord(records.get(id)) })),
    );
    const top = buckets[0];
    if (buckets.length > 1) {
      if (top.teamIds.length === 1) {
        return {
          block: {
            teamIds: top.teamIds,
            resolved: true,
            step: "Step I — Head-to-head",
            explanation: nextTrail.join(" "),
          },
          trail: nextTrail,
        };
      }
      // Teams level at the top stay in the tie for this place. Every other
      // team goes back to the pool for later places and restarts at Step I.
      return describeFootballTop(top.teamIds, ctx, nextTrail, eliminated);
    }
    // Every team is level at Step I. Steps II and III need a team that did not
    // play every other tied team, so this group goes on to Step IV.
    trail = nextTrail;
  } else {
    // Step II: a team that defeated every other tied team takes this place.
    const sweepers = sorted.filter((id) =>
      sorted.every(
        (other) =>
          other === id ||
          (hasGameBetween(id, other, ctx.resolvedGames) &&
            teamBeat(id, other, ctx.resolvedGames)),
      ),
    );
    if (sweepers.length === 1) {
      const winner = sweepers[0];
      const nextTrail = [
        ...trail,
        `Step II — ${label(ctx, winner)} defeated all other tied teams.${pendingText}`,
      ];
      return {
        block: {
          teamIds: [winner],
          resolved: true,
          step: "Step II — Defeated all other tied teams",
          explanation: nextTrail.join(" "),
        },
        trail: nextTrail,
      };
    }

    // Step III: a team that lost to every other tied team is eliminated from
    // the tie. The remaining teams start again at Step I.
    const eliminatedTeams = sorted.filter((id) =>
      sorted.every(
        (other) =>
          other === id ||
          (hasGameBetween(id, other, ctx.resolvedGames) &&
            teamBeat(other, id, ctx.resolvedGames)),
      ),
    );
    if (eliminatedTeams.length === 1) {
      const loser = eliminatedTeams[0];
      const nextTrail = [
        ...trail,
        `Step III — ${label(ctx, loser)} lost to all other tied teams and is eliminated from the tie.${pendingText}`,
      ];
      eliminated.push({ id: loser, explanation: nextTrail.join(" ") });
      return describeFootballTop(
        sorted.filter((id) => id !== loser),
        ctx,
        nextTrail,
        eliminated,
      );
    }
  }

  // Step IV: combined conference win percentage of opponents.
  const values = sorted.map((id) => ({ id, frac: opponentsWinPct(id, ctx) }));
  const stepIVText = `Step IV — Combined conference win percentage of opponents: ${values
    .map((item) => `${label(ctx, item.id)} ${pctLabel(item.frac)}`)
    .join(", ")}.${pendingText}`;
  const nextTrail = [...trail, stepIVText];
  const buckets = groupByFraction(
    values.map((item) => ({ teamIds: [item.id], frac: item.frac })),
  );
  const top = buckets[0];
  if (buckets.length > 1) {
    if (top.teamIds.length === 1) {
      return {
        block: {
          teamIds: top.teamIds,
          resolved: true,
          step: "Step IV — Opponents' conference win percentage",
          explanation: nextTrail.join(" "),
        },
        trail: nextTrail,
      };
    }
    // Teams level at the top of Step IV stay in the tie for this place.
    return describeFootballTop(top.teamIds, ctx, nextTrail, eliminated);
  }

  // Step V and Step VI need data the public feeds do not carry. Flag the
  // remaining teams as unresolved; never pick an arbitrary winner.
  const explanation = [
    ...nextTrail,
    "Step V — SportSource Analytics Team Rating Score (not available in public feeds). Step VI — Commissioner draw / coin toss. The tie is flagged unresolved.",
  ].join(" ");
  return {
    block: {
      teamIds: sorted,
      resolved: false,
      step: "SportSource Analytics Team Rating Score / Commissioner draw",
      explanation,
    },
    trail: nextTrail,
  };
}

/**
 * Place a football tie group one place at a time. After each berth is awarded,
 * the process restarts at Step I for every remaining eligible team instead of
 * keeping the old bucket order. firstSeed is the seed of the first place in
 * this group, so the explanation can name places 1 and 2 as berths.
 */
function resolveFootballGroup(ids: string[], ctx: Context, firstSeed: number): RawSlot[] {
  let remaining = ids.slice().sort((a, b) => a.localeCompare(b));
  const eliminated: FootballElimination[] = [];
  const slots: RawSlot[] = [];
  let trail: string[] = [];
  let nextSeed = firstSeed;

  while (remaining.length > 0) {
    if (remaining.length === 1) {
      const id = remaining[0];
      const explanation =
        trail.length > 0
          ? [...trail, `${label(ctx, id)} is the only team left for the next place.`].join(" ")
          : "";
      slots.push({
        teamIds: [id],
        resolved: true,
        step: trail.length > 0 ? "Remaining eligible team" : "Conference win percentage",
        explanation,
      });
      break;
    }

    const result = describeFootballTop(remaining, ctx, trail, eliminated);
    const block = result.block;
    slots.push(block);
    nextSeed += block.teamIds.length;
    const covered = new Set(block.teamIds);
    const eliminatedIds = new Set(eliminated.map((item) => item.id));
    remaining = remaining.filter((id) => !covered.has(id) && !eliminatedIds.has(id));

    if (remaining.length > 0) {
      const names = remaining.map((id) => label(ctx, id)).join(", ");
      const single = block.resolved && block.teamIds.length === 1;
      const filledSeed = nextSeed - 1;
      if (single) {
        const note =
          filledSeed <= 2
            ? `${label(ctx, block.teamIds[0])} earned a MAC Championship berth. The process restarts at Step I for every remaining eligible team: ${names}.`
            : `${label(ctx, block.teamIds[0])} took the next place. The process restarts at Step I for every remaining eligible team: ${names}.`;
        trail = [...result.trail, note];
      } else {
        trail = [
          ...result.trail,
          `The next places stay tied. The process restarts at Step I for every remaining eligible team: ${names}.`,
        ];
      }
    }
  }

  // Teams eliminated at Step III finish below every team still in the tie.
  // The most recently eliminated team ranks highest of the eliminated teams.
  for (let index = eliminated.length - 1; index >= 0; index -= 1) {
    const item = eliminated[index];
    slots.push({
      teamIds: [item.id],
      resolved: true,
      step: "Step III — Eliminated (lost to all tied teams)",
      explanation: item.explanation,
    });
  }

  return slots;
}

function qualificationFor(
  rules: ScenarioRules,
  seedStart: number,
  seedEnd: number,
  resolved: boolean,
): { qualifies: boolean | null; qualificationLabel: string } {
  if (rules.format === "football-championship") {
    if (seedStart > 2) return { qualifies: false, qualificationLabel: "Outside top 2" };
    if (seedEnd <= 2) {
      return {
        qualifies: true,
        qualificationLabel: resolved
          ? `MAC Championship Game (No. ${seedStart})`
          : "MAC Championship Game (seed unresolved)",
      };
    }
    return { qualifies: null, qualificationLabel: "Tie for No. 2 — unresolved" };
  }

  // Basketball: top eight qualify.
  if (seedStart > 8) return { qualifies: false, qualificationLabel: "Outside top 8" };
  if (seedEnd > 8) {
    return { qualifies: null, qualificationLabel: "Tie for No. 8 — unresolved" };
  }
  if (resolved) {
    if (seedStart <= 2) return { qualifies: true, qualificationLabel: "Top 8 · Semifinal bye" };
    if (seedStart <= 4) return { qualifies: true, qualificationLabel: "Top 8 · Quarterfinal bye" };
    return { qualifies: true, qualificationLabel: "Top 8 · First round" };
  }
  if (seedEnd <= 2) return { qualifies: true, qualificationLabel: "Top 8 · Semifinal bye (seed unresolved)" };
  if (seedStart >= 3 && seedEnd <= 4) {
    return { qualifies: true, qualificationLabel: "Top 8 · Quarterfinal bye (seed unresolved)" };
  }
  if (seedStart >= 5) return { qualifies: true, qualificationLabel: "Top 8 · First round (seed unresolved)" };
  return { qualifies: true, qualificationLabel: "Top 8 · bye depends on tie" };
}

function buildBracket(
  rules: ScenarioRules,
  rows: ScenarioRow[],
  noConferenceGames: boolean,
): { bracket?: ScenarioBracket; championship?: ScenarioChampionship } {
  const seedSide = (seed: number): ScenarioBracketSide => {
    if (noConferenceGames) {
      return { seed, label: `No. ${seed} — TBD`, tbd: true };
    }
    const row = rows.find((candidate) => candidate.seedStart <= seed && seed <= candidate.seedEnd);
    if (!row) return { seed, label: `No. ${seed} — TBD`, tbd: true };
    const slotRows = rows.filter(
      (candidate) =>
        candidate.seedStart === row.seedStart && candidate.seedEnd === row.seedEnd,
    );
    if (slotRows.length === 1 && slotRows[0].seedStart === slotRows[0].seedEnd) {
      return {
        seed,
        label: `No. ${seed} ${slotRows[0].name}`,
        teamId: slotRows[0].schoolId,
        tbd: false,
      };
    }
    return {
      seed,
      label: `No. ${seed} — tie unresolved`,
      teamIds: slotRows.map((candidate) => candidate.schoolId),
      tbd: true,
      unresolvedSeed: true,
    };
  };

  if (rules.format === "football-championship") {
    return {
      championship: {
        label: "MAC Football Championship Game",
        high: seedSide(1),
        low: seedSide(2),
      },
    };
  }

  const winnerOf = (game: string): ScenarioBracketSide => ({
    label: `Winner ${game}`,
    tbd: true,
    winnerOf: game,
  });

  return {
    bracket: {
      kind: "basketball-8",
      firstRound: [
        { label: "Game 1", high: seedSide(5), low: seedSide(8) },
        { label: "Game 2", high: seedSide(6), low: seedSide(7) },
      ],
      quarterfinals: [
        { label: "Game 3", high: winnerOf("Game 1"), low: seedSide(4) },
        { label: "Game 4", high: winnerOf("Game 2"), low: seedSide(3) },
      ],
      semifinals: [
        { label: "Game 5", high: winnerOf("Game 3"), low: seedSide(1) },
        { label: "Game 6", high: winnerOf("Game 4"), low: seedSide(2) },
      ],
      championship: { label: "Game 7 · Winner Game 5 vs Winner Game 6" },
    },
  };
}

/**
 * Evaluate a set of picks against the current MAC standings and all regular
 * season conference games. Completed games are fixed; picked games add one win
 * and one loss; unpicked games are left out.
 */
export function evaluateScenario(input: {
  rules: ScenarioRules;
  teams: ScenarioStanding[];
  games: ScenarioGame[];
  picks: ScenarioPickMap;
}): ScenarioEvaluation {
  const { rules, teams, games, picks } = input;
  const teamIds = teams.map((team) => team.schoolId);
  const teamSet = new Set(teamIds);
  const names = new Map<string, string>(
    teams.map((team) => [team.schoolId, team.name ?? team.schoolId]),
  );
  const records = new Map<string, TeamRecord>();
  for (const team of teams) {
    records.set(team.schoolId, {
      wins: Math.max(0, team.conference.wins || 0),
      losses: Math.max(0, team.conference.losses || 0),
      ties: Math.max(0, team.conference.ties || 0),
    });
  }

  const dataIssues: string[] = [];
  const byId = new Map<string, ScenarioGame>();
  for (const game of games) {
    if (byId.has(game.id)) continue;
    if (
      !teamSet.has(game.homeTeamId) ||
      !teamSet.has(game.awayTeamId) ||
      game.homeTeamId === game.awayTeamId
    ) {
      dataIssues.push(`Skipped a game that is not between two conference teams (${game.id}).`);
      continue;
    }
    byId.set(game.id, game);
  }
  const allGames = Array.from(byId.values());
  const scheduledGames = allGames.filter((game) => game.status === "scheduled");
  const resolvedGames: WorkGame[] = [];
  const pickedIds = new Set<string>();

  for (const game of allGames) {
    if (game.status === "final") {
      let winnerId = game.winnerId;
      if (
        !winnerId &&
        typeof game.homeScore === "number" &&
        typeof game.awayScore === "number" &&
        game.homeScore !== game.awayScore
      ) {
        winnerId = game.homeScore > game.awayScore ? game.homeTeamId : game.awayTeamId;
      }
      if (!winnerId || !teamSet.has(winnerId)) {
        dataIssues.push(`Final game ${game.id} has no verified winner and is not counted in tiebreakers.`);
        continue;
      }
      resolvedGames.push({
        id: game.id,
        date: game.date,
        homeTeamId: game.homeTeamId,
        awayTeamId: game.awayTeamId,
        winnerId,
      });
      continue;
    }

    const pick = picks[game.id];
    if (!pick || (pick !== game.homeTeamId && pick !== game.awayTeamId)) continue;
    pickedIds.add(game.id);
    resolvedGames.push({
      id: game.id,
      date: game.date,
      homeTeamId: game.homeTeamId,
      awayTeamId: game.awayTeamId,
      winnerId: pick,
    });
    const homeRecord = records.get(game.homeTeamId);
    const awayRecord = records.get(game.awayTeamId);
    if (!homeRecord || !awayRecord) continue;
    if (pick === game.homeTeamId) {
      homeRecord.wins += 1;
      awayRecord.losses += 1;
    } else {
      awayRecord.wins += 1;
      homeRecord.losses += 1;
    }
  }

  const pctGroups = buildPctGroups(records, teamIds);
  const noConferenceGames = Array.from(records.values()).every(
    (record) => record.wins + record.losses + record.ties === 0,
  );
  const ctx: Context = {
    rules,
    allGames,
    resolvedGames,
    scheduledGames,
    pickedIds,
    records,
    names,
    pctGroups,
  };
  const rows: ScenarioRow[] = [];
  const tieGroups: ScenarioTieGroup[] = [];

  if (noConferenceGames) {
    const sorted = teamIds.slice().sort((a, b) => label(ctx, a).localeCompare(label(ctx, b)));
    for (const id of sorted) {
      const record = records.get(id)!;
      rows.push({
        schoolId: id,
        name: label(ctx, id),
        wins: record.wins,
        losses: record.losses,
        ties: record.ties,
        pctLabel: ".000",
        seedStart: 1,
        seedEnd: sorted.length,
        seedLabel: "—",
        tieNote: "No conference games played yet",
        unresolvedTie: true,
        qualifies: null,
        qualificationLabel: "Undetermined — no conference games played",
      });
    }
    const bracketParts = buildBracket(rules, rows, true);
    return {
      rows,
      tieGroups,
      ...bracketParts,
      remainingGames: scheduledGames.length,
      pickedGames: 0,
      unpickedGames: scheduledGames.length,
      dataIssues,
      noConferenceGames: true,
    };
  }

  let seedCursor = 1;
  for (const group of pctGroups) {
    const groupStart = seedCursor;
    let slots: RawSlot[];
    if (group.teamIds.length === 1) {
      const id = group.teamIds[0];
      slots = [
        {
          teamIds: [id],
          resolved: true,
          step: "Conference win percentage",
          explanation: `Conference winning percentage: ${pctLabel(group.frac)} (${recordLabel(records.get(id)!)}).`,
        },
      ];
    } else if (rules.format === "football-championship") {
      slots = resolveFootballGroup(group.teamIds, ctx, groupStart);
    } else if (group.teamIds.length === 2) {
      slots = resolveBasketballPair(
        group.teamIds[0],
        group.teamIds[1],
        ctx,
        new Set(group.teamIds),
        "",
      );
    } else {
      slots = resolveBasketballGroup(group.teamIds, ctx);
    }
    const seededSlots: Array<RawSlot & { seedStart: number; seedEnd: number }> = [];
    const unresolvedExplanations: string[] = [];
    const unresolvedSteps: string[] = [];
    let unresolvedCount = 0;

    for (const slot of slots) {
      const teamIdsInSlot = slot.teamIds.slice().sort((a, b) => label(ctx, a).localeCompare(label(ctx, b)));
      const single = slot.resolved && teamIdsInSlot.length === 1;
      const seedStart = seedCursor;
      const seedEnd = single ? seedCursor : seedCursor + teamIdsInSlot.length - 1;
      seededSlots.push({
        ...slot,
        teamIds: teamIdsInSlot,
        seedStart,
        seedEnd,
      });
      seedCursor = seedEnd + 1;
      if (!single) {
        unresolvedCount += teamIdsInSlot.length;
        if (slot.explanation) unresolvedExplanations.push(slot.explanation);
        if (slot.step && !unresolvedSteps.includes(slot.step)) unresolvedSteps.push(slot.step);
      }
    }
    const unresolvedExplanation = uniqueSentences(unresolvedExplanations);
    const unresolvedStep = unresolvedSteps.join(" / ");

    const tieGroupIndex = group.teamIds.length > 1 ? tieGroups.length : undefined;
    if (group.teamIds.length > 1) {
      const resolved = unresolvedCount === 0;
      const steps = Array.from(
        new Set(seededSlots.filter((slot) => slot.resolved).map((slot) => slot.step)),
      );
      tieGroups.push({
        teamIds: group.teamIds.slice().sort((a, b) => label(ctx, a).localeCompare(label(ctx, b))),
        seedStart: groupStart,
        seedEnd: seedCursor - 1,
        resolved,
        step: resolved ? steps.join(" / ") : unresolvedStep,
        explanation: resolved
          ? uniqueSentences(seededSlots.map((slot) => slot.explanation))
          : unresolvedExplanation,
        sourceUrl: rules.rulesSource.url,
      });
    }

    for (const slot of seededSlots) {
      const single = slot.resolved && slot.teamIds.length === 1;
      const qualification = qualificationFor(
        rules,
        slot.seedStart,
        slot.seedEnd,
        single,
      );
      for (const id of slot.teamIds) {
        const record = records.get(id)!;
        rows.push({
          schoolId: id,
          name: label(ctx, id),
          wins: record.wins,
          losses: record.losses,
          ties: record.ties,
          pctLabel: pctLabel(fractionFromRecord(record)),
          seedStart: slot.seedStart,
          seedEnd: slot.seedEnd,
          seedLabel: single
            ? String(slot.seedStart)
            : slot.seedEnd > slot.seedStart
              ? `T${slot.seedStart}`
              : String(slot.seedStart),
          tieGroupIndex,
          tieNote:
            group.teamIds.length > 1
              ? single
                ? `Tiebreaker: ${slot.step}`
                : `Tie unresolved — ${slot.step}`
              : undefined,
          unresolvedTie: group.teamIds.length > 1 && !single,
          qualifies: qualification.qualifies,
          qualificationLabel: qualification.qualificationLabel,
        });
      }
    }
  }

  const bracketParts = buildBracket(rules, rows, false);
  return {
    rows,
    tieGroups,
    ...bracketParts,
    remainingGames: scheduledGames.length,
    pickedGames: pickedIds.size,
    unpickedGames: scheduledGames.length - pickedIds.size,
    dataIssues,
    noConferenceGames: false,
  };
}
