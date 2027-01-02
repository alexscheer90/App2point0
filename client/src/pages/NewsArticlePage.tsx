import SafeImage from "@/components/SafeImage";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";
import {
  hasNativeArticleReader,
  isSafePublisherUrl,
  openPublisherExternal,
  openPublisherInApp,
} from "../lib/publisherBrowser";
import { getNewsReaderMode, peekNewsReaderMode } from "../lib/newsReaderMode";
import { isAllowedAppPath } from "../lib/appDeepLink";
import { publisherHostLabel, type NewsReaderMode } from "@shared/newsReader";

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

function firstParagraph(blocks: ArticleBlock[]): string | undefined {
  const block = blocks.find((entry) => entry.type === "paragraph");
  return block && block.type === "paragraph" ? block.text : undefined;
}

type BrowserState = "idle" | "opening" | "opened" | "failed";

/**
 * Article reader with two modes:
 * 1. The existing themed full-article reader when the source is allowlisted
 *    and NEWS_READER_MODE=full authorizes full reproduction.
 * 2. Immediate automatic launch in the shared in-app browser for every other
 *    story. The publisher's ads, subscription prompts and paywall stay intact.
 *
 * If the in-app browser cannot open, the reader gets Retry plus an optional
 * "Open in External Browser" fallback. The app WebView is never sent to a
 * publisher page.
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
  const publisher = publisherHostLabel(articleUrl);
  const nativeReader = hasNativeArticleReader(articleUrl);

  const [readerMode, setReaderMode] = useState<NewsReaderMode | null>(() =>
    nativeReader ? peekNewsReaderMode() : "summary",
  );
  const [browserState, setBrowserState] = useState<BrowserState>("idle");
  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    attemptedRef.current = null;
    setBrowserState("idle");
    setReaderMode(nativeReader ? peekNewsReaderMode() : "summary");
  }, [articleUrl, nativeReader]);

  useEffect(() => {
    if (!nativeReader || readerMode !== null) return;
    let cancelled = false;
    void getNewsReaderMode().then((mode) => {
      if (!cancelled) setReaderMode(mode);
    });
    return () => {
      cancelled = true;
    };
  }, [nativeReader, readerMode]);

  const shouldFetchArticle = Boolean(nativeReader && readerMode === "full" && articleUrl);
  const {
    data: article,
    isLoading,
    isError,
    isFetching,
  } = useArticle(shouldFetchArticle ? articleUrl : null);

  const browserTarget = (() => {
    if (!isSafePublisherUrl(articleUrl)) return null;
    if (!nativeReader) return articleUrl;
    if (readerMode === "summary") return articleUrl;
    if (readerMode === "full") {
      if (article?.summaryOnly) {
        return isSafePublisherUrl(article.url) ? article.url.trim() : articleUrl;
      }
      if (isError) return articleUrl;
    }
    return null;
  })();

  useEffect(() => {
    if (!browserTarget) return;
    if (attemptedRef.current === browserTarget) return;
    attemptedRef.current = browserTarget;
    let cancelled = false;
    setBrowserState("opening");
    void openPublisherInApp(browserTarget).then((opened) => {
      if (!cancelled) setBrowserState(opened ? "opened" : "failed");
    });
    return () => {
      cancelled = true;
    };
  }, [browserTarget]);

  const retryBrowser = async () => {
    if (!browserTarget) return;
    setBrowserState("opening");
    const opened = await openPublisherInApp(browserTarget);
    setBrowserState(opened ? "opened" : "failed");
  };

  const openExternal = () => {
    if (!browserTarget) return;
    setBrowserState(openPublisherExternal(browserTarget) ? "opened" : "failed");
  };

  const showThemedReader = Boolean(
    validArticleUrl && nativeReader && readerMode === "full" && article && !article.summaryOnly,
  );
  const shareUrl = newsShareTarget({ url: browserTarget || articleUrl || "", external: false });
  const displayPublisher = browserTarget
    ? article?.siteName || article?.siteHost || publisherHostLabel(browserTarget)
    : publisher;
  const contentBlocks = article
    ? article.imageUrl &&
      article.blocks[0]?.type === "image" &&
      article.blocks[0].src === article.imageUrl
      ? article.blocks.slice(1)
      : article.blocks
    : [];
  const failed = browserState === "failed";
  const opened = browserState === "opened";
  const opening = browserState === "opening" || browserState === "idle";

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={fromChampionships ? "This Year's Champions" : "MAC News"}
        title={
          fromChampionships
            ? "Championship Story"
            : nativeReader && readerMode === "full"
              ? "News Story"
              : "Publisher Story"
        }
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
        ) : browserTarget ? (
          <article className="gd-plain-card" role={failed ? "alert" : undefined}>
            <header className="gd-article-head">
              <p className="gd-article-kicker">Publisher page</p>
              <h1 className="gd-article-title">
                {failed
                  ? `Couldn't open the story on ${displayPublisher}`
                  : opened
                    ? `Story opened on ${displayPublisher}`
                    : `Opening story on ${displayPublisher}…`}
              </h1>
              <p className="gd-article-meta">
                {failed
                  ? "The in-app browser could not open this page. Try again, or open it in your external browser."
                  : "The complete original publisher page opens in the in-app browser. Its ads, subscription prompts and paywall stay as published."}
              </p>
            </header>

            <div className="gd-padded">
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void retryBrowser()}
                  disabled={opening}
                  className="gd-btn gd-btn--primary min-h-[44px] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${opening ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  {failed ? "Retry" : opened ? "Open again" : "Opening…"}
                </button>
                <button
                  type="button"
                  onClick={openExternal}
                  className="gd-btn min-h-[44px]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open in External Browser
                </button>
              </div>
              <div className="gd-article-foot mt-3 flex flex-wrap gap-2">
                <ShareButton
                  url={shareUrl}
                  title={`${displayPublisher} story - Mobile #MACtion`}
                  description={`Read this story from ${displayPublisher} on Mobile #MACtion.`}
                />
                <Link href={returnHref} className="gd-btn gd-btn--primary">
                  {returnLabel}
                </Link>
              </div>
            </div>
          </article>
        ) : showThemedReader && article ? (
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
              <Link href={returnHref} className="gd-btn gd-btn--primary">
                {returnLabel}
              </Link>
            </div>
          </article>
        ) : nativeReader &&
          (readerMode === null || (readerMode === "full" && (isLoading || isFetching) && !article)) ? (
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
          <div className="gd-plain-card gd-empty" role="alert">
            <strong>Story preview not available in the app</strong>
            <p>
              We couldn't load this story right now. Open the original publisher
              page or return to the previous screen.
            </p>
            <div className="mt-4 flex flex-col items-stretch gap-2">
              <button
                type="button"
                onClick={() => void retryBrowser()}
                className="gd-btn gd-btn--primary min-h-[44px]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={openExternal}
                className="gd-btn min-h-[44px]"
              >
                Open in External Browser
              </button>
              <Link href={returnHref} className="gd-btn">
                {returnLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
