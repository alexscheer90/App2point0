import { useEffect, useMemo, useState } from "react";
import LogoPlate from "@/components/LogoPlate";
import PageHero from "../components/PageHero";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, ExternalLink, Info, RotateCcw, Share2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { Game, StandingsEntry } from "@shared/schema";
import {
  evaluateScenario,
  parseScenarioPicks,
  serializeScenarioPicks,
  type ScenarioBracketGame,
  type ScenarioBracketSide,
  type ScenarioEvaluation,
} from "@shared/scenarioEngine";
import { getScenarioRules } from "@shared/scenarioRules";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useMacSchools } from "../hooks/useSchool";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { getAllStandings, getScenarioData } from "../lib/api";
import { siteUrl } from "../lib/apiBase";
import { gameMatchesSports } from "../lib/sportMatch";
import { resolveGameTeam } from "../components/ScoreListRow";
import UpdatedAt from "../components/UpdatedAt";
import { resolveExactTeamLogo, resolveEspnTeamLogo } from "../utils/teamLogo";

const SPORT_ORDER = [
  "football",
  "mbball",
  "wbball",
  "wvball",
  "wsoc",
  "fhockey",
  "wlax",
  "baseball",
  "softball",
  "mten",
  "wten",
  "wswim",
  "wrestling",
  "gym",
];

const SPORT_NAMES: Record<string, string> = {
  baseball: "Baseball",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  fhockey: "Field Hockey",
  football: "Football",
  gym: "Gymnastics",
  wlax: "Lacrosse",
  wsoc: "Soccer",
  softball: "Softball",
  wswim: "Swimming & Diving",
  mten: "Men's Tennis",
  wten: "Women's Tennis",
  wvball: "Volleyball",
  wrestling: "Wrestling",
};

const PAGE_SIZE = 8;

type DisplayGame = {
  id: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
};

type ProjectedRow = {
  schoolId: string;
  name: string;
  logo: string;
  currentWins: number;
  currentLosses: number;
  wins: number;
  losses: number;
  pctText: string;
  seedLabel: string;
  tied: boolean;
  changed: boolean;
  tieNote?: string;
  unresolvedTie?: boolean;
  qualifies?: boolean | null;
  qualificationLabel?: string;
};

const gameTime = (game: DisplayGame | Game) =>
  new Date(("date" in game ? game.date : game.startTime || game.scheduledTime) || "").getTime();

