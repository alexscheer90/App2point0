import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import PageHero from "../components/PageHero";
import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePodcast } from "../hooks/usePodcast";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import type { PodcastEpisode } from "../services/podcastFeedParser";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Headphones,
  Info,
  Pause,
  Play,
  RefreshCw,
  Share2,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { MAC_PODCASTS } from "../data/macPodcasts";
import { siteUrl } from "../lib/apiBase";
import podcastLogoImg from "../assets/podcast-logo.jpeg";

const DEFAULT_SHOW_ID = "mac-sports-connection";
const DEFAULT_TITLE = "MAC Sports Connection";

function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  const hours = Math.floor(mins / 60);
  if (hours > 0) {
    return `${hours}:${String(mins % 60).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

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

const PodcastPage = () => {
  const { toast } = useToast();
  const params = useParams();
  const showId = (params.podcastId as string | undefined) || DEFAULT_SHOW_ID;
  const show = MAC_PODCASTS.find((item) => item.id === showId);
  const isMacSportsConnection = showId === DEFAULT_SHOW_ID;
  const pageTitle = isMacSportsConnection ? DEFAULT_TITLE : show?.name || "Podcast";
  const fallbackLogo = isMacSportsConnection ? podcastLogoImg : undefined;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingEpisode, setPlayingEpisode] = useState<string | null>(null);
  const [expandedEpisode, setExpandedEpisode] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioFallback, setAudioFallback] = useState<{ title: string; url: string | null } | null>(null);
  const {
    pause: pauseGlobalAudio,
    status: globalAudioStatus,
    currentTrack: globalTrack,
  } = useAudioPlayer();
  const externalFallbackUrl = (show?.links ?? []).find((link) => !link.internal)?.url ?? null;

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

  // Create one audio element for this page's episodes.
  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();

      audioRef.current.addEventListener("timeupdate", () => {
        if (!audioRef.current) return;
        const time = audioRef.current.currentTime;
        const duration = audioRef.current.duration;
        setCurrentTime(time);
        setProgress(
          Number.isFinite(duration) && duration > 0
            ? (time / duration) * 100
            : 0,
        );
      });

      audioRef.current.addEventListener("loadedmetadata", () => {
        if (!audioRef.current) return;
        setAudioDuration(Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : 0);
      });

      audioRef.current.addEventListener("ended", () => {
        setPlayingEpisode(null);
      });

      audioRef.current.addEventListener("error", () => {
        setPlayingEpisode(null);
        setAudioFallback({
          title: audioRef.current?.src ? "this episode" : "this episode",
          url: externalFallbackUrl,
        });
      });
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [externalFallbackUrl]);

  // A live radio stream in the global player and a podcast episode must not
  // play at the same time.
  useEffect(() => {
    if (globalAudioStatus === "playing" && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlayingEpisode(null);
    }
  }, [globalAudioStatus]);

  const togglePlay = (episode: PodcastEpisode) => {
    if (playingEpisode === episode.id) {
      audioRef.current?.pause();
      setPlayingEpisode(null);
      return;
    }

    if (!episode.audioUrl || !audioRef.current) {
      setAudioFallback({ title: episode.title, url: externalFallbackUrl || episode.audioUrl || null });
      toast({
        title: "Playback Error",
        description: "This episode has no audio link. Open the show page to listen instead.",
        variant: "destructive",
      });
      return;
    }

    if (globalTrack) pauseGlobalAudio();
    setAudioFallback(null);
    const audio = audioRef.current;
    audio.pause();
    audio.src = episode.audioUrl;
    setProgress(0);
    setCurrentTime(0);
    setAudioDuration(0);
    setPlayingEpisode(episode.id);
    audio.play().catch((playError) => {
      if (playError instanceof Error && playError.name === "AbortError") return;
      console.error("Error playing audio:", playError);
      setPlayingEpisode(null);
      setAudioFallback({ title: episode.title, url: externalFallbackUrl || episode.audioUrl || null });
      toast({
        title: "Playback Error",
        description: "Unable to play this episode here. Open the external player instead.",
        variant: "destructive",
      });
    });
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

  return (
    <div className="pb-6 page-enter">
      {top}

      {audioFallback && (
        <div
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
          role="alert"
        >
          <span>
            The in-app player could not play {audioFallback.title}.
          </span>
          <div className="flex items-center gap-2">
            {audioFallback.url && (
              <a
                href={audioFallback.url}
                target="_blank"
                rel="noopener noreferrer"
                className="gd-btn gd-btn--primary"
              >
                <ExternalLink className="mr-1 h-3 w-3" aria-hidden="true" />
                Open external player
              </a>
            )}
            <button type="button" className="gd-btn" onClick={() => setAudioFallback(null)}>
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
          {featuredEpisode && (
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
                      <h3 className="text-xl font-extrabold italic uppercase leading-tight">{featuredEpisode.title}</h3>
                      <p className="mt-1 flex flex-wrap items-center text-sm text-gray-200">
                        <Calendar className="mr-1 h-3 w-3" />
                        {featuredEpisode.date}
                        <span className="mx-2">•</span>
                        <Clock className="mr-1 h-3 w-3" />
                        {featuredEpisode.duration}
                      </p>
                    </div>
                  </div>

                  <p className="mb-4 text-sm text-gray-200">{featuredEpisode.description}</p>

                  {playingEpisode === featuredEpisode.id && (
                    <div className="mb-3">
                      <Progress value={progress} className="h-2 bg-white/20" />
                      <div className="mt-1 flex justify-between text-xs text-gray-300">
                        <span>{formatTime(currentTime)}</span>
                        <span>{formatTime(audioDuration)}</span>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <button
                      type="button"
                      className="gd-btn"
                      onClick={() => togglePlay(featuredEpisode)}
                    >
                      {playingEpisode === featuredEpisode.id ? (
                        <>
                          <Pause className="mr-2 h-4 w-4" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="mr-2 h-4 w-4" /> Play
                        </>
                      )}
                    </button>

                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-white hover:bg-white/10"
                        aria-label="Open episode audio"
                        onClick={() => window.open(featuredEpisode.audioUrl, "_blank")}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-white hover:bg-white/10"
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
              regularEpisodes.map((episode) => (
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
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-8 rounded-full p-0"
                          aria-label={
                            playingEpisode === episode.id
                              ? `Pause ${episode.title}`
                              : `Play ${episode.title}`
                          }
                          onClick={() => togglePlay(episode)}
                        >
                          {playingEpisode === episode.id ? (
                            <Pause className="h-4 w-4" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 rounded-full p-0"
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

                        {playingEpisode === episode.id && (
                          <div className="mb-3">
                            <Progress value={progress} className="h-2" />
                            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                              <span>{formatTime(currentTime)}</span>
                              <span>{formatTime(audioDuration)}</span>
                            </div>
                          </div>
                        )}

                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => window.open(episode.audioUrl, "_blank")}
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
              ))
            ) : (
              <div className="gd-plain-card gd-empty">
                <strong>{totalEpisodes > 0 ? "No episodes match this show filter" : "No episodes yet"}</strong>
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
