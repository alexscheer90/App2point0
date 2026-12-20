import { useMemo, useState } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import SportSelector from "../components/SportSelector";
import ScoreListRow from "../components/ScoreListRow";
import LockScreenScoreCard from "../components/LockScreenScoreCard";
import UpdatedAt from "../components/UpdatedAt";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useEspnRecentScores, localDateKey } from "../hooks/useEspnDailyScores";
import { usePinnedGame } from "../hooks/usePinnedGame";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { gameMatchesFollowing, gameMatchesSports } from "../lib/sportMatch";
import { getMacSchoolsForSport } from "../utils/macSchoolFilters";
import { Game } from "@shared/schema";

const PAGE_SIZE = 20;
const RECENT_DAYS = 8;
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type ScoreTab = "upcoming" | "results" | "calendar";
type ListTab = "upcoming" | "results";

const TAB_CLASS =
  "h-12 rounded-none border-b-[3px] border-transparent bg-transparent px-2 text-[15px] font-semibold text-gray-500 shadow-none transition-colors hover:text-gray-700 data-[state=active]:border-macnavy data-[state=active]:bg-transparent data-[state=active]:text-macnavy data-[state=active]:shadow-none";

const FILTER_CLASS =
  "h-12 rounded-xl border-transparent bg-[#ECEEF0] px-3 text-sm font-medium text-gray-700 focus:border-transparent focus:bg-[#ECEEF0] focus:ring-2 focus:ring-macnavy/20 focus:ring-offset-0";

const normalizeTeam = (value?: string) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const teamsMatch = (a?: string, b?: string) => {
  const left = normalizeTeam(a);
  const right = normalizeTeam(b);
  if (!left || !right) return false;
  // Ohio and Ohio State are different schools, though one name starts the other.
  if (
    (left === "ohio" && right.startsWith("ohiostate")) ||
    (right === "ohio" && left.startsWith("ohiostate"))
  ) {
    return false;
  }
  if (left.includes(right) || right.includes(left)) return true;
  // Two long spellings of one name, e.g. "iuindy" and "iuindianapolisjaguars".
  let shared = 0;
  while (shared < left.length && shared < right.length && left[shared] === right[shared]) {
    shared += 1;
  }
  return shared >= 5;
};

const sameSport = (a?: string, b?: string) => {
  if (!a || !b) return true;
  return a === b || a.includes(b) || b.includes(a);
};

const gameStartTime = (game: Game) => {
  const time = new Date(game.scheduledTime || game.startTime || "").getTime();
  return Number.isFinite(time) ? time : 0;
};

const dayKey = (day: Date) => format(day, "yyyy-MM-dd");
const gameDayKey = (game: Game) => {
  const time = gameStartTime(game);
  return time ? format(new Date(time), "yyyy-MM-dd") : "";
};

/** Does a provider game describe the same matchup on the same day? */
function providerMatchesCalendar(game: Game, candidate: Game): boolean {
  if (!sameSport(game.sportId, candidate.sportId)) return false;

  const gameTime = gameStartTime(game);
  const candidateTime = gameStartTime(candidate);
  if (gameTime && candidateTime && Math.abs(gameTime - candidateTime) > 30 * 60 * 60 * 1000) {
    return false;
  }

  const gameHome = game.homeTeamName ?? game.homeTeam;
  const gameAway = game.awayTeamName ?? game.awayTeam;
  const candidateHome = candidate.homeTeamName ?? candidate.homeTeam;
  const candidateAway = candidate.awayTeamName ?? candidate.awayTeam;

  return (
    (teamsMatch(gameHome, candidateHome) && teamsMatch(gameAway, candidateAway)) ||
    (teamsMatch(gameHome, candidateAway) && teamsMatch(gameAway, candidateHome))
  );
}