function formatWhen(value: string | undefined): string {
  const start = new Date(value || "");
  if (!Number.isFinite(start.getTime())) return "Time to be announced";
  return `${start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

function record(wins: number, losses: number): string {
  return `${wins}-${losses}`;
}

function pctLabel(pct: number): string {
  return pct.toFixed(3).replace(/^0/, "");
}

/** Copy text with the clipboard API, with a fallback for older browsers. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // The fallback below may still work.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function storageKey(sportId: string): string {
  return `mscnarios:picks:${sportId}`;
}

function bracketSideLabel(side: ScenarioBracketSide): string {
  return side.label;
}

type TeamInfo = {
  name: string;
  shortName?: string;
  logo: string;
};

/** Half-width picker buttons use the school's short name for long single-word names. */
function pickerTeamName(info: TeamInfo): string {
  if (info.shortName && !info.name.includes(" ") && info.name.length > 10) {
    return info.shortName;
  }
  return info.name;
}

export default function ScenariosPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const favoriteSchoolId = useFavoriteSchoolId();
  const queryParams = new URLSearchParams(search);
  const querySport = queryParams.get("sport") ?? "";
  const urlPicksParam = queryParams.get("picks") ?? "";
  const { data: schools } = useMacSchools();
  const {
    data: calendarGames = [],
    isLoading: calendarLoading,
    dataUpdatedAt: calendarUpdatedAt,
  } = useMacCalendar();
  const {
    data: standings,
    isLoading: standingsLoading,
    isError: standingsError,
    refetch: refetchStandings,
    dataUpdatedAt: standingsUpdatedAt,
  } = useQuery({
    queryKey: ["/api/sheets/standings"],
    queryFn: getAllStandings,
    staleTime: 5 * 60 * 1000,
  });

  const [picks, setPicks] = useState<Record<string, string>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [copied, setCopied] = useState<"idle" | "done" | "error">("idle");
  const [linkCopied, setLinkCopied] = useState<"idle" | "done" | "error">("idle");

  const schoolById = useMemo(
    () => new Map((schools ?? []).map((school) => [school.id, school])),
    [schools],
  );

  const availableSports = useMemo(() => {
    const keys = Object.keys(standings ?? {}).filter(
      (sportId) => (standings?.[sportId]?.length ?? 0) > 0,
    );
    return keys.sort((a, b) => {
      const aIndex = SPORT_ORDER.indexOf(a);
      const bIndex = SPORT_ORDER.indexOf(b);
      return (aIndex === -1 ? 99 : aIndex) - (bIndex === -1 ? 99 : bIndex);
    });
  }, [standings]);

  const upcomingCalendarGames = useMemo(() => {
    const result: Record<string, Game[]> = {};
    const now = Date.now();
    for (const sportId of availableSports) {
      const entries = standings?.[sportId] ?? [];
      const ids = new Set(entries.map((entry) => entry.schoolId));
      result[sportId] = calendarGames
        .filter(
          (game) =>
            game.status === "scheduled" &&
            gameMatchesSports(game, [sportId]) &&
            Number.isFinite(gameTime(game)) &&
            gameTime(game) >= now &&
            game.homeTeamId !== game.awayTeamId &&
            ids.has(game.homeTeamId) &&
            ids.has(game.awayTeamId),
        )
        .sort((a, b) => gameTime(a) - gameTime(b));
    }
    return result;
  }, [availableSports, calendarGames, standings]);

  // If the address has no sport, open the first sport with remaining conference
  // games (men's basketball in December), or the first table with data.
  const fallbackSport =
    availableSports.find((sportId) => (upcomingCalendarGames[sportId]?.length ?? 0) > 0) ??
    availableSports[0] ??
    "";
  const selectedSport = availableSports.includes(querySport) ? querySport : fallbackSport;
  const sportName = SPORT_NAMES[selectedSport] ?? selectedSport;
  const officialRules = selectedSport ? getScenarioRules(selectedSport) : null;
  const standingsRows = standings?.[selectedSport] ?? [];

  const scenarioQuery = useQuery({
    queryKey: ["/api/scenarios", selectedSport, officialRules?.seasonLabel],
    queryFn: () => getScenarioData(selectedSport),
    enabled: Boolean(officialRules),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const scenarioData = scenarioQuery.data?.sportId === selectedSport ? scenarioQuery.data : undefined;

  useEffect(() => {
    if (!selectedSport) return;
    setVisibleCount(PAGE_SIZE);
    setCopied("idle");
    setLinkCopied("idle");

    let initial: Record<string, string> = {};
    if (urlPicksParam) {
      initial = parseScenarioPicks(urlPicksParam);
    } else {
      try {
        const saved = window.localStorage.getItem(storageKey(selectedSport));
        if (saved) initial = parseScenarioPicks(saved);
      } catch {
        // Private mode or storage disabled: picks still work in memory.
      }
    }
    setPicks(initial);
    if (urlPicksParam) {
      try {
        window.localStorage.setItem(storageKey(selectedSport), serializeRawPicks(initial));
      } catch {
        // Ignore storage errors.
      }
    }
    // Reload picks when the sport changes or a shared link with picks opens.
    // Editing a pick does not change the URL, so it will not reset the picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSport, urlPicksParam]);

  const teamInfo = (schoolId: string, fallbackName?: string): TeamInfo => {
    const school = schoolById.get(schoolId);
    if (school) return { name: school.name, shortName: school.shortName, logo: school.logoUrl };
    const name = fallbackName?.trim() || schoolId.replace(/^unknown-/, "").replace(/-/g, " ");
    return {
      name,
      logo: resolveExactTeamLogo(name) ?? resolveEspnTeamLogo(name) ?? "/ncaa-logo.png",
    };
  };

  const chooseSport = (sportId: string) => {
    setLocation(`/scenarios?sport=${encodeURIComponent(sportId)}`, { replace: true });
  };

  const persistPicks = (next: Record<string, string>) => {
    try {
      window.localStorage.setItem(storageKey(selectedSport), serializeRawPicks(next));
    } catch {
      // Ignore storage errors.
    }
  };

  const pickWinner = (gameId: string, teamId: string) => {
    setCopied("idle");
    setLinkCopied("idle");
    setPicks((current) => {
      const next = { ...current };
      if (next[gameId] === teamId) delete next[gameId];
      else next[gameId] = teamId;
      persistPicks(next);
      return next;
    });
  };

  const resetPicks = () => {
    setPicks({});
    persistPicks({});
    setCopied("idle");
    setLinkCopied("idle");
  };

  const displayGames = useMemo<DisplayGame[]>(() => {
    if (officialRules && scenarioData) {
      return scenarioData.games
        .filter((game) => game.status === "scheduled")
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((game) => {
          const home = teamInfo(game.homeTeamId);
          const away = teamInfo(game.awayTeamId);
          return {
            id: game.id,
            date: game.date,
            homeTeamId: game.homeTeamId,
            awayTeamId: game.awayTeamId,
            homeName: home.name,
            awayName: away.name,
          };
        });
    }
    if (officialRules) return [];
    return (upcomingCalendarGames[selectedSport] ?? []).map((game) => {
      const home = resolveGameTeam(game, "home");
      const away = resolveGameTeam(game, "away");
      return {
        id: game.id,
        date: game.startTime || game.scheduledTime || "",
        homeTeamId: game.homeTeamId,
        awayTeamId: game.awayTeamId,
        homeName: home.name,
        awayName: away.name,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officialRules, scenarioData, upcomingCalendarGames, selectedSport, schoolById]);

  const validPicks = useMemo(() => {
    const active: Record<string, string> = {};
    for (const game of displayGames) {
      const winner = picks[game.id];
      if (winner === game.homeTeamId || winner === game.awayTeamId) {
        active[game.id] = winner;
      }
    }
    return active;
  }, [displayGames, picks]);

  const scenarioTeams = useMemo(
    () =>
      standingsRows.map((entry) => ({
        schoolId: entry.schoolId,
        name: teamInfo(entry.schoolId).name,
        conference: {
          wins: entry.conference.wins,
          losses: entry.conference.losses,
          ties: entry.conference.ties,
        },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [standingsRows, schoolById],
  );

  const evaluation = useMemo<ScenarioEvaluation | null>(() => {
    if (!officialRules || !scenarioData) return null;
    return evaluateScenario({
      rules: officialRules,
      teams: scenarioTeams,
      games: scenarioData.games,
      picks: validPicks,
    });
  }, [officialRules, scenarioData, scenarioTeams, validPicks]);

  const projection = useMemo<ProjectedRow[]>(() => {
    if (officialRules) {
      if (!evaluation) return [];
      const currentById = new Map(
        standingsRows.map((entry) => [
          entry.schoolId,
          { wins: entry.conference.wins, losses: entry.conference.losses },
        ]),
      );
      return evaluation.rows.map((row) => {
        const info = teamInfo(row.schoolId);
        const current = currentById.get(row.schoolId) ?? {
          wins: row.wins,
          losses: row.losses,
        };
        return {
          schoolId: row.schoolId,
          name: info.name,
          logo: info.logo,
          currentWins: current.wins,
          currentLosses: current.losses,
          wins: row.wins,
          losses: row.losses,
          pctText: row.pctLabel,
          seedLabel: row.seedLabel,
          tied: row.seedEnd > row.seedStart || Boolean(row.tieGroupIndex !== undefined),
          changed: current.wins !== row.wins || current.losses !== row.losses,
          tieNote: row.tieNote,
          unresolvedTie: row.unresolvedTie,
          qualifies: row.qualifies,
          qualificationLabel: row.qualificationLabel,
        };
      });
    }

    const records = new Map<string, { wins: number; losses: number }>();
    for (const entry of standingsRows) {
      records.set(entry.schoolId, {
        wins: entry.conference.wins,
        losses: entry.conference.losses,
      });
    }
    for (const game of displayGames) {
      const winner = validPicks[game.id];
      if (!winner) continue;
      const home = records.get(game.homeTeamId);
      const away = records.get(game.awayTeamId);
      if (!home || !away) continue;
      if (winner === game.homeTeamId) {
        home.wins += 1;
        away.losses += 1;
      } else if (winner === game.awayTeamId) {
        away.wins += 1;
        home.losses += 1;
      }
    }

    const unsorted = standingsRows.map((entry) => {
      const current = records.get(entry.schoolId) ?? {
        wins: entry.conference.wins,
        losses: entry.conference.losses,
      };
      const currentWins = entry.conference.wins;
      const currentLosses = entry.conference.losses;
      const played = current.wins + current.losses;
      const pct = played > 0 ? current.wins / played : 0;
      const info = teamInfo(entry.schoolId);
      return {
        schoolId: entry.schoolId,
        name: info.name,
        logo: info.logo,
        currentWins,
        currentLosses,
        wins: current.wins,
        losses: current.losses,
        pct,
        pctText: pctLabel(pct),
        seedLabel: "",
        tied: false,
        changed: current.wins !== currentWins || current.losses !== currentLosses,
        tieNote: undefined as string | undefined,
        unresolvedTie: false,
        qualifies: undefined as boolean | null | undefined,
        qualificationLabel: undefined as string | undefined,
      };
    });

    unsorted.sort(
      (a, b) =>
        b.pct - a.pct ||
        b.wins - a.wins ||
        a.name.localeCompare(b.name),
    );

    for (let index = 0; index < unsorted.length; index += 1) {
      const row = unsorted[index];
      const same = unsorted.filter((other) => other.pctText === row.pctText);
      row.tied = same.length > 1;
      row.seedLabel = row.tied
        ? "T"
        : String(unsorted.findIndex((other) => other.pctText === row.pctText) + 1);
      row.tieNote = row.tied ? "Tie on win percentage" : undefined;
      row.unresolvedTie = row.tied;
    }
    return unsorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officialRules, evaluation, standingsRows, displayGames, validPicks, schoolById]);

  const pickedGames = displayGames.filter((game) => Boolean(validPicks[game.id]));
  const hasPicks = pickedGames.length > 0;
  const isLoading =
    standingsLoading ||
    (officialRules ? scenarioQuery.isLoading : calendarLoading);
  const lastUpdated = officialRules
    ? Math.max(
        standingsUpdatedAt || 0,
        scenarioData?.updatedAt ? Date.parse(scenarioData.updatedAt) : 0,
      ) || null
    : Math.max(standingsUpdatedAt || 0, calendarUpdatedAt || 0) || null;

  const scenarioText = () => {
    const lines: string[] = [`#MSCnarios — ${sportName}`];
    if (officialRules && evaluation) {
      lines.push(`Season: ${officialRules.seasonLabel}`);
      lines.push(
        `Official rules: ${officialRules.rulesSource.title} — ${officialRules.rulesSource.url}`,
      );
      lines.push(
        `${evaluation.remainingGames === 0 ? "Final order" : "Projected order"} (conference win percentage with official MAC tiebreakers):`,
      );
      projection.forEach((row) => {
        const changed = row.changed
          ? ` (was ${record(row.currentWins, row.currentLosses)})`
          : "";
        const qualifier = row.qualificationLabel ? ` · ${row.qualificationLabel}` : "";
        const tie = row.tieNote ? ` [${row.tieNote}]` : "";
        lines.push(
          `${row.seedLabel}. ${row.name} — ${record(row.wins, row.losses)} (${row.pctText})${changed}${qualifier}${tie}`,
        );
      });
      if (evaluation.tieGroups.length > 0) {
        lines.push("", "Tiebreakers:");
        for (const group of evaluation.tieGroups) {
          const names = group.teamIds.map((id) => teamInfo(id).name).join(", ");
          lines.push(
            `- ${group.resolved ? "Resolved" : "Unresolved"} (${group.step}): ${names}. ${group.explanation}`,
          );
        }
      }
      if (evaluation.bracket) {
        lines.push("", "Projected 2027 MAC Tournament bracket:");
        const describe = (game: ScenarioBracketGame) =>
          `${game.label}: ${bracketSideLabel(game.high)} vs ${bracketSideLabel(game.low)}`;
        evaluation.bracket.firstRound.forEach((game) => lines.push(`- ${describe(game)}`));
        evaluation.bracket.quarterfinals.forEach((game) => lines.push(`- ${describe(game)}`));
        evaluation.bracket.semifinals.forEach((game) => lines.push(`- ${describe(game)}`));
        lines.push(`- ${evaluation.bracket.championship.label}`);
      }
      if (evaluation.championship) {
        lines.push(
          "",
          `${evaluation.championship.label}: ${bracketSideLabel(evaluation.championship.high)} vs ${bracketSideLabel(evaluation.championship.low)}`,
        );
      }
      lines.push("", "My picks:");
      if (pickedGames.length === 0) {
        lines.push("- No winners picked yet.");
      } else {
        for (const game of pickedGames) {
          const winner = validPicks[game.id];
          const winnerName = winner === game.homeTeamId ? game.homeName : game.awayName;
          const loserName = winner === game.homeTeamId ? game.awayName : game.homeName;
          lines.push(`- ${formatWhen(game.date)}: ${winnerName} over ${loserName}`);
        }
      }
      lines.push(
        "",
        `Based on ${officialRules.seasonLabel} MAC standings and regular-season conference games.`,
        "Unpicked games are not counted. Not an official MAC standings release.",
      );
      if (evaluation.remainingGames > 0) {
        lines.push(
          "This is a conditional projection, not a guaranteed outcome. Some conference games are still unpicked.",
        );
      }
      if (evaluation.tieGroups.some((group) => !group.resolved)) {
        lines.push(
          "Unresolved tiebreakers remain. Affected seeds and qualifiers are not final until the official procedure can be applied.",
        );
      }
      if (scenarioData && !scenarioData.verifiedAgainstStandings) {
        lines.push(
          "Standings warning: the projection could not be fully verified against the MAC standings page.",
        );
        for (const mismatch of scenarioData.verificationMismatches ?? []) {
          lines.push(`- ${mismatch}`);
        }
      }
      if (scenarioData && scenarioData.dataIssues.length > 0) {
        lines.push("", "Data review notes:");
        for (const issue of scenarioData.dataIssues) {
          lines.push(`- ${issue}`);
        }
      }
      return lines.join("\n");
    }

    lines.push(
      "Projected order (conference win percentage only; official MAC tiebreakers not loaded for this sport):",
    );
    projection.forEach((row) => {
      const changed = row.changed
        ? ` (was ${record(row.currentWins, row.currentLosses)})`
        : "";
      lines.push(
        `${row.seedLabel}. ${row.name} — ${record(row.wins, row.losses)} (${row.pctText})${changed}${row.tied ? " [tied on win percentage]" : ""}`,
      );
    });
    lines.push("", "My picks:");
    if (pickedGames.length === 0) {
      lines.push("- No winners picked yet.");
    } else {
      for (const game of pickedGames) {
        const winner = validPicks[game.id];
        const winnerName = winner === game.homeTeamId ? game.homeName : game.awayName;
        const loserName = winner === game.homeTeamId ? game.awayName : game.homeName;
        lines.push(`- ${formatWhen(game.date)}: ${winnerName} over ${loserName}`);
      }
    }
    lines.push(
      "",
      "Based on current MAC standings and remaining conference games on the MAC calendar.",
      "Official MAC tiebreakers and tournament formats are not applied for this sport.",
    );
    return lines.join("\n");
  };

  const handleCopy = async () => {
    const ok = await copyText(scenarioText());
    setCopied(ok ? "done" : "error");
  };

  const handleShareLink = async () => {
    const params = new URLSearchParams();
    params.set("sport", selectedSport);
    const serialized = serializeScenarioPicks(picks, displayGames);
    if (serialized) params.set("picks", serialized);
    // Share links must open the public website. A phone shell's local origin
    // (capacitor://localhost or https://localhost) is not reachable by others.
    const url = siteUrl(`/scenarios?${params.toString()}`);
    const ok = await copyText(url);
    setLinkCopied(ok ? "done" : "error");
  };

  const showInitialLoading = isLoading && !standings && calendarGames.length === 0;
  const showScenarioLoading =
    Boolean(officialRules) && scenarioQuery.isLoading && standingsRows.length > 0;
  const scenarioError = officialRules && scenarioQuery.isError ? scenarioQuery.error : null;

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker="Mobile MACtion · Build it"
        title="#MSCnarios"
        watermark="SCENARIOS"
      />
      <section className="px-4 pt-3">
        {officialRules ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-5 text-emerald-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Official MAC tiebreakers are applied for {officialRules.seasonLabel}.{" "}
              <a
                href={officialRules.rulesSource.url}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline underline-offset-2"
              >
                Read the official {sportName} tiebreaker rules
              </a>
              . Ties that need unsourced data are flagged unresolved.
            </p>
          </div>
        ) : (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Official MAC tiebreakers are not loaded for {sportName || "this sport"}. Order uses
              conference win percentage only. Teams level on percentage share a tie marker.
            </p>
          </div>
        )}
      </section>

      <section className="px-4 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-[190px] flex-1">
            <label htmlFor="scenario-sport" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Sport
            </label>
            <Select value={selectedSport} onValueChange={chooseSport} disabled={availableSports.length === 0}>
              <SelectTrigger id="scenario-sport" className="h-11 rounded-xl border-gray-200 bg-white">
                <SelectValue placeholder="Choose a sport" />
              </SelectTrigger>
              <SelectContent>
                {availableSports.map((sportId) => (
                  <SelectItem key={sportId} value={sportId}>
                    {SPORT_NAMES[sportId] ?? sportId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <UpdatedAt timestamp={lastUpdated} label="Standings & schedule" className="pb-2" />
        </div>
      </section>

      {showInitialLoading ? (
        <div className="space-y-3 px-4 pt-5">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : availableSports.length === 0 ? (
        <div className="px-4 pt-5">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-600 shadow-sm">
            {standingsError ? (
              <>
                <p className="font-semibold text-gray-900">
                  The MAC standings did not load, so nothing can be projected right now.
                </p>
                <p className="mt-1">
                  The scenario builder needs a current standings table and the remaining
                  conference schedule.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void refetchStandings()}
                    className="min-h-10 rounded-lg bg-macgreen px-3 py-1.5 text-sm font-semibold text-white hover:bg-macgreenDark"
                  >
                    Try again
                  </button>
                  <Link
                    href="/standings"
                    className="inline-flex min-h-10 items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700"
                  >
                    Open Standings
                  </Link>
                </div>
              </>
            ) : (
              <>
                Standings are not available right now. The scenario builder needs a current MAC
                standings table and the remaining conference schedule.{" "}
                <Link href="/standings" className="font-semibold text-macgreenDark hover:underline">
                  Open Standings
                </Link>
              </>
            )}
          </div>
        </div>
      ) : scenarioError ? (
        <div className="px-4 pt-5">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950 shadow-sm">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Conference game results did not load.</p>
                <p className="mt-1">
                  The official tiebreakers and projected bracket need the complete conference
                  schedule and results. Nothing is projected without them.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void scenarioQuery.refetch()}
                    className="min-h-10 rounded-lg bg-macgreen px-3 py-1.5 text-sm font-semibold text-white hover:bg-macgreenDark"
                  >
                    Try again
                  </button>
                  <Link
                    href={`/standings?sport=${encodeURIComponent(selectedSport)}`}
                    className="inline-flex min-h-10 items-center rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold text-amber-950"
                  >
                    View MAC standings
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {officialRules && scenarioData && !scenarioData.verifiedAgainstStandings && (
            <section className="px-4 pt-4">
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  The provider's game results do not match the current MAC standings. Check the
                  review notes below before trusting a tiebreaker.
                </p>
              </div>
            </section>
          )}

          <section className="px-4 pt-5" aria-labelledby="picks-heading">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 id="picks-heading" className="text-xl font-bold text-macnavy">
                Remaining conference games
              </h2>
              {hasPicks && (
                <button
                  type="button"
                  onClick={resetPicks}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-macnavy"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset picks
                </button>
              )}
            </div>

            {showScenarioLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-24 w-full rounded-2xl" />
                <Skeleton className="h-24 w-full rounded-2xl" />
              </div>
            ) : displayGames.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm">
                {officialRules
                  ? `The MAC regular season is complete for ${sportName}. The table below shows the final order using the official tiebreakers.`
                  : `The MAC calendar lists no remaining conference games for ${sportName}. The table below shows the current conference standings only.`}
              </div>
            ) : (
              <>
                <p className="mb-3 text-sm text-gray-600">
                  Pick a winner for each {sportName} conference game below. Leave a game blank to
                  keep the current records for that game.
                </p>
                <div className="space-y-3">
                  {displayGames.slice(0, visibleCount).map((game) => {
                    const picked = validPicks[game.id];
                    const options = [
                      { id: game.awayTeamId, info: teamInfo(game.awayTeamId) },
                      { id: game.homeTeamId, info: teamInfo(game.homeTeamId) },
                    ];
                    const pickedOption = options.find((option) => option.id === picked);
                    const pickedName = pickedOption ? pickerTeamName(pickedOption.info) : null;
                    return (
                      <div
                        key={game.id}
                        className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                              Projected winner
                            </p>
                            <p className="text-xs text-gray-500">{formatWhen(game.date)}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                              pickedName
                                ? "bg-green-50 text-macgreenDark"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {pickedName ?? "No pick"}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {options.map(({ id, info }) => {
                            const selected = picked === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => pickWinner(game.id, id)}
                                className={`flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
                                  selected
                                    ? "border-macgreen bg-green-50 text-macnavy"
                                    : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                                    selected ? "border-macgreen" : "border-gray-300"
                                  }`}
                                >
                                  {selected && <span className="h-2 w-2 rounded-full bg-macgreen" />}
                                </span>
                                <LogoPlate size="sm" src={info.logo} teamName={info.name} />
                                <span className="min-w-0 break-words leading-tight">
                                  {pickerTeamName(info)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {visibleCount < displayGames.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                    className="mt-3 h-11 w-full rounded-xl border border-gray-200 bg-white text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50"
                  >
                    Show more games ({displayGames.length - visibleCount} left)
                  </button>
                )}
              </>
            )}
          </section>

          <section className="px-4 pt-6" aria-labelledby="projection-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="projection-heading" className="text-xl font-bold text-macnavy">
                {officialRules && evaluation?.remainingGames === 0 ? "Final order" : "Projected order"}
              </h2>
              <span className="text-xs font-medium text-gray-500">
                {hasPicks
                  ? `${pickedGames.length} pick${pickedGames.length === 1 ? "" : "s"}`
                  : "Current records"}
              </span>
            </div>

            {showScenarioLoading ? (
              <Skeleton className="h-64 w-full rounded-2xl" />
            ) : standingsRows.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm">
                No standings table is available for {sportName}.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                {projection.map((row) => {
                  const isFavorite = row.schoolId === favoriteSchoolId;
                  return (
                    <div
                      key={row.schoolId}
                      className={`flex items-start gap-2.5 border-b border-gray-100 px-3 py-3 last:border-b-0 ${
                        isFavorite ? "bg-green-50/70" : ""
                      }`}
                    >
                      <span className="w-9 shrink-0 pt-0.5 text-center text-xs font-bold text-gray-500">
                        {row.seedLabel}
                      </span>
                      <LogoPlate size="sm" src={row.logo} teamName={row.name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-macnavy">{row.name}</p>
                        <p className="text-xs text-gray-500">
                          {row.changed ? (
                            <>
                              {record(row.currentWins, row.currentLosses)} →{" "}
                              <span className="font-semibold text-macgreenDark">
                                {record(row.wins, row.losses)}
                              </span>
                            </>
                          ) : (
                            record(row.wins, row.losses)
                          )}
                          {row.tieNote ? ` · ${row.tieNote}` : ""}
                        </p>
                        {officialRules && row.qualificationLabel && (
                          <p
                            className={`mt-0.5 text-[11px] font-semibold ${
                              row.qualifies === true
                                ? "text-macgreenDark"
                                : row.qualifies === null || row.unresolvedTie
                                  ? "text-amber-700"
                                  : "text-gray-500"
                            }`}
                          >
                            {row.qualificationLabel}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 pt-0.5 text-sm font-bold tabular-nums text-macnavy">
                        {row.pctText}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-xs leading-5 text-gray-500">
              {officialRules
                ? "Seeds use conference winning percentage and the official MAC tiebreakers. A T marks a seed that is tied or unresolved. Unpicked games are not counted."
                : "Order is by conference win percentage. Teams level on percentage share a tie marker and are listed alphabetically; official MAC tiebreakers are not applied for this sport."}
            </p>
          </section>

          {officialRules && evaluation && evaluation.tieGroups.length > 0 && (
            <section className="px-4 pt-6" aria-labelledby="tiebreakers-heading">
              <h2 id="tiebreakers-heading" className="mb-1 text-xl font-bold text-macnavy">
                Tiebreaker outlook
              </h2>
              <p className="mb-3 text-xs leading-5 text-gray-500">
                The official MAC procedure applied to teams level on conference win percentage.
                Ties that need data the app does not have stay unresolved.
              </p>
              <div className="space-y-3">
                {evaluation.tieGroups.map((group, index) => {
                  const names = group.teamIds.map((id) => teamInfo(id).name).join(", ");
                  const seedRange =
                    group.seedStart === group.seedEnd
                      ? `No. ${group.seedStart}`
                      : `No. ${group.seedStart}–${group.seedEnd}`;
                  return (
                    <div
                      key={`${group.teamIds.join("-")}-${index}`}
                      className={`rounded-2xl border p-4 shadow-sm ${
                        group.resolved
                          ? "border-gray-200 bg-white"
                          : "border-amber-200 bg-amber-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-macnavy">{names}</p>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            group.resolved
                              ? "bg-green-50 text-macgreenDark"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {group.resolved ? "Resolved" : "Unresolved"} · {seedRange}
                        </span>
                      </div>
                      <p
                        className={`mt-1 text-[11px] font-semibold uppercase tracking-wide ${
                          group.resolved ? "text-gray-500" : "text-amber-800"
                        }`}
                      >
                        {group.step}
                      </p>
                      <p className="mt-2 text-xs leading-5 text-gray-700">{group.explanation}</p>
                      <a
                        href={group.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-macgreenDark underline underline-offset-2"
                      >
                        Official MAC tiebreaker
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {officialRules && evaluation?.bracket && (
            <section className="px-4 pt-6" aria-labelledby="bracket-heading">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="bracket-heading" className="text-xl font-bold text-macnavy">
                  {evaluation.remainingGames === 0 ? "Projected MAC Tournament bracket" : "Projected 2027 MAC Tournament bracket"}
                </h2>
                <a
                  href={officialRules.formatSource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-macgreenDark underline underline-offset-2"
                >
                  2027 format
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <p className="mb-3 text-xs leading-5 text-gray-500">
                Top eight teams qualify. Seeds 1 and 2 receive semifinal byes. Seeds 3 and 4 receive
                quarterfinal byes.
              </p>
              <div className="space-y-3">
                {[
                  { title: "First round · Wed, Mar 10", games: evaluation.bracket.firstRound },
                  { title: "Quarterfinals · Thu, Mar 11", games: evaluation.bracket.quarterfinals },
                  { title: "Semifinals · Fri, Mar 12", games: evaluation.bracket.semifinals },
                ].map((round) => (
                  <div
                    key={round.title}
                    className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                      {round.title}
                    </p>
                    <div className="mt-2 space-y-3">
                      {round.games.map((game) => (
                        <div key={game.label}>
                          <p className="text-xs font-bold text-macgreenDark">{game.label}</p>
                          <p className="text-sm font-semibold text-macnavy">
                            {bracketSideLabel(game.high)}
                          </p>
                          <p className="text-xs text-gray-500">vs</p>
                          <p className="text-sm font-semibold text-macnavy">
                            {bracketSideLabel(game.low)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Championship · Sat, Mar 13
                  </p>
                  <p className="mt-1 text-sm font-semibold text-macnavy">
                    {evaluation.bracket.championship.label}
                  </p>
                </div>
              </div>
            </section>
          )}

          {officialRules && evaluation?.championship && (
            <section className="px-4 pt-6" aria-labelledby="championship-heading">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="championship-heading" className="text-xl font-bold text-macnavy">
                  {evaluation.remainingGames === 0 ? "Final MAC Championship matchup" : "Projected MAC Championship matchup"}
                </h2>
                <a
                  href={officialRules.formatSource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-macgreenDark underline underline-offset-2"
                >
                  2026 championship
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  {evaluation.championship.label}
                </p>
                <p className="mt-2 text-base font-bold text-macnavy">
                  {bracketSideLabel(evaluation.championship.high)}
                </p>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">vs</p>
                <p className="text-base font-bold text-macnavy">
                  {bracketSideLabel(evaluation.championship.low)}
                </p>
                <p className="mt-2 text-xs leading-5 text-gray-500">
                  The top two teams in conference winning percentage play in the MAC Football
                  Championship Game at Ford Field.
                </p>
              </div>
            </section>
          )}

          {officialRules && scenarioData && (scenarioData.dataIssues.length > 0 || !scenarioData.verifiedAgainstStandings) && (
            <section className="px-4 pt-5">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
                <p className="font-semibold">Review notes</p>
                {!scenarioData.verifiedAgainstStandings && (
                  <ul className="mt-1 list-disc pl-4">
                    {scenarioData.verificationMismatches.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                {scenarioData.dataIssues.length > 0 && (
                  <ul className="mt-1 list-disc pl-4">
                    {scenarioData.dataIssues.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          <section className="px-4 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-macgreen px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-macgreenDark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2"
              >
                {copied === "done" ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copied === "done" ? "Copied my scenario" : "Copy my scenario"}
              </button>
              <button
                type="button"
                onClick={() => void handleShareLink()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2"
              >
                {linkCopied === "done" ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
                {linkCopied === "done" ? "Link copied" : "Copy scenario link"}
              </button>
              {standingsRows.some((row) => row.schoolId === favoriteSchoolId) && (
                <Link
                  href={`/standings?sport=${encodeURIComponent(selectedSport)}`}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50"
                >
                  Full {sportName} standings
                </Link>
              )}
            </div>
            {(copied === "error" || linkCopied === "error") && (
              <p className="mt-2 text-sm text-amber-700" role="status">
                Could not copy. Select the text in the projected order and copy it from your
                browser.
              </p>
            )}
            {hasPicks && (
              <p className="mt-3 text-xs leading-5 text-gray-500">
                Your picks are saved on this device for {sportName}. Use “Copy scenario link” to
                share this scenario.
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-gray-500">
              The scenario changes only in this browser. It is not saved to an account and does not
              change official standings.
            </p>
            {officialRules && (
              <div className="mt-4 space-y-1 rounded-2xl border border-gray-200 bg-white p-4 text-xs leading-5 text-gray-600 shadow-sm">
                <p className="font-semibold text-macnavy">Rules & sources</p>
                <a
                  href={officialRules.rulesSource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-1 font-semibold text-macgreenDark underline underline-offset-2"
                >
                  {officialRules.rulesSource.title}
                  <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                <p>{officialRules.rulesSource.note}</p>
                <a
                  href={officialRules.formatSource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-1 font-semibold text-macgreenDark underline underline-offset-2"
                >
                  {officialRules.formatSource.title}
                  <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                <p>{officialRules.formatSource.note}</p>
                {officialRules.clarificationSource && (
                  <>
                    <a
                      href={officialRules.clarificationSource.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-1 font-semibold text-macgreenDark underline underline-offset-2"
                    >
                      {officialRules.clarificationSource.title}
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    <p>{officialRules.clarificationSource.note}</p>
                  </>
                )}
                <a
                  href={officialRules.scheduleSource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-1 font-semibold text-macgreenDark underline underline-offset-2"
                >
                  {officialRules.scheduleSource.title}
                  <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                <p>{officialRules.scheduleSource.note}</p>
                <p>{officialRules.unresolvedNote}</p>
                {officialRules.calculationNotes.map((note) => (
                  <p key={note}>{note}</p>
                ))}
                <p>
                  Conference game results come from ESPN team schedules and are checked against
                  the current MAC standings.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function serializeRawPicks(picks: Record<string, string>): string {
  return Object.entries(picks)
    .map(([gameId, winnerId]) => `${gameId}:${winnerId}`)
    .join(",");
}
