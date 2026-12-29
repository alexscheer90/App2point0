import { Link, useParams } from "wouter";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { YoutubePlayer } from "@capgo/capacitor-youtube-player";
import { AlertCircle, Play } from "lucide-react";
import SafeImage from "@/components/SafeImage";
import { Skeleton } from "@/components/ui/skeleton";
import BackLink from "../components/BackLink";
import PageHero from "../components/PageHero";
import { useHighlights } from "../hooks/useHighlights";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";

const NATIVE_PLAYER_ID = "maction-highlight-player";

/**
 * One highlight video, played inside the app. On phones the native YouTube
 * player opens in the app; this avoids the blank embed that iOS WebView shows
 * when YouTube rejects the local capacitor:// origin (error 153). On the web,
 * the official embedded player stays inline in this page.
 */
export default function HighlightPlayerPage() {
  const { videoId } = useParams();
  const { data: videos, isLoading } = useHighlights();
  const video = (videos ?? []).find((item) => item.videoId === videoId);
  const isNative = Capacitor.isNativePlatform();
  const activePlayerRef = useRef(false);
  const [openingNative, setOpeningNative] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);

  useEffect(() => {
    setNativeError(null);
    setOpeningNative(false);
    return () => {
      if (activePlayerRef.current) {
        activePlayerRef.current = false;
        void YoutubePlayer.destroy({ playerId: NATIVE_PLAYER_ID }).catch(
          () => {},
        );
      }
    };
  }, [videoId]);

  const playInNativeApp = async () => {
    if (!video || openingNative) return;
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
          "The video player could not open. Check your connection and try again.",
        );
      }
    } finally {
      setOpeningNative(false);
    }
  };

  return (
    <div className="pb-6 page-enter">
      <div className="px-4 pt-3">
        <BackLink fallback="/highlights" label="Highlights" />
      </div>
      <PageHero
        kicker="Get Some MACtion"
        title="Highlight Reel"
        subtitle="Watch the newest MAC highlight video inside the app."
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
            ) : (
              <div className="gd-video-frame">
                <iframe
                  src={`https://www.youtube.com/embed/${video.videoId}?rel=0`}
                  title={video.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            )}

            <div className="gd-padded border-t-2 border-[var(--line)]">
              {nativeError && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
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

              <Link href="/highlights" className="gd-btn gd-btn--primary mt-1 w-full">
                Return to the highlight feed
              </Link>
            </div>
          </div>
        ) : (
          <div className="gd-plain-card gd-empty">
            <strong>Highlight not listed</strong>
            <p>This highlight video is not listed right now.</p>
            <Link href="/highlights" className="gd-btn gd-btn--primary">
              Back to Highlights
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
