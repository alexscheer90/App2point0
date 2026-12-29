import { Link } from "wouter";
import SafeImage from "@/components/SafeImage";
import { useQuery } from "@tanstack/react-query";
import {
  ExternalLink,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCw,
} from "lucide-react";
import type { Game } from "@shared/schema";
import type { GameMedia } from "@shared/media";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { apiUrl } from "../lib/apiBase";
import { formatGamePeriod } from "../utils/gamePeriod";
import { getSportDisplayName, resolveGameTeam } from "./ScoreListRow";
import {
  closeGameLabel,
  gameStatusLabel,
  isAbnormalStatus,
  liveGameDetail,
  scheduledGameLabel,
} from "../lib/liveMoments";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";

interface LiveGameCardProps {
  game: Game;
  /**
   * The page already knows the status. A calendar game can say "final" just
   * because its start time passed, so live pages pass a score-feed game.
   */
  showCloseBadge?: boolean;
  /** True when both schools are full MAC members, so the game is a conference game. */
  conferenceGame?: boolean;
}

const SPORT_HINTS: Record<string, string> = {
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  football: "Football",
  baseball: "Baseball",
  softball: "Softball",
  wvball: "Volleyball",
  wsoc: "Soccer",
  fhockey: "Field Hockey",
  wlax: "Lacrosse",
};

function sportLabel(game: Game): string {
  const raw = (game.sportId || "").toLowerCase();
  if (SPORT_HINTS[raw]) return SPORT_HINTS[raw];
  return getSportDisplayName(game);
}

/**
 * One real game with score, status and real listen/watch options. Audio plays
 * in the shared player so moving to another card switches the radio stream.
 * Watch links open the provider page; no link is drawn unless the server found
 * a real destination.
 */
