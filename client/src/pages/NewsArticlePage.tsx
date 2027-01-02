import SafeImage from "@/components/SafeImage";
import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";
import { isAllowedAppPath } from "../lib/appDeepLink";
import { isSafePublisherUrl, openPublisherInApp } from "../lib/publisherBrowser";
import { reportPublisherFailure } from "../lib/publisherBrowserCore";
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
          {block.caption && <figcaption>{block.caption}</figcaption>}
        </figure>
      );
    default:
      return <p>{block.text}</p>;
  }
}

function firstParagraph(blocks: ArticleBlock[]): string | undefined {
  const block = blocks.find((entry) => entry.type === "paragraph");
  return block && block.type === "paragraph" ? block.text : undefined;
}

function fallbackNotice(article: NonNullable<ReturnType<typeof useArticle>["data"]>): string | null {
  if (article.fullText) return null;
  const publisher = article.siteName || article.siteHost || "this publisher";
  switch (article.partialReason) {
    case "permission":
      return `Only the permitted feed excerpt is shown for ${publisher}. The complete story is available at the original source.`;
    case "summary":
      return `${publisher} provides a headline and summary in its feed. Read the complete story at the original source.`;
    case "excerpt":
      return article.sourcePolicy === "authorized-full"
        ? `The complete story isn't available right now, so this is the excerpt from the ${publisher} feed.`
        : `Showing the feed excerpt provided by ${publisher}. Read the complete story at the original source.`;
    default:
      return `The full story isn't available right now. Read the complete story at the original source.`;
  }
}

/**
 * Native Mobile #MACtion article reader.
 *
 * Every story tap lands here. Content comes only from the article API: cached
 * complete text for authorized sources, feed excerpts or summaries for the
 * rest. No publisher page is loaded automatically. The publisher browser opens
 * only when the reader taps the explicit original-source button.
 */
export default function NewsArticlePage() {
  const search = useSearch();
  const searchParams = useMemo(() => new URLSearchParams(search), [search]);
  const articleUrl = useMemo(() => searchParams.get("url")?.trim() || null, [searchParams]);
  const validArticleUrl = isSafePublisherUrl(articleUrl);
  const fromChampionships = searchParams.get("from") === "championships";
  const rawReturnTo = searchParams.get("returnTo");
  const safeReturnTo =
    rawReturnTo &&
    (rawReturnTo === "/" || isAllowedAppPath(rawReturnTo)) &&
    !rawReturnTo.startsWith("/news/article")
      ? rawReturnTo
      : null;
  const returnHref = fromChampionships ? "/championships" : safeReturnTo ?? "/news";
  const returnLabel = fromChampionships
    ? "Return to This Year's Champions"
    : safeReturnTo && safeReturnTo !== "/news"
      ? "Return to previous screen"
      : "Return to the news feed";

  const {
    data: article,
    isError,
    isFetching,
    refetch,
  } = useArticle(validArticleUrl ? articleUrl : null);

  const sourceUrl = (() => {
    if (article && isSafePublisherUrl(article.url)) return article.url.trim();
    return validArticleUrl && articleUrl ? articleUrl : null;
  })();
  const publisher = publisherHostLabel(sourceUrl);
  const displayPublisher = article?.siteName || article?.siteHost || publisher;
  const shareUrl = newsShareTarget({ url: sourceUrl || "", external: false });
  const contentBlocks = article
    ? article.imageUrl &&
      article.blocks[0]?.type === "image" &&
      article.blocks[0].src === article.imageUrl
      ? article.blocks.slice(1)
      : article.blocks
    : [];
  const showSummary = Boolean(article?.summary && contentBlocks.length === 0);
  const notice = article ? fallbackNotice(article) : null;
  const shareDescription =
    firstParagraph(contentBlocks) || article?.summary || article?.title || "News from Mobile #MACtion";

  const openOriginalSource = async () => {
    if (!sourceUrl || !isSafePublisherUrl(sourceUrl)) return;
    const opened = await openPublisherInApp(sourceUrl);
    if (!opened) {
      reportPublisherFailure({
        url: sourceUrl,
        label: displayPublisher,
        reason: "in-app",
      });
    }
  };

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={fromChampionships ? "This Year's Champions" : "MAC News"}
        title={fromChampionships ? "Championship Story" : "News Story"}
        watermark="NEWS"
      />

      <div className="p-4">
        {!validArticleUrl || !articleUrl ? (
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>Story link not available</strong>
            <p>This story link is missing or is not a web address.</p>
            <Link href={returnHref} className="gd-btn gd-btn--primary mt-4">
              {returnLabel}
            </Link>
          </div>
        ) : !article && isError ? (
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>Story couldn't load right now</strong>
            <p>
              Check your connection and try again. You can also read this story
              on {publisher}.
            </p>
            <div className="mt-4 flex flex-col items-stretch gap-2">
              <button
                type="button"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="gd-btn gd-btn--primary min-h-[44px] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                {isFetching ? "Trying again…" : "Retry"}
              </button>
              {sourceUrl && (
                <button
                  type="button"
                  onClick={() => void openOriginalSource()}
                  className="gd-btn min-h-[44px]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Read original story on {publisher}
                </button>
              )}
              <Link href={returnHref} className="gd-btn">
                {returnLabel}
              </Link>
            </div>
          </div>
        ) : !article ? (
          <div className="gd-plain-card gd-padded" aria-label="Loading story">
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : (
          <article className="gd-plain-card">
            <header className="gd-article-head">
              {fromChampionships && <p className="gd-article-kicker">Source</p>}
              <h1 className="gd-article-title">{article.title}</h1>
              <p className="gd-article-meta">
                {[
                  article.author ? `By ${article.author}` : null,
                  displayPublisher,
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

            {notice && (
              <div className="mx-3 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                {notice}
              </div>
            )}

            {(contentBlocks.length > 0 || showSummary) && (
              <div className="gd-article-body" aria-busy={isFetching && !article ? true : undefined}>
                {showSummary ? (
                  <p className="gd-article-excerpt">{article.summary}</p>
                ) : (
                  contentBlocks.map((block, index) => <Block key={index} block={block} />)
                )}
              </div>
            )}

            <div className="gd-article-foot flex flex-wrap gap-2">
              <ShareButton
                url={shareUrl}
                title={`${article.title} - Mobile #MACtion`}
                description={shareDescription}
              />
              <button
                type="button"
                onClick={() => void openOriginalSource()}
                className="gd-btn gd-btn--primary min-h-[44px]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Read original story on {displayPublisher}
              </button>
              <Link href={returnHref} className="gd-btn min-h-[44px]">
                {returnLabel}
              </Link>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
