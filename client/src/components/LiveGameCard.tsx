import { Link } from "wouter";
import LogoPlate from "@/components/LogoPlate";
import { cn } from "@/lib/utils";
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
    "gd-btn gd-btn--primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-2";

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

  const hasBothScores = typeof awayScore === "number" && typeof homeScore === "number";
  const awayWon = isFinal && hasBothScores && awayScore > homeScore;
  const homeWon = isFinal && hasBothScores && homeScore > awayScore;

  return (
    <article className="gd-live-card">
      <div className="gd-live-top">
        <div className="gd-live-tags">
          <span className="gd-sport-tag">{sport}</span>
          {isLive && (
            <span className="gd-live-tag">
              <span className="gd-live-dot" aria-hidden="true" />
              Live
            </span>
          )}
          {abnormal && (
            <span className="gd-status-tag text-amber-700">{gameStatusLabel(game.status)}</span>
          )}
          {game.stale && (
            <span
              className="gd-status-tag text-amber-700"
              title="The live feed did not answer. This is the last verified data."
            >
              Stale data
            </span>
          )}
          {closeLabel && <span className="gd-status-tag text-red-700">{closeLabel}</span>}
          {conferenceGame && <span className="gd-status-tag">MAC matchup</span>}
        </div>
        <span className="gd-status-tag">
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
        <p className="gd-live-note">{game.statusDetail}</p>
      )}

      {game.stale && isLive && (
        <p className="gd-live-note">
          The live feed did not answer. This is the last verified score. It may be out of date.
        </p>
      )}

      <div>
        {(
          [
            { side: "away", team: away, score: awayScore, won: awayWon, lost: homeWon },
            { side: "home", team: home, score: homeScore, won: homeWon, lost: awayWon },
          ] as const
        ).map(({ side, team, score, lost }) => (
          <div key={side} className="gd-live-team">
            <div className="gd-live-team-left">
              <LogoPlate size="sm" src={team.logo} icon={team.icon} teamName={team.name} loading="lazy" />
              <span className={cn("gd-live-team-name", lost && "is-loser")}>{team.name}</span>
            </div>
            {hasScores && (
              <span className={cn("gd-live-score", isLive && "is-live", lost && "is-loser")}>
                {score ?? "–"}
              </span>
            )}
          </div>
        ))}
      </div>

      {isFinal && finalWhen && <p className="gd-live-when">{finalWhen}</p>}

      {isLive && game.situation && <p className="gd-live-note">{game.situation}</p>}

      <div className="gd-card-actions">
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

        <Link href={`/games/${game.id}`} className="gd-btn">
          Game details
        </Link>
      </div>

      {conferenceGame && (
        <Link
          href={`/scenarios?sport=${encodeURIComponent(game.sportId)}`}
          className="gd-card-footlink"
        >
          See what a win does in #MSCnarios
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      )}
    </article>
  );
}
