import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Info, RotateCcw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { Game, StandingsEntry } from "@shared/schema";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useMacSchools } from "../hooks/useSchool";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { getAllStandings } from "../lib/api";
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

type ProjectedRow = {
  entry: StandingsEntry;
  name: string;
  logo: string;
  currentWins: number;
  currentLosses: number;
  wins: number;
  losses: number;
  pct: number;
  rank: number;
  tied: boolean;
};

const gameStart = (game: Game) =>
  new Date(game.scheduledTime || game.startTime || "").getTime();

function formatGameWhen(game: Game): string {
  const start = new Date(game.startTime || game.scheduledTime || "");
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

/**
 * #MSCnarios: a projection built from current MAC standings and remaining
 * conference games on the MAC calendar. It applies only conference win
 * percentage. Official MAC tiebreakers, brackets and qualification rules are
 * not in the data, so the page says so and marks level records as ties.
 */
export default function ScenariosPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const favoriteSchoolId = useFavoriteSchoolId();
  const querySport = new URLSearchParams(search).get("sport") ?? "";
  const { data: schools } = useMacSchools();
  const {
    data: calendarGames = [],
    isLoading: calendarLoading,
    dataUpdatedAt: calendarUpdatedAt,
  } = useMacCalendar();
  const {
    data: standings,
    isLoading: standingsLoading,
    dataUpdatedAt: standingsUpdatedAt,
  } = useQuery({
    queryKey: ["/api/sheets/standings"],
    queryFn: getAllStandings,
    staleTime: 5 * 60 * 1000,
  });

  const [picks, setPicks] = useState<Record<string, string>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [copied, setCopied] = useState<"idle" | "done" | "error">("idle");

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

  const upcomingConferenceGames = useMemo(() => {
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
            Number.isFinite(gameStart(game)) &&
            gameStart(game) >= now &&
            game.homeTeamId !== game.awayTeamId &&
            ids.has(game.homeTeamId) &&
            ids.has(game.awayTeamId),
        )
        .sort((a, b) => gameStart(a) - gameStart(b));
    }
    return result;
  }, [availableSports, calendarGames, standings]);

  // If the address has no sport, open the first sport with remaining conference
  // games (men's basketball in December), or the first table with data.
  const fallbackSport =
    availableSports.find((sportId) => (upcomingConferenceGames[sportId]?.length ?? 0) > 0) ??
    availableSports[0] ??
    "";
  const selectedSport = availableSports.includes(querySport) ? querySport : fallbackSport;
  const sportName = SPORT_NAMES[selectedSport] ?? selectedSport;

  const standingsRows = standings?.[selectedSport] ?? [];
  const conferenceGames = upcomingConferenceGames[selectedSport] ?? [];

  useEffect(() => {
    setPicks({});
    setVisibleCount(PAGE_SIZE);
    setCopied("idle");
  }, [selectedSport]);

  const teamInfo = (schoolId: string, fallbackName?: string) => {
    const school = schoolById.get(schoolId);
    if (school) return { name: school.name, logo: school.logoUrl };
    const name = fallbackName?.trim() || schoolId.replace(/^unknown-/, "").replace(/-/g, " ");
    return {
      name,
      logo: resolveExactTeamLogo(name) ?? resolveEspnTeamLogo(name) ?? "/ncaa-logo.png",
    };
  };

  const chooseSport = (sportId: string) => {
    setLocation(`/scenarios?sport=${encodeURIComponent(sportId)}`, { replace: true });
  };

  const pickWinner = (gameId: string, teamId: string) => {
    setCopied("idle");
    setPicks((current) => {
      if (current[gameId] === teamId) {
        const next = { ...current };
        delete next[gameId];
        return next;
      }
      return { ...current, [gameId]: teamId };
    });
  };

  const projection = useMemo<ProjectedRow[]>(() => {
    const records = new Map<string, { wins: number; losses: number }>();
    for (const entry of standingsRows) {
      records.set(entry.schoolId, {
        wins: entry.conference.wins,
        losses: entry.conference.losses,
      });
    }

    for (const game of conferenceGames) {
      const winner = picks[game.id];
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
      const info = teamInfo(entry.schoolId);
      return {
        entry,
        name: info.name,
        logo: info.logo,
        currentWins,
        currentLosses,
        wins: current.wins,
        losses: current.losses,
        pct: played > 0 ? current.wins / played : 0,
        rank: 1,
        tied: false,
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
      const same = unsorted.filter((other) => other.pct.toFixed(4) === row.pct.toFixed(4));
      row.tied = same.length > 1;
      row.rank = same.length > 1
        ? unsorted.findIndex((other) => other.pct.toFixed(4) === row.pct.toFixed(4)) + 1
        : index + 1;
    }
    return unsorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standingsRows, conferenceGames, picks, schoolById]);

  const pickedGames = conferenceGames.filter((game) => Boolean(picks[game.id]));
  const hasPicks = pickedGames.length > 0;
  const isLoading = standingsLoading || calendarLoading;
  const lastUpdated = Math.max(standingsUpdatedAt || 0, calendarUpdatedAt || 0) || null;

  const scenarioText = () => {
    const lines: string[] = [
      `#MSCnarios — ${sportName}`,
      "Projected order (conference win percentage only; official MAC tiebreakers not applied):",
    ];
    projection.forEach((row, index) => {
      const changed =
        row.wins !== row.currentWins || row.losses !== row.currentLosses
          ? ` (was ${record(row.currentWins, row.currentLosses)})`
          : "";
      lines.push(
        `${row.tied ? "T" : ""}${row.rank || index + 1}. ${row.name} — ${record(row.wins, row.losses)} (${pctLabel(row.pct)})${changed}${row.tied ? " [tied on win percentage]" : ""}`,
      );
    });
    lines.push("", "My picks:");
    if (pickedGames.length === 0) {
      lines.push("- No winners picked yet.");
    } else {
      for (const game of pickedGames) {
        const winner = picks[game.id];
        const loser = winner === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
        const winnerName = teamInfo(winner, winner === game.homeTeamId ? game.homeTeamName : game.awayTeamName).name;
        const loserName = teamInfo(loser, loser === game.homeTeamId ? game.homeTeamName : game.awayTeamName).name;
        lines.push(`- ${formatGameWhen(game)}: ${winnerName} over ${loserName}`);
      }
    }
    lines.push(
      "",
      "Based on current MAC standings and remaining conference games on the MAC calendar.",
      "Not official standings or tiebreaker calculations.",
    );
    return lines.join("\n");
  };

  const handleCopy = async () => {
    const ok = await copyText(scenarioText());
    setCopied(ok ? "done" : "error");
  };

  const showInitialLoading = isLoading && !standings && calendarGames.length === 0;

  return (
    <div className="pb-6 page-enter">
      <section className="px-4 pt-4">
        <div className="rounded-2xl bg-[#0d6b3c] px-4 py-5 text-white shadow-md">
          <h1 className="text-3xl font-black italic leading-none tracking-tight">#MSCnarios</h1>
          <p className="mt-2 text-base font-medium text-white/90">
            Build your championship scenario.
          </p>
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Interactive projection using current MAC standings and remaining conference games.
            Order uses conference win percentage only. Official MAC tiebreakers, tournament
            formats and qualification rules are not applied.
          </p>
        </div>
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
            Standings are not available right now. The scenario builder needs a current MAC
            standings table and the remaining conference schedule.{" "}
            <Link href="/standings" className="font-semibold text-macgreenDark hover:underline">
              Open Standings
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className="px-4 pt-5" aria-labelledby="picks-heading">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 id="picks-heading" className="text-xl font-bold text-macnavy">
                Remaining conference games
              </h2>
              {hasPicks && (
                <button
                  type="button"
                  onClick={() => setPicks({})}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-macnavy"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset picks
                </button>
              )}
            </div>

            {conferenceGames.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm">
                The MAC calendar lists no remaining conference games for {sportName}. The table
                below shows the current conference standings only.
              </div>
            ) : (
              <>
                <p className="mb-3 text-sm text-gray-600">
                  Pick a winner for each {sportName} conference game below. Leave a game blank to
                  keep the current records for that game.
                </p>
                <div className="space-y-3">
                  {conferenceGames.slice(0, visibleCount).map((game) => {
                    const away = resolveGameTeam(game, "away");
                    const home = resolveGameTeam(game, "home");
                    const picked = picks[game.id];
                    const pickedName =
                      picked === game.homeTeamId
                        ? home.name
                        : picked === game.awayTeamId
                          ? away.name
                          : null;
                    const options = [
                      { id: game.awayTeamId, team: away },
                      { id: game.homeTeamId, team: home },
                    ];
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
                            <p className="text-xs text-gray-500">{formatGameWhen(game)}</p>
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
                          {options.map(({ id, team }) => {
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
                                <img src={team.logo} alt="" className="h-6 w-6 shrink-0 object-contain" />
                                <span className="min-w-0 leading-tight">{team.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {visibleCount < conferenceGames.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                    className="mt-3 h-11 w-full rounded-xl border border-gray-200 bg-white text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50"
                  >
                    Show more games ({conferenceGames.length - visibleCount} left)
                  </button>
                )}
              </>
            )}
          </section>

          <section className="px-4 pt-6" aria-labelledby="projection-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="projection-heading" className="text-xl font-bold text-macnavy">
                Projected order
              </h2>
              <span className="text-xs font-medium text-gray-500">
                {hasPicks ? `${pickedGames.length} pick${pickedGames.length === 1 ? "" : "s"}` : "Current standings"}
              </span>
            </div>

            {standingsRows.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm">
                No standings table is available for {sportName}.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                {projection.map((row) => {
                  const isFavorite = row.entry.schoolId === favoriteSchoolId;
                  const changed =
                    row.wins !== row.currentWins || row.losses !== row.currentLosses;
                  return (
                    <div
                      key={row.entry.schoolId}
                      className={`flex items-center gap-2.5 border-b border-gray-100 px-3 py-3 last:border-b-0 ${
                        isFavorite ? "bg-green-50/70" : ""
                      }`}
                    >
                      <span className="w-7 shrink-0 text-center text-xs font-bold text-gray-500">
                        {row.tied ? "T" : row.rank}
                      </span>
                      <img src={row.logo} alt="" className="h-7 w-7 shrink-0 object-contain" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-macnavy">{row.name}</p>
                        <p className="text-xs text-gray-500">
                          {changed ? (
                            <>
                              {record(row.currentWins, row.currentLosses)} →{" "}
                              <span className="font-semibold text-macgreenDark">
                                {record(row.wins, row.losses)}
                              </span>
                            </>
                          ) : (
                            record(row.wins, row.losses)
                          )}
                          {row.tied ? " · tie on win percentage" : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-bold tabular-nums text-macnavy">
                        {pctLabel(row.pct)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-xs leading-5 text-gray-500">
              Order is by conference win percentage. Teams level on percentage share a tie marker
              and are listed alphabetically; official MAC tiebreakers are not applied.
            </p>
          </section>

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
              {standingsRows.some((row) => row.schoolId === favoriteSchoolId) && (
                <Link
                  href={`/standings?sport=${encodeURIComponent(selectedSport)}`}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50"
                >
                  Full {sportName} standings
                </Link>
              )}
            </div>
            {copied === "error" && (
              <p className="mt-2 text-sm text-amber-700" role="status">
                Could not copy the scenario. Select the text in the projected order and copy it
                from your browser.
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-gray-500">
              The scenario changes only in this browser tab. It is not saved and does not change
              official standings.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
