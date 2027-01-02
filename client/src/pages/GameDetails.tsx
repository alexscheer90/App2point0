import React, { useEffect, useRef, useState } from 'react';
import { usePersistentState } from '../hooks/usePersistentState';
import LogoPlate from "@/components/LogoPlate";
import { Link, useParams, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Game } from '@shared/schema';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { useMacSchools } from '../hooks/useSchool';
import {
  useEspnGameStats,
  type PlayerStatGroup,
  type TeamGameStats,
} from '../hooks/useEspnGameStats';
import { formatGamePeriod } from '../utils/gamePeriod';
import { ExternalLink, Headphones, Loader2, Pause, Play, RotateCw } from 'lucide-react';
import { wsUrl, apiUrl } from '../lib/apiBase';
import { fetchWithRetry } from '../lib/http';
import { useCachedQuery } from '../hooks/useCachedQuery';
import { formatDate, META_SEPARATOR } from '../lib/formatDate';
import { hasPlayableGameAudio, mergeGameMedia, type GameMedia } from '@shared/media';
import { gameDetailsPollMs } from '@shared/gamePolling';
import { useAudioTransport } from '../context/AudioPlayerContext';
import { officialAudioLink, radioTrackForGame } from '../lib/audioTracks';
import PossessionFootball from '../components/PossessionFootball';
import { DelayedDataNote } from '../components/UpdatedAt';
import PageHero from '../components/PageHero';
import { getPossessionSide, isFootballGame } from '../utils/footballPossession';
import { resolveExactTeamLogo, resolveEspnTeamLogo } from '../utils/teamLogo';
import { sportIcon } from '../data/sportIcons';
import { gameStatusLabel, isAbnormalStatus } from '../lib/liveMoments';
import { isLiveActivityFinished } from '@shared/liveActivities';
import { FollowLiveButton, GameAlertButton } from '../components/FollowLiveButton';
import { isNativeLiveActivityPlatform } from '../lib/liveActivities';

const SPORT_LABELS: Record<string, string> = {
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  football: "Football",
  fball: "Football",
  baseball: "Baseball",
  softball: "Softball",
  volleyball: "Volleyball",
  wvball: "Volleyball",
  msoccer: "Men's Soccer",
  wsoccer: "Women's Soccer",
  soccer: "Soccer",
  wrestling: "Wrestling",
  gymnastics: "Gymnastics",
  gym: "Gymnastics",
  mswim: "Men's Swimming & Diving",
  wswim: "Women's Swimming & Diving",
  swimming: "Swimming & Diving",
  mgolf: "Men's Golf",
  wgolf: "Women's Golf",
  golf: "Golf",
  mtennis: "Men's Tennis",
  wtennis: "Women's Tennis",
  tennis: "Tennis",
  mten: "Men's Tennis",
  wten: "Women's Tennis",
  crosscountry: "Cross Country",
  xc: "Cross Country",
  track: "Track & Field",
  fhockey: "Field Hockey",
  wlax: "Lacrosse",
};

