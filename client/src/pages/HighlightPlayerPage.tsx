import { Link, useParams } from "wouter";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { YoutubePlayer } from "@capgo/capacitor-youtube-player";
import { AlertCircle, ExternalLink, Play } from "lucide-react";
import SafeImage from "@/components/SafeImage";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import { useHighlights } from "../hooks/useHighlights";
import { useAudioTransport } from "../context/AudioPlayerContext";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { MAC_YOUTUBE_URL } from "../data/macSocial";
import {
  isYouTubePlayingState,
  youTubeEmbedUrl,
  youTubePlayerStateFromMessage,
  youTubeWatchUrl,
} from "../lib/youtubePlayback";

const NATIVE_PLAYER_ID = "maction-highlight-player";
const EMBED_ID = "maction-highlight-embed";

/**
 * One highlight video, played inside the app. On phones the native YouTube
 * player opens in the app; this avoids the blank embed that iOS WebView shows
 * when YouTube rejects the local capacitor:// origin (error 153). On the web,
 * the official embedded player loads inline only after the reader taps play.
 *
 * Any playing audio is paused before native or embedded video playback begins.
 * The embed's state messages pause audio again if the video starts later.
 */
export default function HighlightPlayerPage() {
  const { videoId } = useParams();
  const { data: videos, isLoading } = useHighlights();
  const video = (videos ?? []).find((item) => item.videoId === videoId);
  const isNative = Capacitor.isNativePlatform();
  const activePlayerRef = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [openingNative, setOpeningNative] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [webStarted, setWebStarted] = useState(false);
  const [youtubePlaying, setYoutubePlaying] = useState(false);
  const { status: audioStatus, pause: pauseAudio } = useAudioTransport();

  useEffect(() => {
    setNativeError(null);
    setOpeningNative(false);
    setWebStarted(false);
    setYoutubePlaying(false);
    iframeRef.current = null;
    return () => {
      if (activePlayerRef.current) {
        activePlayerRef.current = false;
        void YoutubePlayer.destroy({ playerId: NATIVE_PLAYER_ID }).catch(
          () => {},
        );
      }
    };
  }, [videoId]);

  // Keep other audio and the embedded highlight from playing together. The
  // gate button pauses audio before the iframe loads; this also covers the
  // reverse order (starting audio while the video is playing) and late starts.
  useEffect(() => {
    if (!isNative && webStarted && video) {
      const onMessage = (event: MessageEvent) => {
        if (
          event.origin !== "https://www.youtube.com" &&
          event.origin !== "https://www.youtube-nocookie.com"
        ) {
          return;
        }
        const frame = iframeRef.current;
        if (!frame || event.source !== frame.contentWindow) return;
        const state = youTubePlayerStateFromMessage(event.data);
        if (state === null) return;
        const playing = isYouTubePlayingState(state);
        setYoutubePlaying(playing);
        if (playing) pauseAudio();
      };
      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    }
    return undefined;
  }, [isNative, webStarted, video, pauseAudio]);

  useEffect(() => {
    if (!isNative && youtubePlaying && audioStatus === "playing") {
      pauseAudio();
    }
  }, [isNative, youtubePlaying, audioStatus, pauseAudio]);

  const playInNativeApp = async () => {
    if (!video || openingNative) return;
    // Stop radio or a podcast before the native video player takes the audio.
    pauseAudio();
    setNativeError(null);
    setOpeningNative(true);
    activePlayerRef.current = true;
    try {
      await YoutubePlayer.initialize({
        playerId: NATIVE_PLAYER_ID,
        videoId: video.videoId,
        playerSize: { width: 640, height: 360 },
        fullscreen: true,
        playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 0 },
      });
    } catch (error) {
      activePlayerRef.current = false;
      console.error("YouTube player error:", error);
      const message = error instanceof Error ? error.message : "";
      if (!/closed before it was ready/i.test(message)) {
        setNativeError(
          "The video player could not open. Check your connection and try again, or watch on YouTube.",
        );
      }
    } finally {
      setOpeningNative(false);
    }
  };

  const startWebVideo = () => {
    // Pause first, before the official embed can start its own audio.
    pauseAudio();
    setYoutubePlaying(false);
    setWebStarted(true);
  };

  const announceEmbed = (frame: HTMLIFrameElement) => {
    try {
      frame.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: EMBED_ID, channel: "widget" }),
        "https://www.youtube.com",
      );
    } catch {
      // State messages are an enhancement; the gate already paused audio.
    }
  };

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker="Get Some MACtion"
        title="Highlight Reel"
        watermark="HIGHLIGHTS"
      />

      <div className="p-4">
        {isLoading && !video ? (
          <div className="gd-plain-card gd-padded" aria-label="Loading highlight">
            <Skeleton className="aspect-video w-full rounded-lg" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : video ? (
          <div className="gd-plain-card overflow-hidden">
            {isNative ? (
              <div className="gd-video-frame aspect-video">
                <SafeImage
                  src={video.thumbnailUrl}
                  alt=""
                  fallbackKind="brand"
                  className="absolute inset-0 h-full w-full object-cover opacity-60"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                  <button
                    type="button"
                    onClick={() => void playInNativeApp()}
                    disabled={openingNative}
                    aria-label={`Open ${video.title} in the video player`}
                    className="flex h-14 w-14 items-center justify-center rounded-full border-2 shadow-lg transition-opacity disabled:opacity-60"
                    style={{
                      borderColor: "var(--line)",
                      background: "linear-gradient(180deg, var(--hi-top), var(--hi-bot))",
                      color: "var(--team-hi-ink)",
                    }}
                  >
                    <Play className="h-7 w-7 fill-current" />
                  </button>
                  <span className="rounded-full border border-white/25 bg-black/65 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                    {openingNative
                      ? "Opening video…"
                      : "Tap to open highlight player"}
                  </span>
                </div>
              </div>
            ) : webStarted ? (
              <div className="gd-video-frame">
                <iframe
                  ref={iframeRef}
                  src={youTubeEmbedUrl(
                    video.videoId,
                    typeof window !== "undefined" ? window.location.origin : undefined,
                  )}
                  title={video.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={(event) => announceEmbed(event.currentTarget)}
                />
              </div>
            ) : (
              <div className="gd-video-frame aspect-video">
                <SafeImage
                  src={video.thumbnailUrl}
                  alt=""
                  fallbackKind="brand"
                  className="absolute inset-0 h-full w-full object-cover opacity-70"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                  <button
                    type="button"
                    onClick={startWebVideo}
                    aria-label={`Play ${video.title}`}
                    className="flex h-14 w-14 items-center justify-center rounded-full border-2 shadow-lg"
                    style={{
                      borderColor: "var(--line)",
                      background: "linear-gradient(180deg, var(--hi-top), var(--hi-bot))",
                      color: "var(--team-hi-ink)",
                    }}
                  >
                    <Play className="h-7 w-7 fill-current" />
                  </button>
                  <span className="rounded-full border border-white/25 bg-black/65 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                    Tap to play highlight video
                  </span>
                </div>
              </div>
            )}

            <div className="gd-padded border-t-2 border-[var(--line)]">
              {nativeError && (
                <p
                  role="alert"
                  className="mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {nativeError}
                </p>
              )}

              <h2 className="text-base leading-snug">{video.title}</h2>
              <p className="gd-article-meta">
                {[formatDate(video.publishedAt), "Get Some MACtion on YouTube"]
                  .filter(Boolean)
                  .join(META_SEPARATOR)}
              </p>

              <div className="mt-2 grid gap-2">
                <a
                  href={youTubeWatchUrl(video.videoId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-btn w-full"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open on YouTube
                </a>
                <Link href="/highlights" className="gd-btn gd-btn--primary w-full">
                  Return to the highlight feed
                </Link>
              </div>

              <p className="mt-2 text-xs text-muted-foreground">
                Playback uses the official YouTube embed. If the video is unavailable or
                restricted here, open it on YouTube.
              </p>
            </div>
          </div>
        ) : (
          <div className="gd-plain-card gd-empty">
            <strong>Highlight not listed</strong>
            <p>This highlight video is not listed right now.</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <a
                href={MAC_YOUTUBE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gd-btn"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open the MAC YouTube channel
              </a>
              <Link href="/highlights" className="gd-btn gd-btn--primary">
                Back to Highlights
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
