import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import PageHero from "../components/PageHero";
import React, { useState } from "react";
import { Link, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePodcast } from "../hooks/usePodcast";
import {
  useAudioPlayback,
  useAudioSavedProgress,
  useAudioTransport,
} from "../context/AudioPlayerContext";
import type { PodcastEpisode } from "../services/podcastFeedParser";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  Info,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Download,
  Share2,
  Calendar,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { MAC_PODCASTS } from "../data/macPodcasts";
import { siteUrl } from "../lib/apiBase";
import { podcastTrackForEpisode } from "../lib/audioTracks";
import podcastLogoImg from "../assets/podcast-logo.jpeg";
import {
  episodeProgressKey,
  formatAudioTime,
  resumePositionFor,
  type EpisodeProgress,
} from "@shared/audioPlayback";
import {
  AudioSeekBar,
  AudioSkipButtons,
  PlaybackSpeedSelect,
} from "../components/PlaybackControls";

const DEFAULT_SHOW_ID = "mac-sports-connection";
const DEFAULT_TITLE = "MAC Sports Connection";

function platformStyle(label: string): React.CSSProperties {
  const lower = label.toLowerCase();
  if (lower.includes("spotify")) {
    return { backgroundColor: "#1ED760", color: "#000000" };
  }
  if (lower.includes("apple")) {
    return { backgroundColor: "#9933CC", color: "#ffffff" };
  }
  return { backgroundColor: MAC_NAVY, color: "#ffffff" };
}

function SavedEpisodeProgress({
  progress,
  dark = false,
}: {
  progress?: EpisodeProgress;
  dark?: boolean;
}) {
  if (!progress || (progress.position <= 0 && !progress.completed)) return null;
  const percent =
    progress.duration > 0
      ? Math.min(100, Math.max(0, (progress.position / progress.duration) * 100))
      : 0;
  const resumeAt = resumePositionFor(progress) || progress.position;
  return (
    <div className="mt-2.5">
      <Progress value={percent} className={`h-1.5 ${dark ? "bg-white/20" : ""}`} />
      <div
        className={`mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold ${
          dark ? "text-gray-200" : "text-gray-600"
        }`}
      >
        {progress.completed ? (
          <span className={`episode-badge is-complete ${dark ? "is-dark" : ""}`}>
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Completed
          </span>
        ) : (
          <>
            <span className={`episode-badge ${dark ? "is-dark" : ""}`}>
              <Clock className="h-3 w-3" aria-hidden="true" />
              Resume at {formatAudioTime(resumeAt)}
            </span>
            {progress.duration > 0 && <span>{Math.round(percent)}% played</span>}
          </>
        )}
      </div>
    </div>
  );
}

function CurrentEpisodeControls({
  trackId,
  tone = "dark",
}: {
  trackId: string;
  tone?: "dark" | "light";
}) {
  const { currentTrack, status } = useAudioTransport();
  const { position, duration, rate, seek, skip, setRate } = useAudioPlayback();
  if (!currentTrack || currentTrack.id !== trackId) return null;
  if (status === "error" || status === "idle") return null;
  const activeDuration =
    duration > 0
      ? duration
      : Number(currentTrack.durationSeconds) > 0
        ? Number(currentTrack.durationSeconds)
        : 0;
  const canSeek =
    activeDuration > 0 && (status === "playing" || status === "paused" || status === "ended");
  return (
    <div
      className={`episode-controls mt-3 ${
        tone === "light" ? "episode-controls--light" : ""
      }`}
    >
      {(status === "loading" || status === "reconnecting") && (
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          {status === "reconnecting" ? "Reconnecting…" : "Connecting…"}
        </div>
      )}
      <AudioSeekBar
        position={position}
        duration={activeDuration}
        disabled={!canSeek}
        onSeek={seek}
        label="Seek episode"
        tone={tone}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <AudioSkipButtons onSkip={skip} disabled={!canSeek} tone={tone} />
        <PlaybackSpeedSelect rate={rate} onChange={setRate} compact tone={tone} />
      </div>
    </div>
  );
}

