import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import { Link, useParams } from "wouter";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { YoutubePlayer } from "@capgo/capacitor-youtube-player";
import { AlertCircle, Play } from "lucide-react";
import SafeImage from "@/components/SafeImage";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="p-4">
      {isLoading && !video ? (
        <>
          <Skeleton className="aspect-video w-full rounded-lg mb-4" />
          <Skeleton className="h-5 w-3/4 mb-2" />
          <Skeleton className="h-4 w-1/2" />
        </>
      ) : video ? (
        <>
          {isNative ? (
            <div className="relative aspect-video overflow-hidden rounded-lg border border-gray-200 bg-black">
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
                  className="flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-opacity disabled:opacity-60"
                  style={{ backgroundColor: MAC_GREEN }}
                >
                  <Play className="h-7 w-7 fill-current" />
                </button>
                <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">
                  {openingNative
                    ? "Opening video…"
                    : "Tap to open highlight player"}
                </span>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-gray-200 bg-black">
              <iframe
                src={`https://www.youtube.com/embed/${video.videoId}?rel=0`}
                title={video.title}
                className="aspect-video w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}

          {nativeError && (
            <p
              role="alert"
              className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {nativeError}
            </p>
          )}

          <h2 className="mt-4 text-lg font-semibold leading-snug" style={{ color: MAC_NAVY }}>
            {video.title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {[formatDate(video.publishedAt), "Get Some MACtion on YouTube"]
              .filter(Boolean)
              .join(META_SEPARATOR)}
          </p>

          <Link
            href="/highlights"
            className="mt-5 inline-flex w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium"
            style={{ color: MAC_NAVY }}
          >
            Return to the highlight feed
          </Link>
        </>
      ) : (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-md">
          <p className="mb-3 text-muted-foreground">This highlight video is not listed right now.</p>
          <Link href="/highlights" className="text-sm font-medium" style={{ color: MAC_GREEN }}>
            Back to Highlights
          </Link>
        </div>
      )}
    </div>
  );
}
