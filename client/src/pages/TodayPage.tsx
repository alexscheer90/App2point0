import { useMemo } from "react";
import SafeImage from "@/components/SafeImage";
import { Link } from "wouter";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ListChecks,
  PlayCircle,
  Radio,
  Trophy,
} from "lucide-react";
import type { Game, NewsItem } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useEspnRecentScores } from "../hooks/useEspnDailyScores";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { useMacSchools } from "../hooks/useSchool";
import { useNews } from "../hooks/useNews";
import { useHighlights } from "../hooks/useHighlights";
import LiveGameCard from "../components/LiveGameCard";
import UpdatedAt from "../components/UpdatedAt";
import { getSportDisplayName, resolveGameTeam } from "../components/ScoreListRow";
import { scheduledGameLabel } from "../lib/liveMoments";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { gameScores, todayFavoriteNews, todayFavoriteResult } from "../lib/todayFavorite";
import { isConferenceMatchup } from "../utils/macSchoolFilters";

const gameStart = (game: Game) => new Date(game.scheduledTime || game.startTime || "").getTime();

function articleHref(item: NewsItem): string {
  return item.url ? `/news/article?url=${encodeURIComponent(item.url)}` : "/news";
}

function newsMeta(item: NewsItem): string {
  return [item.source, formatDate(item.publishedAt)].filter(Boolean).join(META_SEPARATOR);
}

