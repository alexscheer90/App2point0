import { useMemo } from "react";
import { Link } from "wouter";
import { Radio } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useEspnRecentScores, localDateKey } from "../hooks/useEspnDailyScores";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useMacSchools } from "../hooks/useSchool";
import LiveGameCard from "../components/LiveGameCard";
import ScoreListRow from "../components/ScoreListRow";
import UpdatedAt from "../components/UpdatedAt";

const startMs = (game: { startTime?: string; scheduledTime?: string }) =>
  new Date(game.startTime || game.scheduledTime || "").getTime();

const sameLocalDay = (iso: string | undefined, key: string) => {
  if (!iso) return false;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && localDateKey(date) === key;
};

/**
 * MACtion Live: one screen for live MAC games, today's schedule and real audio
 * and video options. Close-game badges come from the real score margin and
 * period. No rankings are available, so the page never claims an upset.
 */
const LivePage = () => {
  useLiveBoardScores();
  const { data: schools } = useMacSchools();
  const { data: calendarGames = [] } = useMacCalendar();
  const { games: feedGames, isLoading, updatedAt } = useEspnRecentScores("all", 2);

  const todayKey = localDateKey();
  const fullMemberIds = useMemo(
    () => new Set((schools ?? []).filter((school) => !school.affiliate).map((school) => school.id)),
    [schools],
  );
  const isConferenceGame = (game: { homeTeamId: string; awayTeamId: string }) =>
    fullMemberIds.has(game.homeTeamId) && fullMemberIds.has(game.awayTeamId);

  const liveGames = useMemo(
    () =>
      feedGames
        .filter((game) => game.status === "live")
        .slice()
        .sort((a, b) => startMs(a) - startMs(b)),
    [feedGames],
  );

  const finalGames = useMemo(
    () =>
      feedGames
        .filter((game) => game.status === "final" && sameLocalDay(game.startTime, todayKey))
        .slice()
        .sort((a, b) => startMs(b) - startMs(a)),
    [feedGames, todayKey],
  );

  // Today's upcoming games from the score feed first. The MAC calendar fills in
  // a game that the score feed does not list, without repeating either source.
  const upcomingGames = useMemo(() => {
    const feedUpcoming = feedGames.filter(
      (game) => game.status === "scheduled" && sameLocalDay(game.startTime, todayKey),
    );
    // The score feed and the MAC calendar use different ids for non-MAC
    // opponents (for example omahamavericks vs omaha). Two games with the same
    // sport, a shared MAC team and a start time within an hour are the same
    // event, so keep only the score-feed copy.
    const sameEvent = (a: { sportId: string; homeTeamId: string; awayTeamId: string }, b: typeof a) =>
      a.sportId === b.sportId &&
      [a.homeTeamId, a.awayTeamId].some(
        (id) => id === b.homeTeamId || id === b.awayTeamId,
      );
    const calendarUpcoming = calendarGames.filter(
      (game) =>
        game.status === "scheduled" &&
        sameLocalDay(game.startTime || game.scheduledTime, todayKey) &&
        !feedUpcoming.some(
          (feed) =>
            sameEvent(feed, game) &&
            Number.isFinite(startMs(feed)) &&
            Math.abs(startMs(feed) - startMs(game)) <= 60 * 60 * 1000,
        ),
    );
    return [...feedUpcoming, ...calendarUpcoming]
      .filter((game) => startMs(game) >= Date.now() - 10 * 60 * 1000)
      .sort((a, b) => startMs(a) - startMs(b));
  }, [calendarGames, feedGames, todayKey]);

  return (
    <div className="pb-4 page-enter">
      <section className="px-4 pt-4">
        <div className="rounded-2xl bg-macnavy px-4 py-5 text-white shadow-md">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">
            Mobile MACtion
          </p>
          <h1 className="mt-1 text-3xl font-black italic leading-none tracking-tight">
            <span className="text-white">MAC</span>
            <span className="text-macgreen">tion</span>{" "}
            <span className="not-italic font-black">LIVE</span>
          </h1>
          <p className="mt-2 text-sm font-medium text-white/85">
            Follow the moments that matter.
          </p>
          <p className="mt-1 text-xs text-white/60">
            Live scores, close games, and real radio and watch options.
          </p>
          <UpdatedAt timestamp={updatedAt} label="Scores updated" className="mt-3 text-xs text-white/70" />
        </div>
      </section>

      <section className="px-4 pt-6" aria-labelledby="live-now-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="live-now-heading" className="flex items-center gap-2 text-xl font-bold text-macnavy">
            Live now
            {liveGames.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
                {liveGames.length}
              </span>
            )}
          </h2>
          <Link href="/scores" className="text-sm font-semibold text-macgreenDark hover:underline">
            All scores
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-52 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        ) : liveGames.length > 0 ? (
          <div className="space-y-3">
            {liveGames.map((game) => (
              <LiveGameCard
                key={game.id}
                game={game}
                conferenceGame={isConferenceGame(game)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-macgreenDark">
                <Radio className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-macnavy">No MAC games are live right now.</p>
                <p className="mt-1 text-sm text-gray-600">
                  Today's games and recent finals are below. Live games appear here as soon as a
                  score feed reports them in progress.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {upcomingGames.length > 0 && (
        <section className="px-4 pt-6" aria-labelledby="upcoming-today-heading">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 id="upcoming-today-heading" className="text-xl font-bold text-macnavy">
              On the schedule today
            </h2>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
            {upcomingGames.slice(0, 8).map((game) => (
              <ScoreListRow key={game.id} game={game} />
            ))}
          </div>
        </section>
      )}

      {finalGames.length > 0 && (
        <section className="px-4 pt-6" aria-labelledby="today-finals-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="today-finals-heading" className="text-xl font-bold text-macnavy">
              Today's results
            </h2>
            <Link href="/scores" className="text-sm font-semibold text-macgreenDark hover:underline">
              More results
            </Link>
          </div>
          <div className="space-y-3">
            {finalGames.slice(0, 4).map((game) => (
              <LiveGameCard
                key={game.id}
                game={game}
                showCloseBadge={false}
                conferenceGame={isConferenceGame(game)}
              />
            ))}
          </div>
          {finalGames.length > 4 && (
            <Link
              href="/scores"
              className="mt-3 block w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-center text-sm font-semibold text-macnavy shadow-sm hover:bg-gray-50"
            >
              See all {finalGames.length} results from today
            </Link>
          )}
        </section>
      )}

      <section className="px-4 pt-6">
        <div className="rounded-2xl bg-gray-50 p-4 text-xs leading-5 text-gray-600">
          <p className="font-semibold text-macnavy">How MACtion Live labels work</p>
          <p className="mt-1">
            "Close game" uses the real score margin and the sport's period. "Tied game" means the
            scores are level. The app has no rankings feed, so it does not label upsets. Audio and
            watch buttons appear only when a real stream or destination is found.
          </p>
        </div>
      </section>
    </div>
  );
};

export default LivePage;