export default function LiveGameCard({
  game,
  showCloseBadge = true,
  conferenceGame = false,
}: LiveGameCardProps) {
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const sport = sportLabel(game);
  const isLive = game.status === "live";
  const isFinal = game.status === "final";
  const abnormal = isAbnormalStatus(game.status);
  const hasScores = isLive || isFinal;
  const awayScore = game.awayTeamScore ?? game.awayScore;
  const homeScore = game.homeTeamScore ?? game.homeScore;

  const { data: media } = useQuery<GameMedia>({
    queryKey: [`/api/games/${game.id}/media`],
    staleTime: 2 * 60 * 1000,
    retry: 0,
  });

  const { currentTrack, status: audioStatus, play, pause, resume } = useAudioPlayer();
  const audio = media?.audio ?? null;
  const watchLinks = media?.watch ?? [];
  const hasListen = Boolean(audio?.available && audio.streamUrl);
  const hasCurrentAudio = currentTrack?.id === game.id;
  const audioIsPlaying = hasCurrentAudio && audioStatus === "playing";
  const audioIsBusy = hasCurrentAudio && audioStatus === "loading";
  const audioHasError = hasCurrentAudio && audioStatus === "error";

  const actionClass =
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-macgreen px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-macgreenDark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2";

  const handleListen = () => {
    if (!audio?.streamUrl) return;
    if (hasCurrentAudio) {
      if (audioIsPlaying || audioIsBusy) pause();
      else resume();
      return;
    }
    play({
      id: game.id,
      title: `${away.name} at ${home.name}`,
      provider: audio.provider,
      streamUrl: apiUrl(audio.streamUrl),
    });
  };

  const closeLabel = showCloseBadge ? closeGameLabel(game) : null;
  const periodText = isLive ? formatGamePeriod(game) : "";
  const liveDetail = isLive ? liveGameDetail(game, periodText) : "";
  const start = new Date(game.startTime || game.scheduledTime || "");
  const finalWhen = Number.isFinite(start.getTime())
    ? [formatDate(start), start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })].join(
        META_SEPARATOR,
      )
    : "";

  const rowClass = (score: number | undefined, won: boolean, lost: boolean) => {
    if (score === undefined) return "font-semibold text-gray-400";
    if (isLive) return "font-bold text-macnavy";
    if (won) return "font-bold text-macnavy";
    if (lost) return "font-normal text-gray-500";
    return "font-semibold text-gray-800";
  };

  const hasBothScores = typeof awayScore === "number" && typeof homeScore === "number";
  const awayWon = isFinal && hasBothScores && awayScore > homeScore;
  const homeWon = isFinal && hasBothScores && homeScore > awayScore;

  return (
    <article className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold leading-none text-macnavy">{sport}</span>
          {isLive && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
              Live
            </span>
          )}
          {abnormal && (
            <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
              {gameStatusLabel(game.status)}
            </span>
          )}
          {game.stale && (
            <span
              className="text-[11px] font-bold uppercase tracking-wide text-amber-700"
              title="The live feed did not answer. This is the last verified data."
            >
              Stale data
            </span>
          )}
          {closeLabel && (
            <span className="text-[11px] font-bold uppercase tracking-wide text-red-700">
              {closeLabel}
            </span>
          )}
          {conferenceGame && (
            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
              MAC matchup
            </span>
          )}
        </div>
        <span className="text-xs font-medium text-gray-500">
          {isLive
            ? liveDetail
            : isFinal && game.periodDetail
              ? `Final ${game.periodDetail}`
              : isFinal
                ? "Final"
                : abnormal
                  ? ""
                  : scheduledGameLabel(game)}
        </span>
      </div>

      {abnormal && game.statusDetail && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {game.statusDetail}
        </p>
      )}

      {game.stale && isLive && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          The live feed did not answer. This is the last verified score. It may be out of date.
        </p>
      )}

      <div className="space-y-2">
        {(
          [
            { side: "away", team: away, score: awayScore, won: awayWon, lost: homeWon },
            { side: "home", team: home, score: homeScore, won: homeWon, lost: awayWon },
          ] as const
        ).map(({ side, team, score, won, lost }) => (
          <div key={side} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <SafeImage src={team.logo} teamName={team.name} alt="" className="h-7 w-7 shrink-0 object-contain" loading="lazy" />
              <span
                className={`min-w-0 text-[15px] leading-5 ${
                  won ? "font-bold text-macnavy" : lost ? "font-medium text-gray-600" : "font-semibold text-macnavy"
                }`}
              >
                {team.name}
              </span>
            </div>
            {hasScores && (
              <span className={`shrink-0 text-2xl font-bold leading-none tabular-nums ${rowClass(score, won, lost)}`}>
                {score ?? "–"}
              </span>
            )}
          </div>
        ))}
      </div>

      {isFinal && finalWhen && (
        <p className="mt-2 text-xs text-gray-500">{finalWhen}</p>
      )}


      {isLive && game.situation && (
        <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
          {game.situation}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {hasListen && (
          <button
            type="button"
            onClick={handleListen}
            aria-pressed={audioIsPlaying || audioIsBusy}
            className={actionClass}
          >
            {audioIsBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : audioIsPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : audioHasError ? (
              <RotateCw className="h-4 w-4" aria-hidden="true" />
            ) : hasCurrentAudio ? (
              <Play className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Headphones className="h-4 w-4" aria-hidden="true" />
            )}
            {audioIsBusy
              ? "Connecting…"
              : audioIsPlaying
                ? "Pause audio"
                : audioHasError
                  ? "Try audio again"
                  : hasCurrentAudio
                    ? "Resume audio"
                    : isLive
                      ? "Listen live"
                      : "Listen"}
          </button>
        )}

        {watchLinks.map((link) => (
          <a
            key={`${link.kind}-${link.href}`}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className={actionClass}
          >
            {link.label}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ))}

        <Link
          href={`/games/${game.id}`}
          className="inline-flex min-h-9 items-center justify-center rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-macnavy transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25"
        >
          Game details
        </Link>
      </div>

      {conferenceGame && (
        <Link
          href={`/scenarios?sport=${encodeURIComponent(game.sportId)}`}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-macgreenDark hover:underline"
        >
          See what a win does in #MSCnarios
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      )}
    </article>
  );
}