function NewsRow({ item, highlight = false }: { item: NewsItem; highlight?: boolean }) {
  return (
    <Link
      href={articleHref(item)}
      className={`flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3 transition-colors hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25 ${
        highlight ? "border-l-2 border-l-macgreen" : ""
      }`}
    >
      {item.imageUrl ? (
        <SafeImage
          src={item.imageUrl}
          alt=""
          fallbackKind="brand"
          loading="lazy"
          className="h-16 w-16 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
          <CalendarDays className="h-6 w-6" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-semibold leading-5 text-macnavy">{item.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
          {highlight && (
            <span className="text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
              Your team
            </span>
          )}
          <span className="line-clamp-1">{newsMeta(item)}</span>
        </div>
      </div>
      <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
    </Link>
  );
}

function UpcomingMatch({ game }: { game: Game }) {
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const isConferencePair = isConferenceMatchup(game);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gray-500">
            Next matchup · {getSportDisplayName(game)}
          </p>
          <p className="mt-1 text-sm font-medium text-gray-700">
            {scheduledGameLabel(game)}
            {game.location || game.venue ? ` · ${game.location || game.venue}` : ""}
          </p>
        </div>
        {isConferencePair && (
          <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
            MAC matchup
          </span>
        )}
      </div>

      <div className="mt-3 space-y-2.5">
        {[
          { label: "Away", team: away },
          { label: "Home", team: home },
        ].map(({ label, team }) => (
          <div key={label} className="flex items-center gap-3">
            <SafeImage src={team.logo} teamName={team.name} alt="" className="h-7 w-7 shrink-0 object-contain" />
            <div className="min-w-0">
              <span className="sr-only">{label}: </span>
              <span className="block text-[15px] font-semibold leading-5 text-macnavy">
                {team.name}
              </span>
            </div>
          </div>
        ))}
      </div>

      <Link
        href={`/games/${game.id}`}
        className="mt-3 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.12em] text-macgreenDark hover:underline"
      >
        Game details
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

function FavoriteResult({ game }: { game: Game }) {
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const scores = gameScores(game);
  const awayScore = typeof scores?.away === "number" ? scores.away : undefined;
  const homeScore = typeof scores?.home === "number" ? scores.home : undefined;
  const hasFinal = awayScore !== undefined && homeScore !== undefined;
  const tied = awayScore !== undefined && homeScore !== undefined && awayScore === homeScore;
  const awayWon = awayScore !== undefined && homeScore !== undefined && awayScore > homeScore;
  const homeWon = awayScore !== undefined && homeScore !== undefined && homeScore > awayScore;
  const rows = [
    { label: "Away", team: away, score: awayScore, won: awayWon, lost: hasFinal && !awayWon && !tied },
    { label: "Home", team: home, score: homeScore, won: homeWon, lost: hasFinal && !homeWon && !tied },
  ];

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gray-500">
          Today's result · {getSportDisplayName(game)}
        </p>
        <span className="flex shrink-0 items-center gap-2">
          {game.stale && (
            <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
              Stale
            </span>
          )}
          <span className="text-[11px] font-bold uppercase tracking-wide text-macnavy">
            Final
          </span>
        </span>
      </div>

      <div className="mt-2">
        {rows.map(({ label, team, score, won, lost }) => (
          <div key={label} className="flex items-center gap-3 py-1.5">
            <SafeImage src={team.logo} teamName={team.name} alt="" className="h-7 w-7 shrink-0 object-contain" />
            <div className="min-w-0 flex-1">
              <span className="sr-only">{label}: </span>
              <span
                className={`block text-[15px] leading-5 ${
                  won
                    ? "font-bold text-macnavy"
                    : lost
                      ? "font-medium text-gray-600"
                      : "font-semibold text-macnavy"
                }`}
              >
                {team.name}
              </span>
            </div>
            <span
              className={`shrink-0 text-2xl font-bold leading-none tabular-nums ${
                typeof score !== "number"
                  ? "text-gray-300"
                  : lost
                    ? "font-semibold text-gray-400"
                    : "text-macnavy"
              }`}
            >
              {typeof score === "number" ? score : "–"}
            </span>
          </div>
        ))}
      </div>

      <Link
        href={`/games/${game.id}`}
        className="mt-3 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-[0.12em] text-macgreenDark hover:underline"
      >
        Game details
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

const TodayPage = () => {
  useLiveBoardScores();
  const favoriteSchoolId = useFavoriteSchoolId();
  const { schools: followedSchools } = useFollowing();
  const { data: schools } = useMacSchools();
  const {
    data: calendarGames = [],
    isLoading: calendarLoading,
    updatedAt: calendarUpdatedAt,
    stale: calendarStale,
    unavailable: calendarUnavailable,
    refreshCalendar,
  } = useMacCalendar();
  const {
    games: feedGames,
    isLoading: scoresLoading,
    updatedAt: scoresUpdatedAt,
    stale: scoresStale,
    unavailable: scoresUnavailable,
    refetch: refetchScores,
  } = useEspnRecentScores("all", 2);
  const {
    featuredNews,
    regularNews,
    isLoading: newsLoading,
    error: newsError,
    refetch: refetchNews,
    isFetching: newsFetching,
  } = useNews("all");
  const favoriteNewsQuery = useNews(favoriteSchoolId ?? "all");
  const { data: highlights } = useHighlights();

  const schoolIds = useMemo(
    () =>
      Array.from(
        new Set([favoriteSchoolId, ...followedSchools].filter((id): id is string => Boolean(id))),
      ),
    [favoriteSchoolId, followedSchools],
  );
  const primarySchoolId = favoriteSchoolId ?? followedSchools[0] ?? null;
  const primarySchool = (schools ?? []).find((school) => school.id === primarySchoolId) ?? null;

  // The favorite school's next game comes first. If it has no game listed, the
  // next game for any followed school is shown. Only real calendar games count.
  const nextGame = useMemo(() => {
    if (schoolIds.length === 0) return null;
    const now = Date.now();
    const upcoming = calendarGames
      .filter((game) => game.status === "scheduled")
      .filter((game) => schoolIds.includes(game.homeTeamId) || schoolIds.includes(game.awayTeamId))
      .filter((game) => Number.isFinite(gameStart(game)) && gameStart(game) >= now)
      .sort((a, b) => {
        const aFavorite = favoriteSchoolId
          ? a.homeTeamId === favoriteSchoolId || a.awayTeamId === favoriteSchoolId
          : false;
        const bFavorite = favoriteSchoolId
          ? b.homeTeamId === favoriteSchoolId || b.awayTeamId === favoriteSchoolId
          : false;
        return Number(bFavorite) - Number(aFavorite) || gameStart(a) - gameStart(b);
      });
    return upcoming[0] ?? null;
  }, [calendarGames, favoriteSchoolId, schoolIds]);

  // Show every live game. No limit by sport or count. Favorite-school games
  // come first, then the earliest start.
  const liveGames = useMemo(
    () =>
      feedGames
        .filter((game) => game.status === "live")
        .slice()
        .sort((a, b) => {
          const aFavorite = favoriteSchoolId
            ? a.homeTeamId === favoriteSchoolId || a.awayTeamId === favoriteSchoolId
            : false;
          const bFavorite = favoriteSchoolId
            ? b.homeTeamId === favoriteSchoolId || b.awayTeamId === favoriteSchoolId
            : false;
          return Number(bFavorite) - Number(aFavorite) || gameStart(a) - gameStart(b);
        }),
    [feedGames, favoriteSchoolId],
  );

  // Today's favorite result comes before the next matchup. The result uses the
  // verified score feed; the schedule feed has no final scores.
  const todayResult = useMemo(
    () => todayFavoriteResult(feedGames, favoriteSchoolId),
    [feedGames, favoriteSchoolId],
  );

  const allNewsList = useMemo(() => [...featuredNews, ...regularNews], [featuredNews, regularNews]);
  const favoriteNewsList = useMemo(
    () =>
      favoriteSchoolId
        ? [...favoriteNewsQuery.featuredNews, ...favoriteNewsQuery.regularNews]
        : [],
    [favoriteSchoolId, favoriteNewsQuery.featuredNews, favoriteNewsQuery.regularNews],
  );
  // Up to two favorite stories come first, then MAC-wide news. The rest of the
  // page never filters out other schools.
  const latestNews = useMemo(
    () => todayFavoriteNews(allNewsList, favoriteSchoolId, favoriteNewsList, 3),
    [allNewsList, favoriteSchoolId, favoriteNewsList],
  );
  const newsStillLoading = newsLoading || (Boolean(favoriteSchoolId) && favoriteNewsQuery.isLoading);
  const leadNews = latestNews[0] ?? null;

  const latestVideo = highlights?.[0] ?? null;
  const isLoading = scoresLoading || calendarLoading;
  const dataNotice =
    !isLoading && (scoresStale || scoresUnavailable || calendarStale || calendarUnavailable)
      ? scoresUnavailable && calendarUnavailable
        ? "The score and schedule feeds are unavailable right now. Showing the last verified data, if one is saved."
        : "Some data feeds did not answer. Showing the last verified scores and schedule."
      : null;

  return (
    <div className="pb-4">
      {/* Masthead */}
      <section className="border-b border-gray-200 bg-white px-4 pb-4 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-macgreenDark">
              Mobile MACtion
            </p>
            <h1 className="mt-1 text-3xl font-black leading-none tracking-tight text-macnavy">
              Today
            </h1>
            <p className="mt-1.5 text-sm text-gray-600">
              Your MAC. <span className="font-semibold text-macgreenDark">Your way.</span>
            </p>
          </div>
          <img src="/mac-logo.png" alt="" className="h-11 w-11 shrink-0 object-contain" />
        </div>
        {(scoresUpdatedAt || calendarUpdatedAt) && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-gray-100 pt-2.5">
            {scoresUpdatedAt && (
              <UpdatedAt
                timestamp={scoresUpdatedAt}
                label="Scores updated"
                className="text-xs text-gray-500"
              />
            )}
            {calendarUpdatedAt && (
              <UpdatedAt
                timestamp={calendarUpdatedAt}
                label="Schedule updated"
                className="text-xs text-gray-500"
              />
            )}
          </div>
        )}
      </section>

      {dataNotice && (
        <section className="px-4 pt-3" aria-label="Data notice">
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
        </section>
      )}

      {/* Your teams */}
      <section className="px-4 pt-4" aria-labelledby="your-team-heading">
        {!primarySchool && schoolIds.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h2 id="your-team-heading" className="text-2xl font-bold text-macnavy">
              Make it yours
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">
              Pick a favorite school and the sports you follow. Today will put your team first.
              No account is needed.
            </p>
            <Link
              href="/settings"
              className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-macgreen px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-macgreenDark"
            >
              Choose your teams
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gray-500">
                  Your team
                </p>
                <h2 id="your-team-heading" className="flex items-center gap-2 text-2xl font-bold text-macnavy">
                  {primarySchool ? (
                    <>
                      <SafeImage src={primarySchool.logoUrl} teamName={primarySchool.name} alt="" className="h-7 w-7 object-contain" />
                      {primarySchool.name}
                    </>
                  ) : (
                    "Your teams"
                  )}
                </h2>
              </div>
              <Link
                href="/settings"
                className="text-sm font-semibold text-macgreenDark hover:underline"
              >
                Edit
              </Link>
            </div>

            {isLoading ? (
              <Skeleton className="h-40 w-full rounded-xl" />
            ) : todayResult || nextGame ? (
              <>
                {todayResult && (
                  <>
                    <FavoriteResult game={todayResult} />
                    {todayResult.stale && (
                      <p className="mt-2 text-xs font-medium text-amber-800" role="status">
                        The score feed did not answer. This is the last verified result.
                      </p>
                    )}
                  </>
                )}
                {nextGame && (
                  <div className={todayResult ? "mt-3" : undefined}>
                    <UpcomingMatch game={nextGame} />
                    {calendarStale && (
                      <p className="mt-2 text-xs font-medium text-amber-800" role="status">
                        The schedule feed did not answer. This is the last verified schedule.
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
                {calendarUnavailable
                  ? "The schedule feed is unavailable right now, so the app cannot confirm your team's next game. "
                  : "No upcoming games are listed for your teams right now. "}
                <Link href="/scores" className="font-semibold text-macgreenDark hover:underline">
                  See all scores
                </Link>
              </div>
            )}
          </>
        )}
      </section>

      {/* Live around the MAC */}
      <section className="px-4 pt-6" aria-labelledby="live-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 id="live-heading" className="text-2xl font-bold text-macnavy">
              Live around the MAC
            </h2>
            {liveGames.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
                Live
              </span>
            )}
          </div>
          <Link href="/live" className="text-xs font-bold uppercase tracking-[0.12em] text-macgreenDark hover:underline">
            MACtion Live
          </Link>
        </div>

        {isLoading ? (
          <Skeleton className="h-44 w-full rounded-xl" />
        ) : liveGames.length > 0 ? (
          <>
            {scoresStale && (
              <p
                className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                role="status"
              >
                The live score feed did not answer. Showing the last verified scores.
              </p>
            )}
            <div className="space-y-3">
              {liveGames.map((game) => (
                <LiveGameCard key={game.id} game={game} />
              ))}
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex items-start gap-3">
              <Radio className="mt-0.5 h-5 w-5 shrink-0 text-macgreenDark" aria-hidden="true" />
              <div>
                {scoresUnavailable ? (
                  <>
                    <p className="font-semibold text-macnavy">
                      Live scores are unavailable right now.
                    </p>
                    <p className="mt-1 text-sm text-gray-600">
                      This is a data feed problem, not an empty schedule. The app cannot confirm
                      which games are in progress.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-macnavy">No MAC games are live right now.</p>
                    <p className="mt-1 text-sm text-gray-600">
                      Open MACtion Live for today's schedule, radio options and close-game updates.
                    </p>
                  </>
                )}
                <Link
                  href="/live"
                  className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-macgreenDark hover:underline"
                >
                  Go to MACtion Live
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Around the conference */}
      <section className="px-4 pt-6" aria-labelledby="around-heading">
        <h2 id="around-heading" className="mb-3 text-2xl font-bold text-macnavy">
          Around the conference
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <Link
            href="/live"
            className="flex min-h-[108px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-3.5 text-macnavy transition-colors hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25"
          >
            <div className="flex items-center justify-between">
              <Radio className="h-5 w-5 text-macgreenDark" aria-hidden="true" />
              <span className="text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
                Live
              </span>
            </div>
            <div>
              <p className="text-base font-bold leading-tight">MACtion Live</p>
              <p className="mt-0.5 text-xs text-gray-600">Follow the moments that matter.</p>
            </div>
          </Link>

          <Link
            href="/scenarios"
            className="flex min-h-[108px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-3.5 text-macnavy transition-colors hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25"
          >
            <ListChecks className="h-5 w-5 text-macnavy" aria-hidden="true" />
            <div>
              <p className="text-base font-bold leading-tight">#MSCnarios</p>
              <p className="mt-0.5 text-xs text-gray-600">Build your championship scenario.</p>
            </div>
          </Link>

          <Link
            href={latestVideo ? `/highlights/${latestVideo.videoId}` : "/highlights"}
            className="relative flex min-h-[108px] flex-col justify-end overflow-hidden rounded-xl bg-macnavy p-3.5 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25"
          >
            {latestVideo ? (
              <SafeImage
                src={latestVideo.thumbnailUrl}
                alt=""
                fallbackKind="brand"
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-60"
              />
            ) : (
              <PlayCircle className="absolute right-3 top-3 h-6 w-6 text-white/35" aria-hidden="true" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-macnavy via-macnavy/70 to-macnavy/20" aria-hidden="true" />
            <div className="relative">
              <p className="text-base font-bold leading-tight">Latest highlights</p>
              <p className="mt-0.5 line-clamp-1 text-xs text-white/75">
                {latestVideo ? latestVideo.title : "MAC videos"}
              </p>
            </div>
          </Link>

          <Link
            href="/championships"
            className="flex min-h-[108px] flex-col justify-between rounded-xl border border-gray-200 bg-white p-3.5 text-macnavy transition-colors hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25"
          >
            <Trophy className="h-5 w-5 text-macnavy" aria-hidden="true" />
            <div>
              <p className="text-base font-bold leading-tight">Championship picture</p>
              <p className="mt-0.5 text-xs text-gray-600">Championship Tracker</p>
            </div>
          </Link>
        </div>
      </section>

      {/* Latest news */}
      <section className="px-4 pt-6" aria-labelledby="news-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="news-heading" className="text-2xl font-bold text-macnavy">
            Latest news
          </h2>
          <Link href="/news" className="text-xs font-bold uppercase tracking-[0.12em] text-macgreenDark hover:underline">
            All news
          </Link>
        </div>

        {newsStillLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : newsError && latestNews.length === 0 ? (
          <div
            className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600"
            role="alert"
          >
            <p className="font-semibold text-macnavy">
              News could not be loaded right now.
            </p>
            <p className="mt-1">This is a feed problem, not an empty news list.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => refetchNews()}
              disabled={newsFetching}
            >
              {newsFetching ? "Trying again…" : "Try again"}
            </Button>
          </div>
        ) : latestNews.length > 0 ? (
          <div className="space-y-3">
            {leadNews && (
              <Link
                href={articleHref(leadNews.item)}
                className={`block overflow-hidden rounded-xl border border-gray-200 bg-white transition-colors hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25 ${
                  leadNews.isFavorite ? "border-l-2 border-l-macgreen" : ""
                }`}
              >
                {leadNews.item.imageUrl && (
                  <SafeImage
                    src={leadNews.item.imageUrl}
                    alt=""
                    fallbackKind="brand"
                    loading="lazy"
                    className="h-36 w-full object-cover"
                  />
                )}
                <div className="p-3.5">
                  {leadNews.isFavorite && (
                    <span className="mb-1 inline-flex text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
                      Your team
                    </span>
                  )}
                  <p className="text-xl font-bold leading-snug text-macnavy">
                    {leadNews.item.title}
                  </p>
                  <p className="mt-1.5 text-xs text-gray-500">{newsMeta(leadNews.item)}</p>
                </div>
              </Link>
            )}
            {latestNews.slice(1).map(({ item, isFavorite }) => (
              <NewsRow key={item.id} item={item} highlight={isFavorite} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
            No news stories are available right now.{" "}
            <Link href="/news" className="font-semibold text-macgreenDark hover:underline">
              Open the news feed
            </Link>
          </div>
        )}
      </section>
    </div>
  );
};

export default TodayPage;
