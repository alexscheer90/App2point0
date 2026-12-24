import axios from "axios";
import { apiUrl } from "../lib/apiBase";

interface GameStats {
  boxScore?: {
    homePoints: number[];
    awayPoints: number[];
    totalHome: number;
    totalAway: number;
  };
  leaders?: {
    home: {
      points?: { name: string; value: number };
      rebounds?: { name: string; value: number };
      assists?: { name: string; value: number };
    };
    away: {
      points?: { name: string; value: number };
      rebounds?: { name: string; value: number };
      assists?: { name: string; value: number };
    };
  };
  teamStats?: {
    home: Record<string, number>;
    away: Record<string, number>;
  };
}

function extractLineScore(data: any): { home: number[]; away: number[] } | null {
  const linescore = data?.linescore ?? data?.lineScore ?? data?.linescores;
  if (Array.isArray(linescore)) {
    const homePoints = linescore.map((period) => Number(period?.home ?? period?.homeScore ?? 0));
    const awayPoints = linescore.map((period) => Number(period?.away ?? period?.awayScore ?? 0));
    return { home: homePoints, away: awayPoints };
  }

  const periods = data?.periods ?? data?.periodScores ?? data?.periodScore;
  if (Array.isArray(periods)) {
    const homePoints = periods.map((period) => Number(period?.home ?? period?.homeScore ?? 0));
    const awayPoints = periods.map((period) => Number(period?.away ?? period?.awayScore ?? 0));
    return { home: homePoints, away: awayPoints };
  }

  return null;
}

function toNumber(value: any): number {
  const parsed = Number(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Totals from the current NCAA boxscore format (teams + teamBoxscore). */
function currentFormatTotals(data: any): { home: number; away: number } | null {
  const teams = Array.isArray(data?.teams) ? data.teams : [];
  const boxes = Array.isArray(data?.teamBoxscore) ? data.teamBoxscore : [];
  const homeTeam = teams.find((team: any) => team?.isHome === true);
  const awayTeam = teams.find((team: any) => team?.isHome === false);
  if (!homeTeam || !awayTeam) return null;
  const pointsFor = (team: any): number | null => {
    const box = boxes.find((entry: any) => String(entry?.teamId) === String(team?.teamId));
    if (box?.teamStats?.points === undefined || box?.teamStats?.points === null) return null;
    const points = Number(box.teamStats.points);
    return Number.isFinite(points) ? points : null;
  };
  const home = pointsFor(homeTeam);
  const away = pointsFor(awayTeam);
  if (home === null || away === null) return null;
  return { home, away };
}

export const ncaaApiService = {
  async fetchGameStats(gameId: string): Promise<GameStats | null> {
    if (!gameId) return null;

    try {
      const response = await axios.get(apiUrl(`/api/ncaa/game/${gameId}/boxscore`));
      const data = response.data;

      const lineScore = extractLineScore(data);
      const currentTotals = currentFormatTotals(data);
      const homeTotals =
        data?.home?.score ?? data?.homeTeam?.score ?? data?.homeTeam?.points ?? currentTotals?.home ?? 0;
      const awayTotals =
        data?.away?.score ?? data?.awayTeam?.score ?? data?.awayTeam?.points ?? currentTotals?.away ?? 0;

      if (lineScore) {
        return {
          boxScore: {
            homePoints: lineScore.home,
            awayPoints: lineScore.away,
            totalHome: toNumber(homeTotals),
            totalAway: toNumber(awayTotals),
          },
        };
      }

      if (currentTotals) {
        return {
          boxScore: {
            homePoints: [currentTotals.home],
            awayPoints: [currentTotals.away],
            totalHome: toNumber(homeTotals),
            totalAway: toNumber(awayTotals),
          },
        };
      }

      return null;
    } catch (error) {
      console.error("Error fetching NCAA game stats:", error);
      return null;
    }
  },
};

export default ncaaApiService;
