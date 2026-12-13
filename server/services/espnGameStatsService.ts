import axios from "axios";
import { espnSportPath } from "./espnScoreboardService";

const ESPN_API_BASE = "https://site.web.api.espn.com/apis/site/v2/sports";

export interface TeamGameStats {
  homeAway: "home" | "away";
  name: string;
  logo?: string;
  score?: number;
  stats: Array<{ name: string; value: string }>;
}

/** One player and their values in the same order as `labels`. */
export interface PlayerGameLine {
  name: string;
  jersey?: string;
  position?: string;
  starter?: boolean;
  values: string[];
}

/** A box-score table, e.g. the batting table of one team. */
export interface PlayerStatGroup {
  homeAway: "home" | "away";
  teamName: string;
  title?: string;
  labels: string[];
  players: PlayerGameLine[];
}

export interface EspnGameStats {
  teams: TeamGameStats[] | null;
  players: PlayerStatGroup[];
}

/**
 * Team and player box-score stats for one ESPN game. An empty result means ESPN
 * has no box score for the game yet (for example, before it starts).
 */
export async function fetchEspnGameStats(
  sportId: string,
  eventId: string,
): Promise<EspnGameStats> {
  const empty: EspnGameStats = { teams: null, players: [] };
  const sportPath = espnSportPath(sportId);
  if (!sportPath || !eventId) return empty;

  const url = `${ESPN_API_BASE}/${sportPath}/summary?event=${eventId}`;
  const response = await axios.get(url, {
    headers: { "User-Agent": "App2point0 ESPN proxy" },
    timeout: 20000,
  });

  const boxscore = response.data?.boxscore ?? {};
  const rawTeams: any[] = boxscore.teams ?? [];
  const rawPlayers: any[] = boxscore.players ?? [];

  const teams: TeamGameStats[] | null =
    rawTeams.length === 0
      ? null
      : rawTeams.map((team) => ({
          homeAway: team.homeAway === "home" ? "home" : "away",
          name: team.team?.displayName || team.team?.name || "",
          logo: team.team?.logo || team.team?.logos?.[0]?.href || undefined,
          score: Number.isFinite(Number(team.score)) ? Number(team.score) : undefined,
          stats: (team.statistics ?? [])
            .filter((stat: any) => stat?.name && stat?.displayValue !== undefined)
            .map((stat: any) => ({ name: String(stat.name), value: String(stat.displayValue) })),
        }));

  // The player tables name the team by id only, so read the side from the team
  // box score.
  const sideByTeamId = new Map<string, "home" | "away">();
  for (const team of rawTeams) {
    const id = team.team?.id;
    if (id) sideByTeamId.set(String(id), team.homeAway === "home" ? "home" : "away");
  }

  const players: PlayerStatGroup[] = [];
  for (const entry of rawPlayers) {
    const teamId = String(entry.team?.id ?? "");
    const teamName = entry.team?.displayName || entry.team?.name || "";
    for (const table of entry.statistics ?? []) {
      const labels: string[] = Array.isArray(table?.labels) ? table.labels.map(String) : [];
      const athletes: any[] = Array.isArray(table?.athletes) ? table.athletes : [];
      if (labels.length === 0 || athletes.length === 0) continue;

      const lines: PlayerGameLine[] = athletes
        .filter((athlete) => athlete?.athlete?.displayName && !athlete?.didNotPlay)
        // ESPN sends the values in the same order as the labels.
        .map((athlete) => {
          const raw: string[] = Array.isArray(athlete.stats) ? athlete.stats.map(String) : [];
          const values = labels.map((_, index) => raw[index] ?? "");
          return {
            name: String(athlete.athlete.displayName),
            jersey: athlete.athlete.jersey ? String(athlete.athlete.jersey) : undefined,
            position: athlete.athlete.position?.abbreviation
              ? String(athlete.athlete.position.abbreviation)
              : undefined,
            starter: Boolean(athlete.starter),
            values,
          };
        });

      if (lines.length === 0) continue;
      players.push({
        homeAway: sideByTeamId.get(teamId) ?? "away",
        teamName,
        title: table.type?.text || table.description || undefined,
        labels,
        players: lines,
      });
    }
  }

  return { teams, players };
}