function ShowRateControl() {
  const { rate } = useAudioSavedProgress();
  const { setRate } = useAudioTransport();
  return <PlaybackSpeedSelect rate={rate} onChange={setRate} compact tone="light" />;
}

const PodcastPage = () => {
  const { toast } = useToast();
  const params = useParams();
  const showId = (params.podcastId as string | undefined) || DEFAULT_SHOW_ID;
  const show = MAC_PODCASTS.find((item) => item.id === showId);
  const isMacSportsConnection = showId === DEFAULT_SHOW_ID;
  const pageTitle = isMacSportsConnection ? DEFAULT_TITLE : show?.name || "Podcast";
  const fallbackLogo = isMacSportsConnection ? podcastLogoImg : undefined;

  const [expandedEpisode, setExpandedEpisode] = useState<string | null>(null);
  const [episodeNotice, setEpisodeNotice] = useState<string | null>(null);
  const [dismissedAlert, setDismissedAlert] = useState<string | null>(null);

  const {
    currentTrack,
    status: audioStatus,
    errorMessage,
    play: playAudio,
    pause: pauseAudio,
    resume: resumeAudio,
  } = useAudioTransport();
  const savedProgress = useAudioSavedProgress();

  const {
    info,
    featuredEpisode,
    regularEpisodes,
    totalEpisodes,
    isLoading,
    error,
    refetch,
    isFetching,
  } = usePodcast(showId, show?.episodeTitleIncludes);

  const externalFallbackUrl =
    (show?.links ?? []).find((link) => !link.internal)?.url ?? null;

  const episodeTrackId = (episodeId: string) => `podcast:${episodeProgressKey(showId, episodeId)}`;

  const trackForEpisode = (episode: PodcastEpisode) =>
    podcastTrackForEpisode({
      showId,
      showName: show?.name || pageTitle,
      host: show?.host || info?.author || pageTitle,
      fallbackArtworkUrl: info?.imageUrl || fallbackLogo,
      episode,
      externalUrl: externalFallbackUrl || episode.audioUrl || undefined,
      externalLabel: externalFallbackUrl ? "Open show page" : "Open episode audio",
    });

  const episodeState = (episode: PodcastEpisode) => {
    const trackId = episodeTrackId(episode.id);
    const isCurrent = currentTrack?.id === trackId;
    const isBusy =
      isCurrent && (audioStatus === "loading" || audioStatus === "reconnecting");
    const isPlaying = isCurrent && audioStatus === "playing";
    const isError = isCurrent && audioStatus === "error";
    const isActive = isPlaying || isBusy;
    const saved = savedProgress.episodes[episodeProgressKey(showId, episode.id)];
    const resumeAt = resumePositionFor(saved);
    const label = isBusy
      ? audioStatus === "reconnecting"
        ? "Reconnecting…"
        : "Connecting…"
      : isPlaying
        ? "Pause"
        : isError
          ? "Try again"
          : isCurrent && audioStatus === "ended"
            ? "Play again"
            : isCurrent && audioStatus === "paused"
              ? "Resume"
              : saved?.completed
                ? "Play again"
                : resumeAt > 0
                  ? `Resume · ${formatAudioTime(resumeAt)}`
                  : "Play";
    const ariaLabel = isActive
      ? `Pause ${episode.title}`
      : isError
        ? `Try ${episode.title} again`
        : `Play ${episode.title}`;
    return { trackId, isCurrent, isBusy, isPlaying, isError, isActive, saved, resumeAt, label, ariaLabel };
  };

  const togglePlay = (episode: PodcastEpisode) => {
    setDismissedAlert(null);
    setEpisodeNotice(null);
    if (!episode.audioUrl) {
      setEpisodeNotice(
        "This episode has no in-app audio link. Open the show page or the original feed to listen.",
      );
      return;
    }
    const track = trackForEpisode(episode);
    const isCurrent = currentTrack?.id === track.id;
    if (isCurrent) {
      if (
        audioStatus === "playing" ||
        audioStatus === "loading" ||
        audioStatus === "reconnecting"
      ) {
        pauseAudio();
        return;
      }
      // Paused continues in place, error retries from the saved place, ended restarts.
      resumeAudio();
      return;
    }
    playAudio(track);
  };

  const toggleExpandEpisode = (episodeId: string) => {
    setExpandedEpisode(expandedEpisode === episodeId ? null : episodeId);
  };

  const sharePodcast = (episode?: PodcastEpisode) => {
    // Share the public show page, never the phone shell's local address.
    const showPath =
      showId === DEFAULT_SHOW_ID
        ? "/podcast"
        : `/podcasts/${encodeURIComponent(showId)}`;
    const shareUrl = siteUrl(showPath);
    const shareData = {
      title: episode ? `${pageTitle} - ${episode.title}` : pageTitle,
      text: episode
        ? episode.description
        : show?.description || "A MAC podcast from Mobile #MACtion",
      url: shareUrl,
    };

    if (navigator.share) {
      navigator.share(shareData).catch((shareError) => {
        if (shareError instanceof Error && shareError.name === "AbortError") return;
        console.log("Error sharing:", shareError);
      });
      return;
    }

    navigator.clipboard
      .writeText(shareData.url)
      .then(() => {
        toast({
          title: "Link Copied",
          description: "Podcast link copied to clipboard",
        });
      })
      .catch((copyError) => console.error("Failed to copy:", copyError));
  };

  const externalLinks = (show?.links ?? []).filter((link) => !link.internal);

  const top = (
    <>
      <PageHero
        kicker={show?.schoolLabel || "MAC Podcasts"}
        title={pageTitle}
        subtitle={show ? `${show.host}${show.archived ? " · Archived show" : ""}` : undefined}
        watermark="PODCAST"
      />
    </>
  );

  if (!show) {
    return (
      <div className="pb-6 page-enter">
        {top}
        <div className="p-4">
          <div className="gd-plain-card gd-empty">
            <Info className="mx-auto mb-2 h-8 w-8 text-gray-400" aria-hidden="true" />
            <strong>Podcast not found</strong>
            <p>This show is not in the podcast list.</p>
            <Link href="/podcasts" className="gd-btn gd-btn--primary">
              Back to Podcasts
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const hasPodcastContent = Boolean(
    info || featuredEpisode || regularEpisodes.length > 0 || totalEpisodes > 0,
  );

  if (isLoading && !hasPodcastContent) {
    return (
      <div className="pb-6 page-enter">
        {top}
        <div className="p-4">
          <div className="gd-plain-card gd-padded">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="mt-2 h-8 w-full" />
            <Skeleton className="mt-2 h-20 w-full" />
            <Skeleton className="mt-2 h-20 w-full" />
            <Skeleton className="mt-2 h-20 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !hasPodcastContent) {
    return (
      <div className="pb-6 page-enter">
        {top}
        <div className="p-4">
          <div className="gd-plain-card gd-empty">
            <Info className="mx-auto mb-2 h-9 w-9 text-red-500" aria-hidden="true" />
            <strong>Podcast unavailable</strong>
            <p>We couldn't load this show's episodes right now.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="gd-btn gd-btn--primary disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
              {isFetching ? "Trying again…" : "Try again"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const featuredImage = featuredEpisode?.imageUrl || info?.imageUrl || fallbackLogo;
  const aboutImage = info?.imageUrl || fallbackLogo;

  const showErrorKey =
    currentTrack &&
    currentTrack.category === "podcast" &&
    currentTrack.progressKey?.startsWith(`${showId}::`) &&
    audioStatus === "error"
      ? `${currentTrack.id}:error`
      : null;
  const activeAlert =
    showErrorKey && dismissedAlert !== showErrorKey
      ? {
          kind: "error" as const,
          message: errorMessage || "The in-app player could not play this episode.",
          url: currentTrack?.externalUrl || externalFallbackUrl,
          label: currentTrack?.externalLabel || "Open external player",
        }
      : episodeNotice
        ? {
            kind: "notice" as const,
            message: episodeNotice,
            url: externalFallbackUrl,
            label: "Open show page",
          }
        : null;

  const featuredState = featuredEpisode ? episodeState(featuredEpisode) : null;

  return (
    <div className="pb-6 page-enter">
      {top}

      {activeAlert && (
        <div
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
          role="alert"
        >
          <span>{activeAlert.message}</span>
          <div className="flex items-center gap-2">
            {activeAlert.url && (
              <a
                href={activeAlert.url}
                target="_blank"
                rel="noopener noreferrer"
                className="gd-btn gd-btn--primary"
              >
                <ExternalLink className="mr-1 h-3 w-3" aria-hidden="true" />
                {activeAlert.label}
              </a>
            )}
            <button
              type="button"
              className="gd-btn"
              onClick={() => {
                if (showErrorKey) setDismissedAlert(showErrorKey);
                setEpisodeNotice(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <Tabs defaultValue="episodes" className="w-full">
        <TabsList className="gd-tabs-list">
          <TabsTrigger value="episodes" className="gd-tab">
            Episodes
          </TabsTrigger>
          <TabsTrigger value="about" className="gd-tab">
            About
          </TabsTrigger>
          <TabsTrigger value="subscribe" className="gd-tab">
            More
          </TabsTrigger>
        </TabsList>

        <TabsContent value="episodes" className="px-4 pt-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600">
            <span>Progress is saved on this device. No account needed.</span>
            <ShowRateControl />
          </div>

          {featuredEpisode && featuredState && (
            <div className="mb-6">
              <h2 className="mb-3 flex items-center text-lg font-semibold">
                <Headphones className="mr-2 h-4 w-4" style={{ color: MAC_GREEN }} />
                Latest Episode
              </h2>

              <div className="gd-panel">
                <div
                  className="p-4 text-white"
                  style={{
                    background:
                      "linear-gradient(135deg, var(--bar-top) 0%, var(--team) 52%, var(--team-deep) 100%)",
                  }}
                >
                  <div className="mb-4 flex items-center">
                    <div className="mr-4 flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/60 bg-white/15">
                      {featuredImage ? (
                        <SafeImage
                          src={featuredImage}
                          alt={`${pageTitle} artwork`}
                          fallbackKind="brand"
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <Headphones className="h-7 w-7 text-white" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xl font-extrabold italic uppercase leading-tight">
                        {featuredEpisode.title}
                      </h3>
                      <p className="mt-1 flex flex-wrap items-center text-sm text-gray-200">
                        <Calendar className="mr-1 h-3 w-3" />
                        {featuredEpisode.date}
                        <span className="mx-2">•</span>
                        <Clock className="mr-1 h-3 w-3" />
                        {featuredEpisode.duration}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-gray-300">
                        {show.name}
                        {show.host ? ` · ${show.host}` : ""}
                      </p>
                    </div>
                  </div>

                  <p className="mb-3 text-sm text-gray-200">{featuredEpisode.description}</p>

                  <SavedEpisodeProgress progress={featuredState.saved} dark />
                  {featuredState.isCurrent && (
                    <CurrentEpisodeControls trackId={featuredState.trackId} />
                  )}

                  <div className="mt-4 flex justify-between">
                    <button
                      type="button"
                      className="gd-btn"
                      onClick={() => togglePlay(featuredEpisode)}
                    >
                      {featuredState.isBusy ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : featuredState.isPlaying ? (
                        <Pause className="mr-2 h-4 w-4" aria-hidden="true" />
                      ) : featuredState.isError ? (
                        <RotateCw className="mr-2 h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                      )}
                      {featuredState.label}
                    </button>

                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-[44px] min-w-[44px] p-0 text-white hover:bg-white/10"
                        aria-label="Open episode audio"
                        disabled={!featuredEpisode.audioUrl}
                        onClick={() =>
                          featuredEpisode.audioUrl &&
                          window.open(featuredEpisode.audioUrl, "_blank", "noopener,noreferrer")
                        }
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-[44px] min-w-[44px] p-0 text-white hover:bg-white/10"
                        aria-label="Share episode"
                        onClick={() => sharePodcast(featuredEpisode)}
                      >
                        <Share2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {regularEpisodes.length > 0 ? (
              regularEpisodes.map((episode) => {
                const state = episodeState(episode);
                return (
                  <div key={episode.id} className="gd-plain-card overflow-hidden">
                    <div className="p-4">
                      <div className="flex justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold leading-snug" style={{ color: MAC_NAVY }}>
                            {episode.title}
                          </h3>
                          <p className="mt-1 flex flex-wrap items-center text-xs text-muted-foreground">
                            <Calendar className="mr-1 h-3 w-3" />
                            {episode.date}
                            <span className="mx-2">•</span>
                            <Clock className="mr-1 h-3 w-3" />
                            {episode.duration}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-gray-500">
                            {show.name}
                            {show.host ? ` · ${show.host}` : ""}
                          </p>
                          <SavedEpisodeProgress progress={state.saved} />
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-11 w-11 min-h-[44px] min-w-[44px] rounded-full p-0"
                            aria-label={state.ariaLabel}
                            onClick={() => togglePlay(episode)}
                          >
                            {state.isBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : state.isPlaying ? (
                              <Pause className="h-4 w-4" aria-hidden="true" />
                            ) : state.isError ? (
                              <RotateCw className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Play className="h-4 w-4" aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-11 w-11 min-h-[44px] min-w-[44px] rounded-full p-0"
                            aria-label={
                              expandedEpisode === episode.id
                                ? `Hide details for ${episode.title}`
                                : `Show details for ${episode.title}`
                            }
                            aria-expanded={expandedEpisode === episode.id}
                            onClick={() => toggleExpandEpisode(episode.id)}
                          >
                            {expandedEpisode === episode.id ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {expandedEpisode === episode.id && (
                        <div className="mt-3 border-t border-gray-100 pt-3">
                          <p className="mb-3 text-sm text-muted-foreground">
                            {episode.description}
                          </p>

                          {state.isCurrent && (
                            <CurrentEpisodeControls trackId={state.trackId} tone="light" />
                          )}

                          <div className="mt-3 flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!episode.audioUrl}
                              onClick={() =>
                                episode.audioUrl &&
                                window.open(episode.audioUrl, "_blank", "noopener,noreferrer")
                              }
                            >
                              <Download className="mr-1 h-3 w-3" /> Download
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => sharePodcast(episode)}
                            >
                              <Share2 className="mr-1 h-3 w-3" /> Share
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="gd-plain-card gd-empty">
                <strong>
                  {totalEpisodes > 0 ? "No episodes match this show filter" : "No episodes yet"}
                </strong>
                <p>
                  {totalEpisodes > 0
                    ? "This shared feed has episodes, but none match the title of this show. Other shows from the feed are not listed here."
                    : "No episodes available."}
                </p>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="about" className="px-4 pt-4">
          <div className="gd-plain-card p-4">
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--line)] bg-macnavy">
                {aboutImage ? (
                  <SafeImage
                    src={aboutImage}
                    alt={pageTitle}
                    fallbackKind="brand"
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <Headphones className="h-7 w-7 text-white" aria-hidden="true" />
                )}
              </div>
              <div>
                <h2 className="text-xl font-bold">{show.name}</h2>
                <p className="text-sm text-muted-foreground">{show.host}</p>
              </div>
            </div>

            <p className="mb-4 text-gray-700">{info?.description || show.description}</p>

            <div>
              <h3
                className="mb-1 text-sm font-extrabold italic uppercase tracking-wide"
                style={{ color: MAC_NAVY }}
              >
                Release schedule
              </h3>
              <p className="text-sm text-gray-700">
                New episodes appear here when the show publishes them.
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="subscribe" className="px-4 pt-4">
          <div className="gd-plain-card overflow-hidden">
            <div className="gd-padded border-b-2 border-[var(--line)]">
              <h2 className="text-xl">More from {show.name}</h2>
            </div>
            {externalLinks.length > 0 ? (
              externalLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-plain-row"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-md border-2 border-[var(--line)]"
                      style={platformStyle(link.label)}
                      aria-hidden="true"
                    >
                      <Headphones className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-extrabold" style={{ color: MAC_NAVY }}>
                      {link.label}
                    </span>
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                </a>
              ))
            ) : (
              <p className="gd-empty">
                This show has no other links listed right now.
              </p>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default PodcastPage;
