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

/** A box-score table, e.g. one team's passing or batting table. */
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

// ESPN football tables are named by category (passing, rushing, ...), while
// some other sports send one unlabeled table per team.
const PLAYER_STAT_TITLES: Record<string, string> = {
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
  fumbles: "Fumbles",
  defensive: "Defense",
  defense: "Defense",
  interceptions: "Interceptions",
  kickreturns: "Kick Returns",
  puntreturns: "Punt Returns",
  kicking: "Kicking",
  punting: "Punting",
  batting: "Batting",
  pitching: "Pitching",
  fielding: "Fielding",
};

function playerStatTitle(table: any, teamName: string): string | undefined {
  const name = typeof table?.name === "string" ? table.name.trim() : "";
  if (name) {
    const known = PLAYER_STAT_TITLES[name.toLowerCase()];
    if (known) return known;
    return name
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter: string) => letter.toUpperCase());
  }

  const text = typeof table?.text === "string" ? table.text.trim() : "";
  if (text && text.toLowerCase() !== teamName.trim().toLowerCase()) return text;
  const description = typeof table?.description === "string" ? table.description.trim() : "";
  if (description) return description;
  const typeText = typeof table?.type?.text === "string" ? table.type.text.trim() : "";
  return typeText || undefined;
}

/**
 * Team and player box-score stats for one ESPN game. An empty result means ESPN
 * has no box score for the game yet (for example, before it starts).
 */
const statsCache = new Map<string, { at: number; value: EspnGameStats }>();
const inFlightStats = new Map<string, Promise<EspnGameStats>>();
const STATS_CACHE_MS = 45 * 1000;

export async function fetchEspnGameStats(
  sportId: string,
  eventId: string,
): Promise<EspnGameStats> {
  const empty: EspnGameStats = { teams: null, players: [] };
  const sportPath = espnSportPath(sportId);
  if (!sportPath || !eventId) return empty;

  const key = `${sportId}:${eventId}`;
  const cached = statsCache.get(key);
  if (cached && Date.now() - cached.at < STATS_CACHE_MS) return cached.value;
  const running = inFlightStats.get(key);
  if (running) return running;
  const promise = loadEspnGameStats(sportPath, eventId)
    .then((value) => {
      if (statsCache.size > 200) statsCache.clear();
      statsCache.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => inFlightStats.delete(key));
  inFlightStats.set(key, promise);
  return promise;
}

async function loadEspnGameStats(sportPath: string, eventId: string): Promise<EspnGameStats> {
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
        title: playerStatTitle(table, teamName),
        labels,
        players: lines,
      });
    }
  }

  return { teams, players };
}