/** Copy real status, score and logo data from the score feed onto a calendar game. */
function applyProviderData(game: Game, provider: Game | undefined): Game {
  if (!provider) return game;

  const gameHome = game.homeTeamName ?? game.homeTeam;
  const swapped = Boolean(gameHome && !teamsMatch(gameHome, provider.homeTeamName ?? provider.homeTeam));
  const providerHasScore = provider.status === "live" || provider.status === "final";

  const homeTeamScore = providerHasScore
    ? (swapped ? provider.awayTeamScore : provider.homeTeamScore) ?? game.homeTeamScore
    : game.homeTeamScore;
  const awayTeamScore = providerHasScore
    ? (swapped ? provider.homeTeamScore : provider.awayTeamScore) ?? game.awayTeamScore
    : game.awayTeamScore;

  // A live football scoreboard names the team with the ball. Flip the side
  // when the provider lists the two teams in the other order.
  const football = (game.sportId || provider.sportId || "").toLowerCase().includes("football");
  const providerPossession =
    provider.status === "live" && (provider.possession === "home" || provider.possession === "away")
      ? swapped
        ? provider.possession === "home"
          ? "away"
          : "home"
        : provider.possession
      : null;

  return {
    ...game,
    status: provider.status ?? game.status,
    homeTeamScore,
    awayTeamScore,
    homeScore: homeTeamScore,
    awayScore: awayTeamScore,
    clock: provider.clock ?? game.clock,
    period: provider.period ?? game.period,
    periodDetail: provider.periodDetail ?? game.periodDetail,
    situation: provider.situation ?? game.situation,
    possession: football ? providerPossession : null,
    homeTeamLogo: swapped
      ? provider.awayTeamLogo ?? game.homeTeamLogo
      : provider.homeTeamLogo ?? game.homeTeamLogo,
    awayTeamLogo: swapped
      ? provider.homeTeamLogo ?? game.awayTeamLogo
      : provider.awayTeamLogo ?? game.awayTeamLogo,
    homeTeamSchoolName: swapped
      ? provider.awayTeamSchoolName ?? game.homeTeamSchoolName
      : provider.homeTeamSchoolName ?? game.homeTeamSchoolName,
    awayTeamSchoolName: swapped
      ? provider.homeTeamSchoolName ?? game.awayTeamSchoolName
      : provider.awayTeamSchoolName ?? game.awayTeamSchoolName,
    links: { ...provider.links, ...game.links },
  };
}

