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
import PageHero from "../components/PageHero";
import SportSelector from "../components/SportSelector";
import ScoreListRow from "../components/ScoreListRow";
import UpdatedAt from "../components/UpdatedAt";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useEspnRecentScores, localDateKey } from "../hooks/useEspnDailyScores";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { favoriteFirstGames } from "../lib/favoritePriority";
import { gameMatchesFollowing, gameMatchesSports } from "../lib/sportMatch";
import { getMacSchoolsForSport } from "../utils/macSchoolFilters";
import { Game } from "@shared/schema";
import { teamsLikelySame } from "@shared/gameMatching";
import { isAbnormalStatus } from "../lib/liveMoments";
import { mergeProviderData } from "../lib/providerScores";

const PAGE_SIZE = 20;
const RECENT_DAYS = 8;
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type ScoreTab = "upcoming" | "results" | "calendar";
type ListTab = "upcoming" | "results";

const TAB_CLASS = "gd-tab";

const FILTER_CLASS = "gd-filter px-3";

const normalizeTeam = (value?: string) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const gameStartTime = (game: Game) => {
  const time = new Date(game.scheduledTime || game.startTime || "").getTime();
  return Number.isFinite(time) ? time : 0;
};

const dayKey = (day: Date) => format(day, "yyyy-MM-dd");
const gameDayKey = (game: Game) => {
  const time = gameStartTime(game);
  return time ? format(new Date(time), "yyyy-MM-dd") : "";
};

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
  feedUnavailable = false,
  unavailableMessage,
}: {
  tab: ListTab;
  filterOn: boolean;
  hasFilters: boolean;
  feedUnavailable?: boolean;
  unavailableMessage?: string;
}) {
  if (feedUnavailable) {
    return (
      <div className="relative mx-4 my-4 flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-amber-200 bg-amber-50 px-6 py-10 text-center">
        <div className="relative z-10">
          <h2 className="mb-2 text-xl font-bold text-macnavy">
            {tab === "upcoming" ? "Schedule unavailable" : "Scores unavailable"}
          </h2>
          <p className="text-sm font-medium text-amber-900">
            {unavailableMessage ??
              "A data feed did not answer. This is not an empty schedule. The app will try again shortly."}
          </p>
        </div>
      </div>
    );
  }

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
          <div className="relative mx-4 my-4 flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white px-6 py-10 text-center">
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
  // Games in progress refresh from the server's scoreboard watch, not a timer.
  useLiveBoardScores();

  // The MAC calendar carries the schedule and the games with no score feed.
  const {
    data: calendarGames,
    isLoading: calendarLoading,
    updatedAt: calendarUpdatedAt,
    stale: calendarStale,
    unavailable: calendarUnavailable,
    refreshCalendar,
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
    // Use the shared team-name rule, so the team filter matches the same way
    // as scores, GameDetails and school profiles.
    return teamNames.some((name) =>
      Boolean(name && teamsLikelySame("", name, "", selectedSchool.name)),
    );
  };
  const matchesFollowing = (game: Game) =>
    !filterOn || gameMatchesFollowing(game, followedSchools, followedSports);

  // The score feeds carry real team logos, but only for the dates we ask
  // about. Ask for the dates of the upcoming games the list shows, plus the
  // day picked in the Calendar tab, so those games get their logos too.
  const upcomingDateKeys = useMemo(() => {
    const today = localDateKey();
    const upcoming = (calendarGames ?? [])
      .filter(matchesSelectedSport)
      .filter(matchesSelectedTeam)
      .filter(matchesFollowing)
      .filter((game) => game.status === "scheduled")
      .filter((game) => {
        const time = gameStartTime(game);
        return time === 0 || time >= Date.now();
      });
    const keys = favoriteFirstGames(upcoming, favoriteSchoolId, (a, b) => gameStartTime(a) - gameStartTime(b))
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
    favoriteSchoolId,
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
    stale: scoresStale,
    unavailable: scoresUnavailable,
    refetch: refetchScores,
  } = useEspnRecentScores(selectedSport, RECENT_DAYS, upcomingDateKeys);
  const scoresCheckedAt = scoresUpdatedAt ? Date.parse(scoresUpdatedAt) : 0;
  const scheduleCheckedAt = calendarUpdatedAt ? Date.parse(calendarUpdatedAt) : 0;

  const { allGames, liveGames, upcomingGames, resultGames } = useMemo(() => {
    const providers = scoreGames.filter(matchesSelectedSport);
    const calendar = (calendarGames ?? []).filter(matchesSelectedSport);
    const games = mergeProviderData(calendar, providers)
      .filter(matchesSelectedTeam)
      .filter(matchesFollowing);
    const now = Date.now();

    const upcomingGames = favoriteFirstGames(
      games
        .filter((game) => game.status === "scheduled")
        .filter((game) => {
          const time = gameStartTime(game);
          return time === 0 || time >= now;
        }),
      favoriteSchoolId,
      (a, b) => gameStartTime(a) - gameStartTime(b),
    );

    // Results include verified finals, live games, schedule changes and games
    // whose start time passed without a verified status. A passed start time
    // never becomes a final score on its own.
    const resultGames = favoriteFirstGames(
      games.filter(
        (game) =>
          game.status === "final" ||
          isAbnormalStatus(game.status) ||
          (game.status === "scheduled" &&
            gameStartTime(game) > 0 &&
            gameStartTime(game) < now &&
            now - gameStartTime(game) <= 36 * 60 * 60 * 1000),
      ),
      favoriteSchoolId,
      (a, b) => gameStartTime(b) - gameStartTime(a),
    );

    return {
      allGames: games,
      liveGames: favoriteFirstGames(
        games.filter((game) => game.status === "live"),
        favoriteSchoolId,
        (a, b) => gameStartTime(a) - gameStartTime(b),
      ),
      upcomingGames,
      resultGames,
    };
  }, [
    calendarGames,
    scoreGames,
    selectedSport,
    selectedTeam,
    teamOptions,
    favoriteSchoolId,
    filterOn,
    followedSchools,
    followedSports,
  ]);

  // Postponed, cancelled, delayed and suspended games stay visible at the top
  // of Scores as schedule changes. They are never counted as live or final.
  const scheduleChanges = useMemo(
    () =>
      allGames
        .filter((game) => isAbnormalStatus(game.status))
        .slice()
        .sort((a, b) => gameStartTime(a) - gameStartTime(b)),
    [allGames],
  );

  const gamesByDay = useMemo(() => {
    const grouped: Record<string, Game[]> = {};
    allGames.forEach((game) => {
      const key = gameDayKey(game);
      if (!key) return;
      (grouped[key] ??= []).push(game);
    });
    Object.keys(grouped).forEach((key) => {
      grouped[key] = favoriteFirstGames(
        grouped[key],
        favoriteSchoolId,
        (a, b) => gameStartTime(a) - gameStartTime(b),
      );
    });
    return grouped;
  }, [allGames, favoriteSchoolId]);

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

  const dataNotice =
    !isLoading && (scoresStale || scoresUnavailable || calendarStale || calendarUnavailable)
      ? scoresUnavailable && calendarUnavailable
        ? "The score and schedule feeds are unavailable right now. Showing the last verified data, if one is saved."
        : scoresUnavailable
          ? "The score feed is unavailable right now. Showing the last verified scores and schedule."
          : calendarUnavailable
            ? "The schedule feed is unavailable right now. Showing the last verified schedule."
            : "Some data feeds did not answer. Showing the last verified data."
      : null;
  const upcomingUnavailable =
    !isLoading &&
    calendarUnavailable &&
    (calendarGames?.length ?? 0) === 0 &&
    shownUpcoming.length === 0;
  const resultsUnavailable =
    !isLoading &&
    scoresUnavailable &&
    scoreGames.length === 0 &&
    liveGames.length === 0 &&
    shownResults.length === 0;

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
    <div className="pb-6">
      <PageHero
        kicker="Scores & schedule"
        title="Scores"
        watermark="SCORES"
      />
      {scheduleChanges.length > 0 && (
        <section className="px-4 pt-4" aria-labelledby="schedule-changes-heading">
          <h2 id="schedule-changes-heading" className="mb-2 text-base font-bold text-macnavy">
            Schedule changes
          </h2>
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-2">
            {scheduleChanges.map((game) => (
              <ScoreListRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
            ))}
          </div>
        </section>
      )}
      <Tabs value={activeTab} onValueChange={(value) => setChosenTab(value as ScoreTab)}>
        <TabsList className="gd-tabs-list">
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

        {(scoresCheckedAt > 0 || scheduleCheckedAt > 0) && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-4 pt-2">
            {scoresCheckedAt > 0 && <UpdatedAt timestamp={scoresCheckedAt} label="Scores updated" />}
            {scheduleCheckedAt > 0 && (
              <UpdatedAt timestamp={scheduleCheckedAt} label="Schedule updated" />
            )}
          </div>
        )}

        {dataNotice && (
          <div className="px-4 pt-2">
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2"
              role="status"
            >
              <p className="text-xs font-medium text-amber-900">{dataNotice}</p>
              <button
                type="button"
                onClick={() => {
                  void refreshCalendar();
                  void refetchScores();
                }}
                className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        <TabsContent value="upcoming" className="mt-0 focus-visible:outline-none">
          {isLoading ? (
            <LoadingRows />
          ) : shownUpcoming.length === 0 ? (
            <EmptyState
              tab="upcoming"
              filterOn={filterOn}
              hasFilters={hasFilters}
              feedUnavailable={upcomingUnavailable}
              unavailableMessage="The MAC schedule feed did not answer. This is not an empty schedule. The app will try again shortly."
            />
          ) : (
            <div className="px-4 pt-1">
              {shownUpcoming.map((game) => (
                <ScoreListRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
              ))}
              {moreUpcoming > 0 && (
                <Button
                  variant="outline"
                  className="mb-4 mt-2 h-11 w-full rounded-lg border-gray-200 text-sm font-semibold text-macnavy"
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
            <EmptyState
              tab="results"
              filterOn={filterOn}
              hasFilters={hasFilters}
              feedUnavailable={resultsUnavailable}
              unavailableMessage="The score feed did not answer. The app cannot confirm results right now. This is not the same as having no games."
            />
          ) : (
            <div className="px-4 pt-1">
              {liveGames.map((game) => (
                <ScoreListRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
              ))}
              {shownResults.map((game) => (
                <ScoreListRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
              ))}
              {moreResults > 0 && (
                <Button
                  variant="outline"
                  className="mb-4 mt-2 h-11 w-full rounded-lg border-gray-200 text-sm font-semibold text-macnavy"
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
                          <ScoreListRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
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
