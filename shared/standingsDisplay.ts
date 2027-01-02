import type { StandingsEntry } from "./schema";

export interface RankedStandingsEntry extends StandingsEntry {
  /** Competition rank using the official table order to break identical percentages. */
  rank: number;
  /** True when another team has the same conference winning percentage. */
  tied: boolean;
  rankLabel: string;
  conferenceGamesPlayed: number;
}

/** Conference games (wins + losses + ties) shown by an official standings row. */
export function conferenceGamesPlayed(entry: StandingsEntry): number {
  const record = entry?.conference;
  if (!record) return 0;
  return (
    (Number(record.wins) || 0) +
    (Number(record.losses) || 0) +
    (Number(record.ties) || 0)
  );
}

/** True only after at least one school has played a conference contest. */
export function conferencePlayStarted(entries: StandingsEntry[]): boolean {
  return (entries || []).some((entry) => conferenceGamesPlayed(entry) > 0);
}

function samePercentage(a: number, b: number): boolean {
  return Math.abs((a || 0) - (b || 0)) < 1e-9;
}

/**
 * Order a regular-season standings table without changing the official order
 * for ties. Teams with the same conference percentage share a rank ("T1") and
 * keep the order published by the conference (its own tiebreaker procedure).
 * Before any conference game is played no team gets a rank or leader label.
 */
export function rankStandings(entries: StandingsEntry[]): RankedStandingsEntry[] {
  const list = [...(entries || [])];
  if (!conferencePlayStarted(list)) {
    return list.map((entry) => ({
      ...entry,
      rank: 0,
      tied: false,
      rankLabel: "—",
      conferenceGamesPlayed: conferenceGamesPlayed(entry),
    }));
  }

  // JavaScript's sort is stable, so equal percentages keep the official order.
  const sorted = [...list].sort(
    (a, b) =>
      (b.conference?.winningPercentage ?? 0) - (a.conference?.winningPercentage ?? 0),
  );
  const ranked: RankedStandingsEntry[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const entry = sorted[index];
    const pct = entry.conference?.winningPercentage ?? 0;
    let rank = index + 1;
    for (let previous = index - 1; previous >= 0; previous -= 1) {
      if (samePercentage(sorted[previous].conference?.winningPercentage ?? 0, pct)) {
        rank = ranked[previous].rank;
        break;
      }
    }
    const tied =
      sorted.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          samePercentage(other.conference?.winningPercentage ?? 0, pct),
      );
    ranked.push({
      ...entry,
      rank,
      tied,
      rankLabel: tied ? `T${rank}` : String(rank),
      conferenceGamesPlayed: conferenceGamesPlayed(entry),
    });
  }
  return ranked;
}

/**
 * Regular-season leaders for the all-sports view. Returns every team tied for
 * the best conference percentage after conference play starts. Before the
 * first conference game, returns the first team in the official table so the
 * row still names a team and shows its 0-0 record.
 */
export function standingsLeaders(entries: StandingsEntry[]): RankedStandingsEntry[] {
  const ranked = rankStandings(entries);
  if (ranked.length === 0) return [];
  if (ranked[0].rank === 0) return [ranked[0]];
  return ranked.filter((entry) => entry.rank === 1);
}