const LoadingRows = () => (
  <div className="space-y-4 px-4 py-5">
    {[0, 1, 2, 3].map((row) => (
      <div key={row}>
        <Skeleton className="mb-2 h-3 w-32" />
        <Skeleton className="mb-2 h-4 w-40" />
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-44" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-3 shrink-0" />
            <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-36" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

function EmptyState({
  tab,
  filterOn,
  hasFilters,
}: {
  tab: ListTab;
  filterOn: boolean;
  hasFilters: boolean;
}) {
  const heading = filterOn
    ? "No #MACtion for your teams"
    : hasFilters
      ? tab === "upcoming"
        ? "No upcoming games match"
        : "No recent results match"
      : tab === "upcoming"
        ? "No upcoming games"
        : "No recent results";
  const message = filterOn
    ? hasFilters
      ? "Try another sport or team, or change your teams in Settings."
      : "Change your teams in Settings to see every game."
    : hasFilters
      ? "Try another sport or team."
      : tab === "upcoming"
        ? "Check back soon for the next MAC matchups."
        : "Check the Upcoming tab for the next games.";

  return (
    <div className="relative mx-4 my-4 flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl bg-gray-50 px-6 py-10 text-center">
      <div className="absolute inset-0 flex items-center justify-center opacity-20" aria-hidden="true">
        <img src="/mac-logo.png" alt="" className="max-h-[200px] max-w-[200px] object-contain" />
      </div>
      <div className="relative z-10">
        <h2 className="mb-2 text-xl font-bold text-macnavy">{heading}</h2>
        <p className="text-base font-medium text-macgreenDark">{message}</p>
      </div>
    </div>
  );
}

const ScoresPage = () => {
  const [selectedSport, setSelectedSport] = useState<string>("all");
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [chosenTab, setChosenTab] = useState<ScoreTab | null>(null);
  const [upcomingLimit, setUpcomingLimit] = useState(PAGE_SIZE);
  const [resultsLimit, setResultsLimit] = useState(PAGE_SIZE);
  const [currentMonth, setCurrentMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(() => new Date());

  // One switch, shared by Scores, Standings and News.
  const { filterOn, schools: followedSchools, sports: followedSports } = useFollowing();
  const favoriteSchoolId = useFavoriteSchoolId();
  // A pinned game keeps its live score at the top of the page.
  const { pinnedGameId, unpin } = usePinnedGame();
  // Games in progress refresh from the server's scoreboard watch, not a timer.
  useLiveBoardScores();

  // The MAC calendar carries the schedule and the games with no score feed.
  const {
    data: calendarGames,
    isLoading: calendarLoading,
    dataUpdatedAt: calendarUpdatedAt,
  } = useMacCalendar();

  const teamOptions = useMemo(() => getMacSchoolsForSport(selectedSport), [selectedSport]);
  const hasFilters = selectedSport !== "all" || selectedTeam !== "all";

  const matchesSelectedSport = (game: Game) =>
    selectedSport === "all" || gameMatchesSports(game, [selectedSport]);
  const selectedSchool = teamOptions.find((school) => school.id === selectedTeam);
  const matchesSelectedTeam = (game: Game) => {
    if (selectedTeam === "all") return true;
    const selectedKey = normalizeTeam(selectedTeam);
    // Calendar games often carry ids like "unknown-lock-haven" for schools
    // outside the feed's short list, so compare the cleaned ids as well.
    const teamIds = [game.homeTeamId, game.awayTeamId].map((id) =>
      normalizeTeam(id?.replace(/^unknown-/, "")),
    );
    if (teamIds.includes(selectedKey)) return true;
    if (!selectedSchool) return false;
    const teamNames = [game.homeTeamName ?? game.homeTeam, game.awayTeamName ?? game.awayTeam];
    return teamNames.some((name) => Boolean(name && teamsMatch(name, selectedSchool.name)));
  };
  const matchesFollowing = (game: Game) =>
    !filterOn || gameMatchesFollowing(game, followedSchools, followedSports);

  // The score feeds carry real team logos, but only for the dates we ask
  // about. Ask for the dates of the upcoming games the list shows, plus the
  // day picked in the Calendar tab, so those games get their logos too.
  const upcomingDateKeys = useMemo(() => {
    const today = localDateKey();
    const keys = (calendarGames ?? [])
      .filter(matchesSelectedSport)
      .filter(matchesSelectedTeam)
      .filter(matchesFollowing)
      .filter((game) => game.status === "scheduled")
      .sort((a, b) => gameStartTime(a) - gameStartTime(b))
      .slice(0, upcomingLimit)
      .map((game) => {
        const time = gameStartTime(game);
        return time ? localDateKey(new Date(time)) : "";
      })
      .filter((key) => key && key > today);
    if (selectedDay) keys.push(localDateKey(selectedDay));
    return Array.from(new Set(keys));
  }, [
    calendarGames,
    selectedSport,
    selectedTeam,
    selectedSchool,
    filterOn,
    followedSchools,
    followedSports,
    upcomingLimit,
    selectedDay,
  ]);

  // Recent finals, live games and the upcoming games from the score feeds.
  const {
    games: scoreGames,
    isLoading: scoresLoading,
    updatedAt: scoresUpdatedAt,
  } = useEspnRecentScores(selectedSport, RECENT_DAYS, upcomingDateKeys);
  const scoresCheckedAt = Math.max(
    scoresUpdatedAt ? Date.parse(scoresUpdatedAt) : 0,
    calendarUpdatedAt || 0,
  );

  const { allGames, liveGames, upcomingGames, resultGames } = useMemo(() => {
    const providers = scoreGames.filter(matchesSelectedSport);
    const calendar = (calendarGames ?? []).filter(matchesSelectedSport);

    const usedProviderIds = new Set<string>();
    const mergedCalendar = calendar.map((game) => {
      const provider = providers.find((candidate) => providerMatchesCalendar(game, candidate));
      if (provider) usedProviderIds.add(provider.id);
      return applyProviderData(game, provider);
    });
    const unmatchedProviders = providers.filter((game) => !usedProviderIds.has(game.id));

    const games = [...mergedCalendar, ...unmatchedProviders]
      .filter(matchesSelectedTeam)
      .filter(matchesFollowing);

    return {
      allGames: games,
      liveGames: games
        .filter((game) => game.status === "live")
        .sort((a, b) => gameStartTime(a) - gameStartTime(b)),
      upcomingGames: games
        .filter((game) => game.status === "scheduled")
        .sort((a, b) => gameStartTime(a) - gameStartTime(b)),
      resultGames: games
        .filter((game) => game.status === "final")
        .sort((a, b) => gameStartTime(b) - gameStartTime(a)),
    };
  }, [
    calendarGames,
    scoreGames,
    selectedSport,
    selectedTeam,
    teamOptions,
    filterOn,
    followedSchools,
    followedSports,
  ]);

  const gamesByDay = useMemo(() => {
    const grouped: Record<string, Game[]> = {};
    allGames.forEach((game) => {
      const key = gameDayKey(game);
      if (!key) return;
      (grouped[key] ??= []).push(game);
    });
    Object.values(grouped).forEach((games) => {
      games.sort((a, b) => gameStartTime(a) - gameStartTime(b));
    });
    return grouped;
  }, [allGames]);

  const calendarDays = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(currentMonth)),
        end: endOfWeek(endOfMonth(currentMonth)),
      }),
    [currentMonth],
  );

  const isLoading = calendarLoading || scoresLoading;
  const activeTab: ScoreTab = chosenTab ?? (liveGames.length > 0 ? "results" : "upcoming");

  const shownUpcoming = upcomingGames.slice(0, upcomingLimit);
  const shownResults = resultGames.slice(0, resultsLimit);
  const moreUpcoming = upcomingGames.length - shownUpcoming.length;
  const moreResults = resultGames.length - shownResults.length;

  const selectedDayGames = selectedDay ? gamesByDay[dayKey(selectedDay)] ?? [] : [];
  const emptyDayMessage =
    filterOn || hasFilters ? "No games match these filters on this day." : "No games on this day.";

  const resetLimits = () => {
    setUpcomingLimit(PAGE_SIZE);
    setResultsLimit(PAGE_SIZE);
  };

  const handleChangeSport = (sportId: string) => {
    // Keep the tab the reader is on; only the default (no choice yet) can move.
    if (chosenTab === null) setChosenTab(activeTab);
    setSelectedSport(sportId);
    if (selectedTeam !== "all" && !getMacSchoolsForSport(sportId).some((school) => school.id === selectedTeam)) {
      setSelectedTeam("all");
    }
    resetLimits();
  };

  const handleChangeTeam = (teamId: string) => {
    if (chosenTab === null) setChosenTab(activeTab);
    setSelectedTeam(teamId);
    resetLimits();
  };

  const changeMonth = (delta: number) => {
    setCurrentMonth((month) => addMonths(month, delta));
    setSelectedDay(null);
  };

  const selectDay = (day: Date) => {
    setSelectedDay(day);
    if (!isSameMonth(day, currentMonth)) {
      setCurrentMonth(startOfMonth(day));
    }
  };

  return (
    <div className="pb-2">
      <Tabs value={activeTab} onValueChange={(value) => setChosenTab(value as ScoreTab)}>
        <TabsList className="grid h-auto w-full grid-cols-3 items-stretch gap-0 rounded-none border-b border-gray-200 bg-white p-0">
          <TabsTrigger value="upcoming" className={TAB_CLASS}>
            Upcoming
          </TabsTrigger>
          <TabsTrigger
            value="results"
            aria-label={liveGames.length > 0 ? "Results, live games in progress" : undefined}
            className={TAB_CLASS}
          >
            <span className="inline-flex items-center gap-1.5">
              Results
              {liveGames.length > 0 && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
              )}
            </span>
          </TabsTrigger>
          <TabsTrigger value="calendar" className={TAB_CLASS}>
            Calendar
          </TabsTrigger>
        </TabsList>

        <div className="grid grid-cols-2 gap-2 px-4 pb-2 pt-4">
          <div className="min-w-0">
            <SportSelector
              selectedSport={selectedSport}
              onChange={handleChangeSport}
              showAllOption={true}
              triggerClassName={FILTER_CLASS}
            />
          </div>
          <Select value={selectedTeam} onValueChange={handleChangeTeam}>
            <SelectTrigger aria-label="Team" className={FILTER_CLASS}>
              <SelectValue placeholder="All Teams" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Teams</SelectItem>
              {teamOptions.map((school) => (
                <SelectItem key={school.id} value={school.id}>
                  {school.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {scoresCheckedAt > 0 && (
          <div className="px-4 pt-2">
            <UpdatedAt timestamp={scoresCheckedAt} label="Scores checked" />
          </div>
        )}

        {pinnedGameId && (
          <div className="px-4 pt-3">
            <LockScreenScoreCard gameId={pinnedGameId} onUnpin={() => unpin()} />
          </div>
        )}

        <TabsContent value="upcoming" className="mt-0 focus-visible:outline-none">
          {isLoading ? (
            <LoadingRows />
          ) : shownUpcoming.length === 0 ? (
            <EmptyState tab="upcoming" filterOn={filterOn} hasFilters={hasFilters} />
          ) : (
            <div className="px-4 pt-1">
              {shownUpcoming.map((game) => (
                <ScoreListRow key={game.id} game={game} />
              ))}
              {moreUpcoming > 0 && (
                <Button
                  variant="outline"
                  className="mb-4 mt-2 h-11 w-full rounded-xl border-gray-200 text-sm font-semibold text-macnavy"
                  onClick={() => setUpcomingLimit((limit) => limit + PAGE_SIZE)}
                >
                  Show more games
                </Button>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="results" className="mt-0 focus-visible:outline-none">
          {isLoading ? (
            <LoadingRows />
          ) : liveGames.length === 0 && shownResults.length === 0 ? (
            <EmptyState tab="results" filterOn={filterOn} hasFilters={hasFilters} />
          ) : (
            <div className="px-4 pt-1">
              {liveGames.map((game) => (
                <ScoreListRow key={game.id} game={game} />
              ))}
              {shownResults.map((game) => (
                <ScoreListRow key={game.id} game={game} />
              ))}
              {moreResults > 0 && (
                <Button
                  variant="outline"
                  className="mb-4 mt-2 h-11 w-full rounded-xl border-gray-200 text-sm font-semibold text-macnavy"
                  onClick={() => setResultsLimit((limit) => limit + PAGE_SIZE)}
                >
                  Show more results
                </Button>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="calendar" className="mt-0 focus-visible:outline-none">
          {isLoading ? (
            <LoadingRows />
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2 px-4 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1 rounded-xl border-gray-200 px-2.5 text-xs font-semibold text-macnavy"
                  onClick={() => changeMonth(-1)}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                  Prev
                </Button>
                <h2 className="text-center text-[15px] font-bold text-macnavy">
                  {format(currentMonth, "MMMM yyyy")}
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1 rounded-xl border-gray-200 px-2.5 text-xs font-semibold text-macnavy"
                  onClick={() => changeMonth(1)}
                  aria-label="Next month"
                >
                  Next
                  <ChevronRight size={15} aria-hidden="true" />
                </Button>
              </div>

              <div
                className="mt-3 grid grid-cols-7 px-4 text-center text-[11px] font-semibold uppercase tracking-wide text-gray-400"
                aria-hidden="true"
              >
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label}>{label}</div>
                ))}
              </div>

              <div className="mt-1 grid grid-cols-7 gap-1 px-4">
                {calendarDays.map((day) => {
                  const key = dayKey(day);
                  const games = gamesByDay[key] ?? [];
                  const outsideMonth = !isSameMonth(day, currentMonth);
                  const selected = selectedDay ? isSameDay(day, selectedDay) : false;
                  const today = isToday(day);
                  const hasFavoriteGame = Boolean(
                    favoriteSchoolId &&
                      games.some(
                        (game) =>
                          game.homeTeamId === favoriteSchoolId || game.awayTeamId === favoriteSchoolId,
                      ),
                  );

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectDay(day)}
                      aria-pressed={selected}
                      aria-label={`${format(day, "EEEE, MMMM d, yyyy")}${
                        games.length > 0
                          ? `, ${games.length} ${games.length === 1 ? "game" : "games"}`
                          : ", no games"
                      }`}
                      className={cn(
                        "relative flex h-11 flex-col items-center justify-center rounded-xl text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25",
                        selected
                          ? "bg-macnavy font-bold text-white"
                          : outsideMonth
                            ? "text-gray-300 hover:bg-gray-50"
                            : "text-gray-800 hover:bg-gray-100",
                        today && !selected && "font-bold text-macnavy ring-1 ring-inset ring-macnavy/30",
                      )}
                    >
                      <span>{format(day, "d")}</span>
                      {games.length > 0 && (
                        <span
                          className={cn(
                            "absolute bottom-1 h-1.5 w-1.5 rounded-full",
                            selected
                              ? "bg-white"
                              : hasFavoriteGame
                                ? "bg-macgreenDark"
                                : outsideMonth
                                  ? "bg-gray-300"
                                  : "bg-macnavy/35",
                          )}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 border-t border-gray-100 px-4 pt-3">
                {selectedDay ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold text-macnavy">
                        {isToday(selectedDay) ? "Today" : format(selectedDay, "EEEE")}
                        <span className="font-medium text-gray-500">
                          , {format(selectedDay, "MMMM d")}
                        </span>
                      </h3>
                      <span className="shrink-0 text-xs font-medium text-gray-500">
                        {selectedDayGames.length}{" "}
                        {selectedDayGames.length === 1 ? "game" : "games"}
                      </span>
                    </div>
                    {selectedDayGames.length === 0 ? (
                      <p className="py-6 text-center text-sm text-gray-500">{emptyDayMessage}</p>
                    ) : (
                      <div>
                        {selectedDayGames.map((game) => (
                          <ScoreListRow key={game.id} game={game} />
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="py-4 text-center text-sm text-gray-500">
                    Tap a day to see its games.
                  </p>
                )}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default ScoresPage;
