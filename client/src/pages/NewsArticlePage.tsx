import SafeImage from "@/components/SafeImage";
import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import PublisherBrowserActions from "../components/PublisherBrowserActions";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";
import { hasNativeArticleReader } from "../lib/publisherBrowser";
import { publisherHostLabel } from "@shared/newsReader";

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

function isHttpUrl(url: string | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

function firstParagraph(blocks: ArticleBlock[]): string | undefined {
  const block = blocks.find((entry) => entry.type === "paragraph");
  return block && block.type === "paragraph" ? block.text : undefined;
}

/**
 * News reader with three routes:
 * 1. The existing native full-article reader for permitted native sources.
 * 2. A native publisher preview when summary mode is active, with the
 *    complete story one tap away in the in-app publisher browser.
 * 3. For other publishers, an in-app browser action for the complete original
 *    page. The publisher's ads, subscription prompts and paywall stay intact.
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
  const publisher = publisherHostLabel(articleUrl);
  const nativeReader = hasNativeArticleReader(articleUrl);
  const externalOnly = !nativeReader && isHttpUrl(articleUrl);
  const fallbackText = fromChampionships
    ? "This preview is not available here. Read the complete story on the publisher page or return to This Year's Champions."
    : "This preview is not available here. Read the complete story on the publisher page or return to the news feed.";
  const fallbackLabel = fromChampionships
    ? "Back to This Year's Champions"
    : "Back to News";

  const {
    data: article,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useArticle(nativeReader ? articleUrl : null);
  const fallbackUrl = article?.url || articleUrl || "";
  const shareUrl = newsShareTarget({ url: fallbackUrl, external: false });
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
        title={
          fromChampionships ? "Championship Story" : externalOnly ? "Publisher Story" : "News Story"
        }
        watermark="NEWS"
      />

      <div className="p-4">
        {externalOnly ? (
          <article className="gd-plain-card">
            <header className="gd-article-head">
              <p className="gd-article-kicker">Publisher page</p>
              <h1 className="gd-article-title">Complete story on {publisher}</h1>
              <p className="gd-article-meta">
                The original publisher page opens in the in-app browser. Its ads,
                subscription prompts and paywall stay as published.
              </p>
            </header>

            <div className="gd-padded">
              <PublisherBrowserActions url={articleUrl} label={publisher} />
              <div className="gd-article-foot mt-3 flex flex-wrap gap-2">
                <ShareButton
                  url={shareUrl}
                  title={`${publisher} story - Mobile #MACtion`}
                  description={`Read this story from ${publisher} on Mobile #MACtion.`}
                />
                <Link href={returnHref} className="gd-btn gd-btn--primary">
                  {returnLabel}
                </Link>
              </div>
            </div>
          </article>
        ) : isLoading && !article ? (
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
                <span className="font-semibold">
                  {article.siteName || article.siteHost || publisher}
                </span>{" "}
                in the in-app browser.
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
              {isHttpUrl(fallbackUrl) && (
                <div className="w-full">
                  <PublisherBrowserActions
                    url={fallbackUrl}
                    label={article.siteName || article.siteHost || publisher}
                    readLabel={Boolean(article.summaryOnly)}
                  />
                </div>
              )}
              <Link href={returnHref} className="gd-btn gd-btn--primary">
                {returnLabel}
              </Link>
            </div>
          </article>
        ) : (
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>Story preview not available in the app</strong>
            <p>
              {isError
                ? "We couldn't load this story preview right now. Read the original publisher page or try again."
                : fallbackText}
            </p>
            <div className="mt-4 flex w-full max-w-xs flex-col items-stretch gap-2">
              {isHttpUrl(fallbackUrl) && (
                <PublisherBrowserActions url={fallbackUrl} label={publisher} />
              )}
              {articleUrl && nativeReader && (
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="gd-btn min-h-[44px] disabled:opacity-60"
                >
                  {isFetching ? "Trying again…" : "Try again"}
                </button>
              )}
              <Link href={returnHref} className="gd-btn gd-btn--primary">
                {fallbackLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
