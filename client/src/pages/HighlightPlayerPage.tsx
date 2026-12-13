import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import { Link, useParams } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { useHighlights } from "../hooks/useHighlights";


function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * One highlight video, played inside the app. The YouTube player stays in this
 * window, and the back link returns to the highlights feed.
 */
export default function HighlightPlayerPage() {
  const { videoId } = useParams();
  const { data: videos, isLoading } = useHighlights();
  const video = (videos ?? []).find((item) => item.videoId === videoId);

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
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-black">
            <iframe
              src={`https://www.youtube.com/embed/${video.videoId}`}
              title={video.title}
              className="aspect-video w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>

          <h2 className="mt-4 text-lg font-semibold leading-snug" style={{ color: MAC_NAVY }}>
            {video.title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatDate(video.publishedAt)} · Get Some MACtion on YouTube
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
