import { useMemo } from "react";
import { Link } from "wouter";
import { Radio } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useEspnRecentScores, localDateKey } from "../hooks/useEspnDailyScores";
import { dedupeGames, gamesDescribeSameEvent } from "@shared/gameMatching";
import { isAbnormalStatus } from "../lib/liveMoments";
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
  const {
    data: calendarGames = [],
    updatedAt: calendarUpdatedAt,
    stale: calendarStale,
    unavailable: calendarUnavailable,
  } = useMacCalendar();
  const {
    games: feedGames,
    isLoading,
    updatedAt,
    stale: scoresStale,
    unavailable: scoresUnavailable,
  } = useEspnRecentScores("all", 2);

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
    // Exclude a calendar copy when the score feed already has that game in any
    // state. Otherwise a live game still marked scheduled by the calendar would
    // appear again under today's schedule.
    const calendarUpcoming = calendarGames.filter(
      (game) =>
        game.status === "scheduled" &&
        sameLocalDay(game.startTime || game.scheduledTime, todayKey) &&
        !feedGames.some((feed) => gamesDescribeSameEvent(feed, game)),
    );
    return dedupeGames([...feedUpcoming, ...calendarUpcoming])
      .filter((game) => startMs(game) >= Date.now() - 10 * 60 * 1000)
      .sort((a, b) => startMs(a) - startMs(b));
  }, [calendarGames, feedGames, todayKey]);

  // Postponed, cancelled, delayed and suspended games stay visible as schedule
  // changes. They are never counted as live or final.
  const abnormalGames = useMemo(
    () =>
      dedupeGames([...feedGames, ...calendarGames])
        .filter((game) => isAbnormalStatus(game.status))
        .filter((game) => sameLocalDay(game.startTime || game.scheduledTime, todayKey))
        .sort((a, b) => startMs(a) - startMs(b)),
    [calendarGames, feedGames, todayKey],
  );

  const dataNotice =
    !isLoading && (scoresStale || scoresUnavailable || calendarStale || calendarUnavailable)
      ? scoresUnavailable && calendarUnavailable
        ? "The score and schedule feeds are unavailable right now. Showing the last verified data, if one is saved."
        : "Some data feeds did not answer. Showing the last verified scores and schedule."
      : null;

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
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            {updatedAt && (
              <UpdatedAt timestamp={updatedAt} label="Scores updated" className="text-xs text-white/70" />
            )}
            {calendarUpdatedAt && (
              <UpdatedAt
                timestamp={calendarUpdatedAt}
                label="Schedule updated"
                className="text-xs text-white/70"
              />
            )}
            {!updatedAt && !calendarUpdatedAt && (
              <span className="text-xs text-white/70">No successful update yet</span>
            )}
          </div>
        </div>
      </section>

      {dataNotice && (
        <section className="px-4 pt-3" aria-label="Data notice">
          <p
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
            role="status"
          >
            {dataNotice}
          </p>
        </section>
      )}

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
          <>
            {scoresStale && (
              <p
                className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                role="status"
              >
                The live score feed did not answer. Showing the last verified scores. These games
                may not reflect the current score.
              </p>
            )}
            <div className="space-y-3">
              {liveGames.map((game) => (
                <LiveGameCard
                  key={game.id}
                  game={game}
                  conferenceGame={isConferenceGame(game)}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-macgreenDark">
                <Radio className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                {scoresUnavailable ? (
                  <>
                    <p className="font-semibold text-macnavy">
                      Live scoring is unavailable right now.
                    </p>
                    <p className="mt-1 text-sm text-gray-600">
                      The app cannot confirm which games are in progress. This is a feed
                      interruption, not an empty schedule.
                    </p>
                    {updatedAt && (
                      <UpdatedAt
                        timestamp={updatedAt}
                        label="Last successful score update"
                        className="mt-2 block"
                      />
                    )}
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-macnavy">No MAC games are live right now.</p>
                    <p className="mt-1 text-sm text-gray-600">
                      Today's games and recent finals are below. Live games appear here as soon as a
                      score feed reports them in progress.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {abnormalGames.length > 0 && (
        <section className="px-4 pt-6" aria-labelledby="schedule-changes-heading">
          <h2 id="schedule-changes-heading" className="mb-2 text-xl font-bold text-macnavy">
            Schedule changes
          </h2>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-3 py-2 shadow-sm">
            {abnormalGames.map((game) => (
              <ScoreListRow key={game.id} game={game} />
            ))}
          </div>
        </section>
      )}

      {upcomingGames.length > 0 && (
        <section className="px-4 pt-6" aria-labelledby="upcoming-today-heading">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 id="upcoming-today-heading" className="text-xl font-bold text-macnavy">
              On the schedule today
            </h2>
          </div>
          {calendarUnavailable && (
            <p className="mb-2 text-xs font-medium text-amber-800" role="status">
              The schedule feed did not answer. This is the last verified schedule.
            </p>
          )}
          <div className="rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
            {upcomingGames.map((game) => (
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
