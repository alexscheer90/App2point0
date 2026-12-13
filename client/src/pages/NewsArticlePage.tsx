import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";


function formatDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2 className="mt-5 mb-2 text-base font-semibold leading-snug" style={{ color: MAC_NAVY }}>
          {block.text}
        </h2>
      );
    case "list":
      return (
        <ul className="mb-3 list-disc space-y-1 pl-5 text-sm leading-relaxed text-gray-800">
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote
          className="mb-3 border-l-4 pl-3 text-sm italic leading-relaxed text-gray-700"
          style={{ borderColor: MAC_GREEN }}
        >
          {block.text}
        </blockquote>
      );
    case "image":
      return (
        <img
          src={block.src}
          alt={block.alt ?? ""}
          loading="lazy"
          className="my-4 w-full rounded-md border border-gray-200"
        />
      );
    default:
      return <p className="mb-3 text-sm leading-relaxed text-gray-800">{block.text}</p>;
  }
}

/**
 * The full news story, read inside the app. The text comes straight from the
 * school site or By The Belt. When the site does not give the story, the page
 * says so and offers the way back, instead of showing part of it.
 */
export default function NewsArticlePage() {
  const search = useSearch();
  const searchParams = useMemo(() => new URLSearchParams(search), [search]);
  const articleUrl = useMemo(() => searchParams.get("url"), [searchParams]);
  const fromChampionships = searchParams.get("from") === "championships";
  const returnHref = fromChampionships ? "/championships" : "/news";
  const returnLabel = fromChampionships
    ? "Return to the Championship Tracker"
    : "Return to the news feed";
  const fallbackText = fromChampionships
    ? "The full text of this source is not available here. Go back to the Championship Tracker and try another source."
    : "The full text of this story is not available here. Go back to the news feed and try another story.";
  const fallbackLabel = fromChampionships
    ? "Back to the Championship Tracker"
    : "Back to News";
  const { data: article, isLoading } = useArticle(articleUrl);

  return (
    <div className="p-4">
      {isLoading ? (
        <>
          <Skeleton className="mb-3 h-6 w-4/5" />
          <Skeleton className="mb-6 h-4 w-2/5" />
          <Skeleton className="mb-2 h-4 w-full" />
          <Skeleton className="mb-2 h-4 w-full" />
          <Skeleton className="mb-2 h-4 w-5/6" />
          <Skeleton className="mb-2 h-4 w-full" />
          <Skeleton className="mb-2 h-4 w-3/4" />
        </>
      ) : article ? (
        <>
          {fromChampionships && (
            <p
              className="mb-1 text-[10px] font-semibold uppercase tracking-wide"
              style={{ color: MAC_GREEN }}
            >
              Source
            </p>
          )}
          <h2 className="text-xl font-bold leading-tight" style={{ color: MAC_NAVY }}>
            {article.title}
          </h2>
          <p className="mt-1 mb-4 text-xs text-muted-foreground">
            {[formatDate(article.publishedAt), article.siteHost].filter(Boolean).join(" · ")}
          </p>

          <div>
            {article.blocks.map((block, index) => (
              <Block key={index} block={block} />
            ))}
          </div>

          <Link
            href={returnHref}
            className="mt-5 inline-flex w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium"
            style={{ color: MAC_NAVY }}
          >
            {returnLabel}
          </Link>
        </>
      ) : (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-md">
          <p className="mb-3 text-muted-foreground">{fallbackText}</p>
          <Link href={returnHref} className="text-sm font-medium" style={{ color: MAC_GREEN }}>
            {fallbackLabel}
          </Link>
        </div>
      )}
    </div>
  );
}
