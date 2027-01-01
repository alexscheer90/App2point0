import SafeImage from "@/components/SafeImage";
import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "heading":
      return <h2>{block.text}</h2>;
    case "list":
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      );
    case "quote":
      return <blockquote>{block.text}</blockquote>;
    case "image":
      return (
        <figure>
          <SafeImage
            src={block.src}
            alt={block.alt ?? ""}
            fallbackKind="brand"
            loading="lazy"
            referrerPolicy="no-referrer"
            className="gd-article-img"
          />
        </figure>
      );
    default:
      return <p>{block.text}</p>;
  }
}

function sourceHost(url: string | null): string {
  if (!url) return "the publisher";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the publisher";
  }
}

function isHttpUrl(url: string | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

function firstParagraph(blocks: ArticleBlock[]): string | undefined {
  const block = blocks.find((entry) => entry.type === "paragraph");
  return block && block.type === "paragraph" ? block.text : undefined;
}

/**
 * Publisher preview and source link. From 2.2.0 the server returns a short
 * publisher-attributed excerpt by default; the complete story opens on the
 * publisher's own site. When the site does not give a preview, the page says
 * so and links to the original publisher, never an empty article.
 */
export default function NewsArticlePage() {
  const search = useSearch();
  const searchParams = useMemo(() => new URLSearchParams(search), [search]);
  const articleUrl = useMemo(() => searchParams.get("url"), [searchParams]);
  const fromChampionships = searchParams.get("from") === "championships";
  const returnHref = fromChampionships ? "/championships" : "/news";
  const returnLabel = fromChampionships
    ? "Return to This Year's Champions"
    : "Return to the news feed";
  const publisher = sourceHost(articleUrl);
  const fallbackText = fromChampionships
    ? "A preview of this source is not available here. Open the original publisher or go back to This Year's Champions and try another source."
    : "A preview of this story is not available here. Open the original publisher or go back to the news feed and try another story.";
  const fallbackLabel = fromChampionships
    ? "Back to This Year's Champions"
    : "Back to News";
  const {
    data: article,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useArticle(articleUrl);
  const shareUrl = newsShareTarget({ url: article?.url || articleUrl || "", external: false });
  const contentBlocks = article
    ? article.imageUrl &&
      article.blocks[0]?.type === "image" &&
      article.blocks[0].src === article.imageUrl
      ? article.blocks.slice(1)
      : article.blocks
    : [];

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={fromChampionships ? "This Year's Champions" : "MAC News"}
        title={fromChampionships ? "Championship Story" : "News Story"}
        watermark="NEWS"
      />

      <div className="p-4">
        {isLoading && !article ? (
          <div className="gd-plain-card gd-padded" aria-label="Loading story">
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : article ? (
          <article className="gd-plain-card">
            <header className="gd-article-head">
              {fromChampionships && <p className="gd-article-kicker">Source</p>}
              <h1 className="gd-article-title">{article.title}</h1>
              <p className="gd-article-meta">
                {[
                  article.author ? `By ${article.author}` : null,
                  article.siteName || article.siteHost,
                  formatDate(article.publishedAt),
                ]
                  .filter(Boolean)
                  .join(META_SEPARATOR)}
              </p>
            </header>

            {article.imageUrl && (
              <div className="px-3 pt-3">
                <SafeImage
                  src={article.imageUrl}
                  alt={article.title}
                  fallbackKind="brand"
                  loading="eager"
                  referrerPolicy="no-referrer"
                  className="gd-article-img"
                />
              </div>
            )}

            {article.summaryOnly && (
              <p
                className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                role="note"
              >
                Publisher preview. Read the complete story on{" "}
                {isHttpUrl(article.url || articleUrl) ? (
                  <a
                    href={(article.url || articleUrl) as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline"
                  >
                    {article.siteName || article.siteHost || publisher}
                  </a>
                ) : (
                  <span className="font-semibold">
                    {article.siteName || article.siteHost || publisher}
                  </span>
                )}
                .
              </p>
            )}

            <div className="gd-article-body">
              {contentBlocks.map((block, index) => (
                <Block key={index} block={block} />
              ))}
            </div>

            <div className="gd-article-foot flex flex-wrap gap-2">
              <ShareButton
                url={shareUrl}
                title={`${article.title} - Mobile #MACtion`}
                description={firstParagraph(article.blocks) || article.title}
              />
              {isHttpUrl(article.url || articleUrl) && (
                <a
                  href={(article.url || articleUrl) as string}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-btn"
                >
                  Open original on {article.siteHost || publisher}
                </a>
              )}
              <Link href={returnHref} className="gd-btn gd-btn--primary">
                {returnLabel}
              </Link>
            </div>
          </article>
        ) : (
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>Story not available in the app</strong>
            <p>
              {isError
                ? "We couldn't load this story right now. Try again, or open the original publisher."
                : fallbackText}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {isHttpUrl(articleUrl) && (
                <a
                  href={articleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-btn gd-btn--primary"
                >
                  Open original on {publisher}
                </a>
              )}
              {articleUrl && (
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="gd-btn disabled:opacity-60"
                >
                  {isFetching ? "Trying again…" : "Try again"}
                </button>
              )}
              <Link href={returnHref} className="gd-btn">
                {fallbackLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