function sportDisplayName(sportId?: string): string {
  if (!sportId) return "MAC";
  if (SPORT_LABELS[sportId]) return SPORT_LABELS[sportId];
  const cleaned = sportId.replace(/^[mw](?=[a-z])/, "");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

const GameDetails: React.FC = () => {
  const { gameId } = useParams();
  const search = useSearch();
  // Set by a game-start alert: start the radio stream as soon as it is ready.
  const wantsListen = new URLSearchParams(search).get('listen') === '1';
  const [activeTab, setActiveTab] = usePersistentState<string>(`game:${gameId}:tab`, 'overview');
  const { currentTrack, status: audioStatus, play: playAudio, pause: pauseAudio, resume: resumeAudio } = useAudioTransport();
  const queryClient = useQueryClient();
  const gameQueryKey = [`/api/games/${gameId}`];

  // The server returns the known game record at once and refreshes its score
  // from the provider in the background. The saved local copy shows first on
  // a cold or offline launch. Ask again only while the game can still change.
  const {
    data: game,
    isLoading,
    error,
    refetch: refetchGame,
    isFetching: gameFetching,
  } = useCachedQuery<Game & { refreshing?: boolean }>({
    queryKey: gameQueryKey,
    cacheKey: `/api/games/${gameId}`,
    enabled: !!gameId,
    staleTime: 10 * 1000,
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(`/api/games/${encodeURIComponent(gameId ?? '')}`),
        { credentials: 'include', signal },
      );
      if (!response.ok) {
        let detail = '';
        try {
          const body = await response.json();
          detail = typeof body?.error === 'string' ? `: ${body.error}` : '';
        } catch {
          // Keep the status code message.
        }
        throw new Error(`Game request failed (${response.status})${detail}`);
      }
      return response.json();
    },
    // One polling rule: faster only for live games or pending data, and never
    // for a final, cancelled or postponed game.
    refetchInterval: (query) =>
      gameDetailsPollMs(query.state.data as (Game & { refreshing?: boolean }) | undefined),
  });

  // A score change that the server already pushed for this game needs no new
  // request. The socket reconnects with backoff after a drop.
  useEffect(() => {
    if (!gameId) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let heartbeat: number | undefined;
    let attempt = 0;
    let openedBefore = false;

    const clearHeartbeat = () => {
      if (heartbeat) {
        window.clearInterval(heartbeat);
        heartbeat = undefined;
      }
    };

    const connect = () => {
      if (stopped) return;
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
      const current = new WebSocket(wsUrl());
      socket = current;
      current.onopen = () => {
        if (stopped || socket !== current) return;
        attempt = 0;
        current.send(JSON.stringify({ type: 'subscribe', gameId }));
        if (openedBefore) {
          void queryClient.invalidateQueries({ queryKey: gameQueryKey });
        }
        openedBefore = true;
        clearHeartbeat();
        heartbeat = window.setInterval(() => {
          if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify({ type: 'PING' }));
        }, 25_000);
      };
      current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const update = data?.game as Game | undefined;
          if ((data?.type !== 'scoresUpdate' && data?.type !== 'gameUpdate') || !update) return;
          if (update.id !== gameId && data?.gameId !== gameId) return;
          queryClient.setQueryData<Game>(gameQueryKey, (old) =>
            old ? { ...old, ...update } : update,
          );
        } catch {
          // A message we do not use.
        }
      };
      current.onclose = () => {
        if (socket === current) socket = null;
        clearHeartbeat();
        if (stopped || retry) return;
        const delay = Math.min(30_000, 1_000 * 2 ** attempt) + Math.floor(Math.random() * 300);
        attempt = Math.min(attempt + 1, 6);
        retry = window.setTimeout(() => {
          retry = undefined;
          connect();
        }, delay);
      };
      current.onerror = () => {
        // onclose follows and handles the reconnect.
      };
    };

    const onOnline = () => {
      if (stopped) return;
      if (retry) {
        window.clearTimeout(retry);
        retry = undefined;
      }
      if (socket && socket.readyState === WebSocket.OPEN) {
        void queryClient.invalidateQueries({ queryKey: gameQueryKey });
        return;
      }
      const staleSocket = socket;
      socket = null;
      if (staleSocket) {
        staleSocket.onclose = null;
        staleSocket.close();
      }
      attempt = 0;
      connect();
    };

    connect();
    window.addEventListener('online', onOnline);

    return () => {
      stopped = true;
      window.removeEventListener('online', onOnline);
      if (retry) window.clearTimeout(retry);
      clearHeartbeat();
      if (socket) {
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'unsubscribe', gameId }));
        }
        socket.close();
      }
    };
  }, [gameId, queryClient]);
  
  const { data: schools } = useMacSchools();

  // The raw feed links are often provider home or search pages. The server
  // resolves playable audio and returns only real watch destinations. Request
  // media only when this game has a radio/video link or the alert opened the
  // radio call, so games with no media do not trigger needless network work.
  const needsMedia = Boolean(
    game &&
      gameId &&
      (wantsListen || game.links?.s_audio || game.links?.s_video || game.videoUrl),
  );
  const {
    data: media,
    isLoading: mediaLoading,
    isError: mediaError,
    isFetching: mediaFetching,
    refetch: refetchMedia,
  } = useCachedQuery<GameMedia>({
    queryKey: [`/api/games/${gameId}/media`],
    cacheKey: `/api/games/${gameId}/media`,
    enabled: needsMedia,
    staleTime: 2 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(`/api/games/${encodeURIComponent(gameId ?? '')}/media`),
        { credentials: 'include', signal },
      );
      if (!response.ok) throw new Error(`Game media request failed (${response.status}).`);
      const payload = (await response.json()) as GameMedia;
      // A pending background refresh must not wipe a verified stream that is
      // already on screen.
      const previous = queryClient.getQueryData<GameMedia>([`/api/games/${gameId}/media`]);
      return mergeGameMedia(previous, payload);
    },
    // Stream info can arrive after the first request. Keep checking while the
    // server is still resolving audio, or after a temporary connection error.
    refetchInterval: (query) => {
      const data = query.state.data as GameMedia | undefined;
      if (data?.refreshing) return 2500;
      if (query.state.error && !hasPlayableGameAudio(data)) return 4000;
      return false;
    },
  });

  // A game-start alert opens /games/:id?listen=1. Start the radio stream as
  // soon as the game and its audio source are ready, so one tap on the alert
  // opens the game and starts the broadcast. If a browser blocks sound without
  // a tap, the banner under the header offers a single Listen button.
  const autoListenTried = useRef(false);
  useEffect(() => {
    if (!wantsListen || autoListenTried.current) return;
    if (!game) return;
    const stream = media?.audio;
    // Wait for real stream information. A loading, refreshing or temporarily
    // failed response does not use up the one automatic start attempt.
    if (!stream?.available || !stream.streamUrl) return;
    autoListenTried.current = true;

    const nameFor = (id: string, fallback?: string) =>
      (schools ?? []).find((school) => school.id === id)?.name || fallback || 'Team';
    const title = `${nameFor(game.awayTeamId, game.awayTeamName ?? game.awayTeam)} at ${nameFor(
      game.homeTeamId,
      game.homeTeamName ?? game.homeTeam,
    )}`;

    const radioTrack = radioTrackForGame({ gameId: game.id, title, audio: stream });
    if (!radioTrack) return;
    if (currentTrack?.id === radioTrack.id) {
      if (audioStatus === 'paused' || audioStatus === 'error') resumeAudio();
      return;
    }

    playAudio(radioTrack);
  }, [
    wantsListen,
    game,
    media,
    schools,
    currentTrack,
    audioStatus,
    playAudio,
    resumeAudio,
  ]);

  // Stats for this game on the day it was played. ESPN games carry their own id;
  // MAC games are matched to the ESPN game by teams and date.
  const localDateKey = game
    ? (() => {
        const date = new Date(game.startTime || game.scheduledTime || '');
        if (!Number.isFinite(date.getTime())) return undefined;
        return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
          date.getDate(),
        ).padStart(2, '0')}`;
      })()
    : undefined;
  const {
    data: gameStatsData,
    isLoading: statsLoading,
    isError: statsError,
    isFetching: statsFetching,
    refetch: refetchStats,
  } = useEspnGameStats({
    sportId: game?.sportId,
    eventId: game?.id?.startsWith('espn-') ? game.id : undefined,
    homeTeamName: game?.homeTeamName ?? game?.homeTeam,
    awayTeamName: game?.awayTeamName ?? game?.awayTeam,
    date: localDateKey,
    // Box score data is secondary. Load it when the Stats tab opens, separately
    // from the game record and from media.
    enabled: Boolean(game && game.status !== 'scheduled' && activeTab === 'stats'),
    live: game?.status === 'live',
  });
  const gameStats = gameStatsData?.teams ?? null;
  const playerStats = gameStatsData?.players ?? [];
  
  if (isLoading && !game) {
    return (
      <div className="pb-6 page-enter">
        <PageHero kicker="Game Center" title="Loading Game" watermark="GAME DAY" />
        <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading game details">
          <div className="gd-panel space-y-4 p-4">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-12 w-12 rounded-full" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-12 w-12 rounded-full" />
            </div>
            <Skeleton className="mx-auto h-5 w-2/3" />
            <Skeleton className="mx-auto h-4 w-1/2" />
          </div>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </div>
    );
  }
  
  // Show the last verified copy when a refresh fails. Only show a full error
  // when there is no game to display at all.
  if (error && !game) {
    return (
      <div className="pb-6 page-enter">
        <PageHero
          kicker="Game Center"
          title="Temporarily Unavailable"
          watermark="GAME DAY"
        />
        <div className="p-4">
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>We couldn't load this game right now.</strong>
            <p>Try again in a moment.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void refetchGame()}
                disabled={gameFetching}
                className="gd-btn gd-btn--primary disabled:opacity-60"
              >
                {gameFetching ? "Trying again…" : "Try again"}
              </button>
              <Link href="/scores" className="gd-btn">
                Back to Scores
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!game) {
    // The server answered without a game. Do not claim the game has not
    // started; this may be a wrong ID or a game that is not published yet.
    return (
      <div className="pb-6 page-enter">
        <PageHero kicker="Game Center" title="Game Not Available" watermark="GAME DAY" />
        <div className="p-4">
          <div className="gd-plain-card gd-empty">
            <strong>This game isn't available right now</strong>
            <p>Try again, or check Scores for every game that is listed.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void refetchGame()}
                disabled={gameFetching}
                className="gd-btn gd-btn--primary disabled:opacity-60"
              >
                {gameFetching ? "Trying again…" : "Try again"}
              </button>
              <Link href="/scores" className="gd-btn">
                Open Scores
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }
  
  const staleData = Boolean(game.stale) || Boolean(error);
  const liveTimeSensitive =
    game.status === 'live' || game.status === 'delayed' || game.status === 'suspended';
  const liveDelayed = staleData && liveTimeSensitive;
  const abnormal = isAbnormalStatus(game.status);
  const scheduledStart = new Date(game.startTime || game.scheduledTime || '').getTime();
  const startPassedUnverified =
    game.status === 'scheduled' &&
    Number.isFinite(scheduledStart) &&
    scheduledStart < Date.now() - 30 * 60 * 1000;
  const findSchool = (id?: string, name?: string) => {
    if (!schools) return undefined;
    if (id) {
      const byId = schools.find(s => s.id === id);
      if (byId) return byId;
    }
    const wanted = (name ?? '').trim().toLowerCase();
    if (!wanted) return undefined;
    return schools.find(
      s => s.name.toLowerCase() === wanted || s.shortName.toLowerCase() === wanted,
    );
  };
  const homeSchool = findSchool(game.homeTeamId, game.homeTeamName ?? game.homeTeam);
  const awaySchool = findSchool(game.awayTeamId, game.awayTeamName ?? game.awayTeam);
  
  // Format school names
  const homeName = homeSchool?.name || game.homeTeamName || 'Home Team';
  const awayName = awaySchool?.name || game.awayTeamName || 'Away Team';
  // Same fallback order as the score list, so a team has the same logo on
  // both pages. An event with no school logo shows its sport icon instead of
  // the generic NCAA image.
  const homeLogo =
    game.homeTeamLogo ||
    homeSchool?.logoUrl ||
    resolveExactTeamLogo(game.homeTeamName ?? game.homeTeam) ||
    resolveExactTeamLogo(homeName) ||
    resolveEspnTeamLogo(game.homeTeamName ?? game.homeTeam) ||
    resolveEspnTeamLogo(homeName);
  const awayLogo =
    game.awayTeamLogo ||
    awaySchool?.logoUrl ||
    resolveExactTeamLogo(game.awayTeamName ?? game.awayTeam) ||
    resolveExactTeamLogo(awayName) ||
    resolveEspnTeamLogo(game.awayTeamName ?? game.awayTeam) ||
    resolveEspnTeamLogo(awayName);
  const eventIcon = sportIcon((game.sportId || game.sport || '').toLowerCase());
  const homeIcon = homeLogo ? undefined : eventIcon;
  const awayIcon = awayLogo ? undefined : eventIcon;
  
  // Format game date
  const gameDate = new Date(game.startTime);
  const formattedDate = formatDate(gameDate);
  
  const formattedTime = gameDate.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit'
  });

  const audio = media?.audio ?? null;
  const watchLinks = media?.watch ?? [];
  const trackId = `radio:${game.id}`;
  const radioTrack = radioTrackForGame({
    gameId: game.id,
    title: `${awayName} at ${homeName}`,
    audio,
  });
  const fallbackLink = officialAudioLink(audio);
  const hasCurrentAudio = currentTrack?.id === trackId;
  const audioIsPlaying = hasCurrentAudio && audioStatus === 'playing';
  const audioIsBusy =
    hasCurrentAudio && (audioStatus === 'loading' || audioStatus === 'reconnecting');
  const audioHasError = hasCurrentAudio && audioStatus === 'error';
  const hasListenOption = hasPlayableGameAudio(media);
  // Loading and genuinely unavailable are different states. A cached
  // unavailable answer that is refreshing in the background is still loading.
  const mediaPending =
    needsMedia &&
    !hasListenOption &&
    (mediaLoading || Boolean(media?.refreshing) || (mediaFetching && !mediaError));
  const showGameLinks = Boolean(
    watchLinks.length > 0 ||
      hasListenOption ||
      fallbackLink ||
      (mediaPending && (game.links?.s_audio || wantsListen)),
  );

  const possession = getPossessionSide(game);
  const liveFootball = isFootballGame(game) && game.status === 'live';
  const awayHasPossession = possession === 'away';
  const homeHasPossession = possession === 'home';
  const awayTimeouts = liveFootball ? feedTimeoutCount(game.awayTimeouts) : null;
  const homeTimeouts = liveFootball ? feedTimeoutCount(game.homeTimeouts) : null;

  const actionClass = 'gd-btn gd-btn--primary';

  const handleListen = () => {
    if (!radioTrack) return;
    if (hasCurrentAudio) {
      if (audioIsPlaying || audioIsBusy) pauseAudio();
      else resumeAudio();
      return;
    }
    playAudio(radioTrack);
  };
  
  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={`${sportDisplayName(game.sportId)} · Game Day`}
        title={`${awayName} at ${homeName}`}
        subtitle={[formattedDate, formattedTime, game.location || game.venue]
          .filter(Boolean)
          .join(META_SEPARATOR)}
        watermark="GAME DAY"
      />

      <div className="px-4 pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <GameStatusBadge status={game.status} startPassed={startPassedUnverified} />
          {liveDelayed && <DelayedDataNote timestamp={game.lastUpdated || undefined} />}
        </div>

      {!isLiveActivityFinished(game.status) && (
        <div className="gd-plain-card mb-3 p-3">
          <p className="gd-kicker-text mb-1">Follow Live</p>
          <p className="mb-2 text-xs font-semibold text-gray-600">
            Get live scores, period and clock updates while the app is closed, on the Lock Screen and
            Dynamic Island on iPhone and as an ongoing notification on Android.
          </p>
          <div className="space-y-2">
            <FollowLiveButton game={game} variant="primary" showMessage />
            {isNativeLiveActivityPlatform() && (
              <GameAlertButton game={game} className="w-full" />
            )}
          </div>
        </div>
      )}

      {wantsListen && hasListenOption && audioHasError && (
        <div className="gd-plain-card mb-3 flex items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="gd-kicker-text mb-0.5">Radio Call</p>
            <p className="text-xs font-semibold text-gray-600">
              Tap to start the radio call for this game.
            </p>
          </div>
          <button type="button" onClick={handleListen} className={actionClass}>
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Listen
          </button>
        </div>
      )}

      {wantsListen && mediaPending && (
        <div className="gd-plain-card mb-3 flex items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="gd-kicker-text mb-0.5">Radio Call</p>
            <p className="text-xs font-semibold text-gray-600" role="status">
              Loading radio…
            </p>
          </div>
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      )}

      {wantsListen && mediaError && !mediaPending && !hasListenOption && (
        <div className="gd-plain-card mb-3 flex items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="gd-kicker-text mb-0.5">Radio Call</p>
            <p className="text-xs font-semibold text-gray-600">
              Radio isn't available right now.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refetchMedia()}
            disabled={mediaFetching}
            className={`${actionClass} disabled:opacity-60`}
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            {mediaFetching ? 'Trying again…' : 'Try again'}
          </button>
        </div>
      )}

      {wantsListen && !mediaPending && !mediaError && media && !hasListenOption && (
        <div className="gd-plain-card mb-3 flex flex-wrap items-center justify-between gap-2 p-3 text-xs font-semibold text-gray-600">
          <span>No radio stream is available for this game right now.</span>
          {fallbackLink && (
            <a
              href={fallbackLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className={actionClass}
            >
              {fallbackLink.label}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      
      <Tabs 
        value={activeTab} 
        onValueChange={setActiveTab}
        className="w-full"
      >
        <TabsList className="gd-tabs-list gd-tabs-list--2">
          <TabsTrigger value="overview" className="gd-tab">Overview</TabsTrigger>
          <TabsTrigger value="stats" className="gd-tab">Stats</TabsTrigger>
        </TabsList>
        
        <TabsContent value="overview" className="pt-4">
          <div className="gd-panel mb-5 p-4 text-center">
            <div className="flex justify-between items-center mb-2">
              <div className="text-center w-1/3">
                <div className="mb-2 text-sm font-extrabold italic leading-tight">{awayName}</div>
                <div className="flex justify-center">
                  <LogoPlate
                    src={awayLogo}
                    icon={awayIcon}
                    teamName={awayName}
                    alt={`${awayName} logo`}
                    className="gd-match-plate"
                    loading="eager"
                  />
                </div>
                {liveFootball && (
                  <div className="mt-2 flex h-6 items-center justify-center">
                    {awayHasPossession && (
                      <PossessionFootball
                        className="h-6 w-6"
                        label={`${awayName} has possession`}
                      />
                    )}
                  </div>
                )}
                <div className={`text-4xl font-black italic tabular-nums leading-none ${liveFootball ? "mt-1" : "mt-2"}`}>
                  {game.awayTeamScore ?? game.awayScore ?? "–"}
                </div>
                {awayTimeouts !== null && (
                  <FootballTimeouts teamName={awayName} timeoutsLeft={awayTimeouts} />
                )}
              </div>
              
              <div className="text-lg font-extrabold italic">
                {game.status === 'live' &&
                  (liveDelayed ? (
                    <div className="flex flex-col items-center">
                      <span className="mb-1 text-[11px] font-black uppercase tracking-wider text-amber-800">
                        Delayed
                      </span>
                      <span className="text-center text-xs font-medium text-amber-800">
                        Score may be out of date
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <span
                        className="mb-1 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider"
                        style={{ color: "var(--team-primary)" }}
                      >
                        Live
                        <span className="inline-block h-2 w-2 animate-pulse rounded-full" style={{ background: "var(--team-primary)" }}></span>
                      </span>
                      {game.period && (
                        <span className="text-md font-normal">{formatGamePeriod(game)}</span>
                      )}
                      {game.clock && (
                        <span className="text-md font-normal">{game.clock}</span>
                      )}
                    </div>
                  ))}
                {game.status === 'final' && (
                  <span>Final</span>
                )}
                {game.status === 'scheduled' && (
                  <span className={startPassedUnverified ? 'px-1 text-center text-xs font-semibold text-amber-800' : ''}>
                    {startPassedUnverified ? 'Status not confirmed' : 'VS'}
                  </span>
                )}
                {abnormal && (
                  <div className="flex flex-col items-center px-1 text-sm font-semibold text-amber-800">
                    <span>{gameStatusLabel(game.status)}</span>
                    {game.statusDetail && (
                      <span className="mt-1 text-center text-xs font-normal text-amber-700">
                        {game.statusDetail}
                      </span>
                    )}
                  </div>
                )}
              </div>
              
              <div className="text-center w-1/3">
                <div className="mb-2 text-sm font-extrabold italic leading-tight">{homeName}</div>
                <div className="flex justify-center">
                  <LogoPlate
                    src={homeLogo}
                    icon={homeIcon}
                    teamName={homeName}
                    alt={`${homeName} logo`}
                    className="gd-match-plate"
                    loading="eager"
                  />
                </div>
                {liveFootball && (
                  <div className="mt-2 flex h-6 items-center justify-center">
                    {homeHasPossession && (
                      <PossessionFootball
                        className="h-6 w-6"
                        label={`${homeName} has possession`}
                      />
                    )}
                  </div>
                )}
                <div className={`text-4xl font-black italic tabular-nums leading-none ${liveFootball ? "mt-1" : "mt-2"}`}>
                  {game.homeTeamScore ?? game.homeScore ?? "–"}
                </div>
                {homeTimeouts !== null && (
                  <FootballTimeouts teamName={homeName} timeoutsLeft={homeTimeouts} />
                )}
              </div>
            </div>
          </div>
          
          {/* Game situation */}
          {game.situation && (
            <div className="gd-plain-card mb-4 p-3">
              <p className="gd-kicker-text mb-1" style={{ fontSize: 10 }}>Last Play</p>
              <p className="text-sm font-semibold">{game.situation}</p>
            </div>
          )}
          
          {/* Real video destinations and in-app audio. Nothing is drawn for a
              feed link that has no destination. */}
          {showGameLinks && (
            <div className="mt-5">
              <h3 className="mb-2 text-base font-extrabold italic">Game Links</h3>
              <div className="flex flex-wrap gap-3">
                {watchLinks.map((link) => {
                  return (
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
                  );
                })}

                {mediaPending && (game.links?.s_audio || wantsListen) && (
                  <span className={actionClass}>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Loading audio…
                  </span>
                )}

                {hasListenOption && (
                  <button
                    type="button"
                    onClick={handleListen}
                    aria-pressed={audioIsPlaying || audioIsBusy}
                    className={actionClass}
                  >
                    {audioIsBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : audioIsPlaying ? (
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : audioHasError ? (
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : hasCurrentAudio ? (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {audioIsBusy
                      ? audioStatus === 'reconnecting'
                        ? 'Reconnecting…'
                        : 'Connecting…'
                      : audioIsPlaying
                        ? 'Pause Audio'
                        : audioHasError
                          ? 'Try Audio Again'
                          : hasCurrentAudio
                            ? 'Resume Audio'
                            : 'Listen Live'}
                  </button>
                )}

                {fallbackLink && (!hasListenOption || audioHasError) && (
                  <a
                    href={fallbackLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={hasListenOption ? 'gd-btn' : actionClass}
                  >
                    {fallbackLink.label}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}

              </div>

              {hasListenOption && audioHasError && (
                <p className="mt-2 text-xs text-muted-foreground">
                  The stream didn't start. Try again or open the official listening link.
                </p>
              )}

              {!hasListenOption && !mediaPending && audio?.note && (
                <p className="mt-2 text-xs text-muted-foreground">{audio.note}</p>
              )}
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="stats" className="pt-4">
          <div className="gd-panel p-4">
            <h3 className="mb-4 text-lg font-extrabold italic">Game Statistics</h3>

            {statsLoading && !gameStats && playerStats.length === 0 && (
              <Skeleton className="h-40 w-full" />
            )}

            {!statsLoading && statsError && !gameStats && playerStats.length === 0 && (
              <div className="gd-plain-card p-3" role="alert">
                <p className="text-sm font-semibold text-gray-800">
                  Stats aren't available right now.
                </p>
                <button
                  type="button"
                  onClick={() => void refetchStats()}
                  disabled={statsFetching}
                  className="gd-btn mt-3 disabled:opacity-60"
                >
                  {statsFetching ? 'Trying again…' : 'Try again'}
                </button>
              </div>
            )}

            {!statsLoading && !statsError && !gameStats && playerStats.length === 0 && (
              <div className="gd-empty py-6">
                <p className="text-center text-muted-foreground mb-4">
                  {game.status === 'scheduled'
                    ? startPassedUnverified
                      ? 'The start time has passed. No verified status or stats are available yet.'
                      : 'This game has not started. Stats will appear after play begins.'
                    : game.status === 'live'
                      ? 'Live stats are not available yet.'
                      : game.status === 'final'
                        ? 'Stats are not available for this game.'
                        : isAbnormalStatus(game.status)
                          ? 'Stats are not available for this game.'
                          : 'Stats are not available for this game.'}
                </p>
                {!(game.status === 'scheduled' && !startPassedUnverified) && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => void refetchStats()}
                      disabled={statsFetching}
                      className="gd-btn disabled:opacity-60"
                    >
                      {statsFetching ? 'Trying again…' : 'Try again'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {!statsLoading && (gameStats || playerStats.length > 0) && (
              <>
                {gameStats && <GameStatsComparison teams={gameStats} sportId={game.sportId} />}
                <PlayerStats groups={playerStats} />
              </>
            )}
          </div>
        </TabsContent>
        

      </Tabs>
      </div>
    </div>
  );
};

const STAT_LABELS: Record<string, string> = {
  'fieldGoalsMade-fieldGoalsAttempted': 'Field Goals',
  fieldGoalPct: 'Field Goal %',
  'threePointFieldGoalsMade-threePointFieldGoalsAttempted': '3-Pointers',
  threePointFieldGoalPct: '3-Point %',
  'freeThrowsMade-freeThrowsAttempted': 'Free Throws',
  freeThrowPct: 'Free Throw %',
  totalRebounds: 'Rebounds',
  avgRebounds: 'Rebounds',
  offensiveRebounds: 'Off. Rebounds',
  defensiveRebounds: 'Def. Rebounds',
  avgPoints: 'Points',
  avgAssists: 'Assists',
  avgSteals: 'Steals',
  avgBlocks: 'Blocks',
  avgTeamTurnovers: 'Team Turnovers',
  avgTotalTurnovers: 'Total Turnovers',
  assists: 'Assists',
  steals: 'Steals',
  blocks: 'Blocks',
  turnovers: 'Turnovers',
  fouls: 'Fouls',
  pointsInPaint: 'Points in Paint',
  fastBreakPoints: 'Fast Break Points',
  totalYards: 'Total Yards',
  netPassingYards: 'Passing Yards',
  passingYards: 'Passing Yards',
  rushingYards: 'Rushing Yards',
  rushingAttempts: 'Rushing Attempts',
  completionAttempts: 'Completions / Attempts',
  yardsPerPass: 'Yards Per Pass',
  yardsPerRushAttempt: 'Yards Per Rush',
  firstDowns: 'First Downs',
  thirdDownEff: 'Third Down',
  fourthDownEff: 'Fourth Down',
  totalPenaltiesYards: 'Penalties / Yards',
  penalties: 'Penalties',
  fumblesLost: 'Fumbles Lost',
  interceptions: 'Interceptions',
  possessionTime: 'Possession Time',
  shots: 'Shots',
  shotsOnGoal: 'Shots On Goal',
  cornerKicks: 'Corner Kicks',
  saves: 'Saves',
  yellowCards: 'Yellow Cards',
  redCards: 'Red Cards',
  records: 'Record',
};

function statLabel(name: string): string {
  if (STAT_LABELS[name]) return STAT_LABELS[name];
  return name
    .replace(/-/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Sport-specific order for the team comparison table. Stats ESPN sends that are
// not listed here follow the known ones, so a new feed field is not hidden.
const GAME_STAT_ORDER: Record<string, string[]> = {
  football: [
    'firstDowns',
    'totalYards',
    'netPassingYards',
    'completionAttempts',
    'yardsPerPass',
    'rushingYards',
    'rushingAttempts',
    'yardsPerRushAttempt',
    'thirdDownEff',
    'fourthDownEff',
    'turnovers',
    'fumblesLost',
    'interceptions',
    'totalPenaltiesYards',
    'possessionTime',
  ],
  mbball: [
    'fieldGoalPct',
    'threePointFieldGoalPct',
    'freeThrowPct',
    'avgPoints',
    'avgRebounds',
    'avgAssists',
    'avgSteals',
    'avgBlocks',
    'turnovers',
    'avgTotalTurnovers',
    'fouls',
    'pointsInPaint',
    'fastBreakPoints',
  ],
  wbball: [
    'fieldGoalPct',
    'threePointFieldGoalPct',
    'freeThrowPct',
    'avgPoints',
    'avgRebounds',
    'avgAssists',
    'avgSteals',
    'avgBlocks',
    'turnovers',
    'avgTotalTurnovers',
    'fouls',
    'pointsInPaint',
    'fastBreakPoints',
  ],
  baseball: ['hits', 'runs', 'errors', 'leftOnBase', 'walks', 'strikeouts', 'homeRuns', 'stolenBases'],
  softball: ['hits', 'runs', 'errors', 'leftOnBase', 'walks', 'strikeouts', 'homeRuns', 'stolenBases'],
  wsoc: ['shots', 'shotsOnGoal', 'cornerKicks', 'fouls', 'saves', 'offsides', 'yellowCards', 'redCards'],
  wvball: ['kills', 'errors', 'totalAttempts', 'hittingPercentage', 'assists', 'serviceAces', 'digs', 'blocks'],
  fhockey: ['shots', 'shotsOnGoal', 'penaltyCorners', 'fouls', 'saves', 'greenCards', 'yellowCards'],
  wlax: ['shots', 'shotsOnGoal', 'groundBalls', 'drawControls', 'causedTurnovers', 'saves', 'fouls'],
};

/** Blank, "--" and "N/A" mean the feed has no number, not zero. */
function isMissingStatValue(value: string | undefined | null): boolean {
  if (value === undefined || value === null) return true;
  const text = String(value).trim();
  return text === '' || /^(?:-+|—|N\/A|NA|null|undefined)$/i.test(text);
}

// Side-by-side team stats for one game.
const GameStatsComparison: React.FC<{ teams: TeamGameStats[]; sportId?: string }> = ({ teams, sportId }) => {
  const home = teams.find((team) => team.homeAway === 'home') ?? teams[0];
  const away = teams.find((team) => team.homeAway === 'away') ?? teams[1];
  if (!home || !away) return null;

  const awayValues = new Map(away.stats.map((stat) => [stat.name, stat.value]));
  const homeValues = new Map(home.stats.map((stat) => [stat.name, stat.value]));
  const skip = new Set([
    'teamTurnovers',
    'totalTurnovers',
    'technicalFouls',
    'totalTechnicalFouls',
    'largestLead',
    'leadChanges',
    'leadPercentage',
  ]);
  const order = (sportId && GAME_STAT_ORDER[sportId]) || [];
  const rank = (name: string) => {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  };
  const names = Array.from(new Set([...order, ...home.stats.map((stat) => stat.name)])).filter(
    (name) =>
      !skip.has(name) &&
      (homeValues.has(name) || awayValues.has(name)) &&
      !(isMissingStatValue(homeValues.get(name)) && isMissingStatValue(awayValues.get(name))),
  );
  names.sort((a, b) => rank(a) - rank(b));
  const rows = names.slice(0, 18).map((name) => ({
    name,
    home: homeValues.get(name),
    away: awayValues.get(name),
  }));

  if (rows.length === 0) return null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200">
            <th className="py-2 text-left font-medium text-muted-foreground">Stat</th>
            <th className="py-2 text-center font-semibold">{away.name}</th>
            <th className="py-2 text-center font-semibold">{home.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-gray-100">
              <td className="py-1.5 pr-2 text-muted-foreground">{statLabel(row.name)}</td>
              <td className="py-1.5 text-center">
                {isMissingStatValue(row.away) ? '—' : row.away}
              </td>
              <td className="py-1.5 text-center font-medium">
                {isMissingStatValue(row.home) ? '—' : row.home}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        A dash means the feed did not report that number.
      </p>
    </div>
  );
};

const playerStatTeamKey = (group: PlayerStatGroup) => `${group.homeAway}:${group.teamName}`;

// One table per team and per stat type: the values and labels come from ESPN.
const PlayerStats: React.FC<{ groups: PlayerStatGroup[] }> = ({ groups }) => {
  const tableRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  // A chip click sets the active chip at once. Keep scroll tracking quiet until
  // that smooth scroll stops, so the chip does not flicker past other tables.
  const jumpingRef = useRef(false);
  const scrollStopTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const main = tableRefs.current[0]?.closest('main');
    if (!main) return;
    let frame = 0;

    const syncActiveGroup = () => {
      frame = 0;
      if (jumpingRef.current) return;
      const mainTop = main.getBoundingClientRect().top;
      const atBottom = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
      let nextIndex: number | null = null;
      for (let index = 0; index < groups.length; index++) {
        const element = tableRefs.current[index];
        if (!element) continue;
        if (element.getBoundingClientRect().top <= mainTop + 24) nextIndex = index;
        else break;
      }
      if (atBottom) nextIndex = groups.length - 1;
      // Above the first table, keep the last choice. The team chip then still
      // sets which team a stat chip jumps to after the reader scrolls back up.
      if (nextIndex === null) return;
      setActiveIndex((current) => (current === nextIndex ? current : nextIndex));
    };

    const onScroll = () => {
      if (jumpingRef.current) {
        if (scrollStopTimerRef.current) window.clearTimeout(scrollStopTimerRef.current);
        scrollStopTimerRef.current = window.setTimeout(() => {
          jumpingRef.current = false;
          scrollStopTimerRef.current = null;
        }, 150);
        return;
      }
      if (!frame) frame = requestAnimationFrame(syncActiveGroup);
    };

    main.addEventListener('scroll', onScroll, { passive: true });
    syncActiveGroup();
    return () => {
      main.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
      if (scrollStopTimerRef.current) {
        window.clearTimeout(scrollStopTimerRef.current);
        scrollStopTimerRef.current = null;
      }
    };
  }, [groups]);

  if (groups.length === 0) return null;

  const activeGroup = activeIndex !== null ? groups[activeIndex] : null;
  const activeTeam = activeGroup ? playerStatTeamKey(activeGroup) : null;
  const activeCategory = activeGroup?.title ?? null;
  const teams = Array.from(
    new Map(groups.map((group) => [playerStatTeamKey(group), group.teamName])).entries(),
  ).map(([key, name]) => ({ key, name }));
  const categories = Array.from(
    new Set(groups.map((group) => group.title).filter((title): title is string => Boolean(title))),
  );

  const jumpToGroup = (groupIndex: number) => {
    const target = tableRefs.current[groupIndex];
    if (!target) return;
    jumpingRef.current = true;
    setActiveIndex(groupIndex);
    // Clear the flag even when the table is already at the top and no scroll fires.
    if (scrollStopTimerRef.current) window.clearTimeout(scrollStopTimerRef.current);
    scrollStopTimerRef.current = window.setTimeout(() => {
      jumpingRef.current = false;
      scrollStopTimerRef.current = null;
    }, 200);
    target.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const jumpToTeam = (teamKey: string) => {
    const index = groups.findIndex((group) => playerStatTeamKey(group) === teamKey);
    if (index >= 0) jumpToGroup(index);
  };

  // Keep the chosen team when it has this stat type. Otherwise use the first team that does.
  const jumpToCategory = (category: string) => {
    const sameTeam = activeTeam
      ? groups.findIndex(
          (group) => playerStatTeamKey(group) === activeTeam && group.title === category,
        )
      : -1;
    const index = sameTeam >= 0 ? sameTeam : groups.findIndex((group) => group.title === category);
    if (index >= 0) jumpToGroup(index);
  };

  const chipClass = (active: boolean) =>
    `inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen focus-visible:ring-offset-1 ${
      active
        ? 'border-macgreen bg-macgreen text-white'
        : 'border-gray-200 bg-white text-macnavy hover:border-macgreen hover:bg-green-50'
    }`;

  return (
    <div className="mt-8 space-y-4">
      <h3 className="text-xl font-semibold">Player Statistics</h3>
      {(teams.length > 1 || categories.length > 1) && (
        <nav aria-label="Jump to player statistics" className="space-y-1.5">
          {teams.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Team
              </span>
              {teams.map((team) => {
                const active = activeTeam === team.key;
                return (
                  <button
                    key={team.key}
                    type="button"
                    onClick={() => jumpToTeam(team.key)}
                    aria-current={active ? 'true' : undefined}
                    className={chipClass(active)}
                  >
                    {team.name}
                  </button>
                );
              })}
            </div>
          )}
          {categories.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Stat
              </span>
              {categories.map((category) => {
                const active = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => jumpToCategory(category)}
                    aria-current={active ? 'true' : undefined}
                    className={chipClass(active)}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          )}
        </nav>
      )}
      <div className="space-y-6">
        {groups.map((group, groupIndex) => (
          <div
            key={`${group.teamName}-${group.title ?? ''}-${groupIndex}`}
            ref={(element) => {
              tableRefs.current[groupIndex] = element;
            }}
            className="scroll-mt-3 rounded-lg border border-gray-200 overflow-hidden"
          >
            <div className="flex items-baseline justify-between gap-2 bg-gray-50 px-3 py-2 text-sm">
              <span className="shrink-0 font-semibold text-macnavy">
                {group.title || group.teamName}
              </span>
              {group.title && (
                <span className="min-w-0 truncate text-xs font-medium text-gray-500">
                  {group.teamName}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="py-2 pl-3 pr-2 text-left font-medium text-muted-foreground">Player</th>
                    {group.labels.map((label, index) => (
                      <th
                        key={`${label}-${index}`}
                        className="py-2 px-2 text-center font-medium text-muted-foreground whitespace-nowrap"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.players.map((player) => (
                    <tr key={player.name} className="border-b border-gray-100 last:border-0">
                      <td className="py-1.5 pl-3 pr-2 whitespace-nowrap">
                        {player.jersey && <span className="text-gray-400 mr-1">{player.jersey}</span>}
                        {player.name}
                        {player.position && (
                          <span className="text-gray-400 ml-1 text-xs">{player.position}</span>
                        )}
                      </td>
                      {player.values.map((value, index) => (
                        <td key={index} className="py-1.5 px-2 text-center whitespace-nowrap">
                          {isMissingStatValue(value) ? '—' : value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/** Real timeouts left from the feed, or null when the feed has no value. */
function feedTimeoutCount(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

// Three bars like a scoreboard: filled bars are the timeouts each team has left.
// The count comes only from the live feed, so it is never guessed.
const FootballTimeouts: React.FC<{ teamName: string; timeoutsLeft: number }> = ({
  teamName,
  timeoutsLeft,
}) => {
  const bars = Math.max(3, timeoutsLeft);
  const label = `${teamName}: ${timeoutsLeft} ${timeoutsLeft === 1 ? "timeout" : "timeouts"} left`;
  return (
    <div
      className="mt-2 flex items-center justify-center gap-1"
      role="img"
      aria-label={label}
      title={label}
    >
      <span className="text-[10px] font-semibold uppercase leading-none tracking-wide text-gray-500">
        TO
      </span>
      {Array.from({ length: bars }, (_, index) => (
        <span
          key={index}
          className={`h-1.5 w-3 rounded-full ${index < timeoutsLeft ? "bg-macgreen" : "bg-gray-300"}`}
        />
      ))}
    </div>
  );
};

// Helper component to display game status
const GameStatusBadge: React.FC<{ status: string; startPassed?: boolean }> = ({ status, startPassed = false }) => {
  let color = '';
  let label = '';
  
  switch (status) {
    case 'scheduled':
      color = startPassed ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800';
      label = startPassed ? 'Status not confirmed' : 'Upcoming';
      break;
    case 'live':
      color = 'bg-green-100 text-green-800';
      label = 'Live';
      break;
    case 'final':
      color = 'bg-gray-100 text-gray-800';
      label = 'Final';
      break;
    case 'postponed':
      color = 'bg-yellow-100 text-yellow-800';
      label = 'Postponed';
      break;
    case 'cancelled':
      color = 'bg-red-100 text-red-800';
      label = 'Canceled';
      break;
    case 'delayed':
      color = 'bg-yellow-100 text-yellow-800';
      label = 'Delayed';
      break;
    case 'suspended':
      color = 'bg-orange-100 text-orange-800';
      label = 'Suspended';
      break;
    default:
      color = 'bg-gray-100 text-gray-800';
      label = status;
  }
  
  return (
    <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${color}`}>
      {label}
    </span>
  );
};

export default GameDetails;