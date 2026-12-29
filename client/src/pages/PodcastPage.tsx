import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import BackLink from "../components/BackLink";
import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePodcast } from "../hooks/usePodcast";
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

  const {
    info,
    featuredEpisode,
    regularEpisodes,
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
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const togglePlay = (episode: PodcastEpisode) => {
    if (playingEpisode === episode.id) {
      audioRef.current?.pause();
      setPlayingEpisode(null);
      return;
    }

    if (!episode.audioUrl || !audioRef.current) {
      toast({
        title: "Playback Error",
        description: "This episode has no audio link.",
        variant: "destructive",
      });
      return;
    }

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
      toast({
        title: "Playback Error",
        description: "Unable to play this episode. Please try again.",
        variant: "destructive",
      });
    });
  };

  const toggleExpandEpisode = (episodeId: string) => {
    setExpandedEpisode(expandedEpisode === episodeId ? null : episodeId);
  };

  const sharePodcast = (episode?: PodcastEpisode) => {
    const shareUrl =
      episode?.audioUrl ||
      show?.links.find((link) => !link.internal)?.url ||
      window.location.href;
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

  const renderBack = () => <BackLink fallback="/podcasts" label="Podcasts" />;

  const renderHeading = () => (
    <div className="mb-4">
      <h1 className="text-2xl font-bold" style={{ color: MAC_NAVY }}>
        {isMacSportsConnection ? (
          <>
            <span style={{ color: MAC_GREEN }}>MAC</span> Sports Connection
          </>
        ) : (
          pageTitle
        )}
      </h1>
      {show && (
        <p className="mt-1 text-xs font-medium text-muted-foreground">
          {show.host}
          {show.archived ? " · Archived show" : ""}
        </p>
      )}
    </div>
  );

  if (!show) {
    return (
      <div className="p-4">
        {renderBack()}
        <Card className="p-6 text-center">
          <Info className="mx-auto mb-3 h-10 w-10 text-gray-400" />
          <h2 className="mb-2 text-lg font-bold" style={{ color: MAC_NAVY }}>
            Podcast not found
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            This show is not in the podcast list.
          </p>
          <Link href="/podcasts" className="text-sm font-semibold" style={{ color: MAC_GREEN }}>
            Back to Podcasts
          </Link>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-4">
        {renderBack()}
        {renderHeading()}
        <div className="space-y-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4">
        {renderBack()}
        {renderHeading()}
        <Card className="p-6 text-center">
          <Info className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <h2 className="mb-2 text-xl font-bold">Unable to Load Podcast</h2>
          <p className="mb-4 text-muted-foreground">
            We couldn't load this show's episodes. Please try again later.
          </p>
          <Button onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Retry
          </Button>
        </Card>
      </div>
    );
  }

  const featuredImage = featuredEpisode?.imageUrl || info?.imageUrl || fallbackLogo;
  const aboutImage = info?.imageUrl || fallbackLogo;

  return (
    <div className="p-4">
      {renderBack()}
      {renderHeading()}

      <Tabs defaultValue="episodes" className="mb-6 w-full">
        <TabsList className="mb-4 w-full" style={{ backgroundColor: MAC_NAVY }}>
          <TabsTrigger
            value="episodes"
            className="text-white data-[state=active]:border-b-2 data-[state=active]:border-green-500 data-[state=active]:bg-transparent data-[state=active]:text-white"
          >
            Episodes
          </TabsTrigger>
          <TabsTrigger
            value="about"
            className="text-white data-[state=active]:border-b-2 data-[state=active]:border-green-500 data-[state=active]:bg-transparent data-[state=active]:text-white"
          >
            About
          </TabsTrigger>
          <TabsTrigger
            value="subscribe"
            className="text-white data-[state=active]:border-b-2 data-[state=active]:border-green-500 data-[state=active]:bg-transparent data-[state=active]:text-white"
          >
            More
          </TabsTrigger>
        </TabsList>

        <TabsContent value="episodes">
          {featuredEpisode && (
            <div className="mb-6">
              <h2 className="mb-3 flex items-center text-lg font-semibold">
                <Headphones className="mr-2 h-4 w-4" style={{ color: MAC_GREEN }} />
                Latest Episode
              </h2>

              <Card className="overflow-hidden">
                <div
                  style={{
                    background: `linear-gradient(to right, ${MAC_NAVY}, ${MAC_GREEN})`,
                    padding: "1rem",
                    color: "white",
                  }}
                >
                  <div className="mb-4 flex items-center">
                    <div className="mr-4 flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15">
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
                      <h3 className="text-xl font-semibold leading-snug">{featuredEpisode.title}</h3>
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-white/20 bg-white/10 text-white hover:bg-white/20"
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
                    </Button>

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
              </Card>
            </div>
          )}

          <div className="space-y-3">
            {regularEpisodes.length > 0 ? (
              regularEpisodes.map((episode) => (
                <Card key={episode.id} className="overflow-hidden">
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
                </Card>
              ))
            ) : (
              <Card className="p-6 text-center">
                <p className="text-muted-foreground">No episodes available.</p>
              </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="about">
          <Card className="p-6">
            <div className="mb-4 flex items-center">
              <div className="mr-4 flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-macnavy">
                {aboutImage ? (
                  <SafeImage
                    src={aboutImage}
                    alt={pageTitle}
                    fallbackKind="brand"
                    className="h-full w-full object-cover"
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
              <h3 className="mb-2 font-semibold">Release schedule</h3>
              <p className="text-sm text-gray-700">
                New episodes appear here when the show publishes them.
              </p>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="subscribe">
          <Card className="p-6">
            <h2 className="mb-4 text-xl font-semibold">
              More from {show.name}
            </h2>
            {externalLinks.length > 0 ? (
              <div className="space-y-3">
                {externalLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center rounded-lg border p-3 hover:bg-gray-50"
                  >
                    <div
                      className="mr-3 flex h-10 w-10 items-center justify-center rounded-lg"
                      style={platformStyle(link.label)}
                      aria-hidden="true"
                    >
                      <Headphones className="h-5 w-5" />
                    </div>
                    <span className="font-medium">{link.label}</span>
                    <ExternalLink className="ml-auto h-4 w-4 text-gray-500" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This show has no other links listed right now.
              </p>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default PodcastPage;
