import { Link, useParams } from "wouter";
import { useEffect, useRef, useState } from "react";
import SafeImage from "@/components/SafeImage";
import { ExternalLink, RefreshCw } from "lucide-react";
import { FAN_BLOG_SOURCES, type FanBlogBlock } from "@shared/fanBlogs";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import { useFanBlogPost } from "../hooks/useFanBlogs";
import { useArticleOpener } from "../hooks/useArticleOpener";
import { formatDate } from "../lib/formatDate";
import {
  isSafePublisherUrl,
  openPublisherExternal,
  openPublisherInApp,
} from "../lib/publisherBrowser";

function Block({ block }: { block: FanBlogBlock }) {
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

type BrowserState = "idle" | "opening" | "opened" | "failed";

/**
 * One post from an outside fan blog. A shared link opens the original post
 * automatically in the shared in-app browser; feed taps bypass this page and
 * open the browser over Fan Blogs so the reader's scroll position is kept.
 */
export default function ExternalFanBlogPostPage() {
  const params = useParams<{ source?: string; slug?: string }>();
  const source = FAN_BLOG_SOURCES.find((item) => item.id === params.source);
  const openArticle = useArticleOpener();
  const {
    data: post,
    isLoading,
    refetch,
  } = useFanBlogPost(source?.id, params.slug);
  const [browserState, setBrowserState] = useState<BrowserState>("idle");
  const attemptedRef = useRef<string | null>(null);
  const postUrl = post && isSafePublisherUrl(post.url) ? post.url.trim() : null;

  useEffect(() => {
    if (!postUrl) {
      attemptedRef.current = null;
      setBrowserState("idle");
      return;
    }
    if (attemptedRef.current === postUrl) return;
    attemptedRef.current = postUrl;
    let cancelled = false;
    setBrowserState("opening");
    void openPublisherInApp(postUrl).then((opened) => {
      if (!cancelled) setBrowserState(opened ? "opened" : "failed");
    });
    return () => {
      cancelled = true;
    };
  }, [postUrl]);

  const retryBrowser = async () => {
    if (!postUrl) return;
    setBrowserState("opening");
    const opened = await openPublisherInApp(postUrl);
    setBrowserState(opened ? "opened" : "failed");
  };

  const openExternal = () => {
    if (!postUrl) return;
    setBrowserState(openPublisherExternal(postUrl) ? "opened" : "failed");
  };

  if (isLoading && !post) {
    return (
      <div className="pb-6 page-enter" aria-label="Loading fan blog post">
        <PageHero
          kicker={source?.name ?? "Fan Blogs"}
          title="Fan Blog"
          watermark="FAN BLOG"
        />
        <div className="p-4">
          <div className="gd-plain-card gd-padded">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-7 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-full" />
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className={item === 3 ? "h-4 w-2/3" : "h-4 w-full"} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="pb-6 page-enter">
        <PageHero
          kicker={source?.name ?? "Fan Blogs"}
          title="Fan Blog"
          watermark="FAN BLOG"
        />
        <div className="p-4">
          <div className="gd-plain-card gd-empty">
            <strong>Fan blog post not available</strong>
            <p>
              {source
                ? "We couldn't load this post right now. Try again, or open the original blog in the in-app browser."
                : "This fan blog is not available."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {source && (
                <>
                  <button
                    type="button"
                    onClick={() => refetch()}
                    className="gd-btn"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void openArticle({
                        url: source.siteUrl,
                        external: true,
                        label: source.name,
                      })
                    }
                    className="gd-btn gd-btn--primary"
                  >
                    Open on {source.name}
                  </button>
                </>
              )}
              <Link href="/blogs" className="gd-btn">
                Back to Fan Blogs
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const failed = browserState === "failed";
  const opened = browserState === "opened";
  const opening = browserState === "opening" || browserState === "idle";

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={post.schoolLabel || "Fan Blogs"}
        title="Fan Blog"
        subtitle={`${post.sourceName} · ${post.platform}`}
        watermark="FAN BLOG"
      />

      <div className="p-4">
        <div className="gd-plain-card mb-4" role={failed ? "alert" : undefined}>
          <div className="gd-padded">
            <p className="text-xs leading-relaxed text-muted-foreground">
              This post was written by {post.author} and comes from {post.sourceName} on{" "}
              {post.platform}.
            </p>
            <p
              className={`mt-2 text-sm font-medium ${failed ? "text-amber-800" : ""}`}
              aria-live="polite"
            >
              {!postUrl
                ? "This post has no usable publisher link. The preview stays below."
                : failed
                  ? `The in-app browser could not open the full post on ${post.platform}. Try again, or use the external browser.`
                  : opened
                    ? `The full post opened on ${post.platform} in the in-app browser.`
                    : `Opening the full post on ${post.platform}…`}
            </p>
            {postUrl && (
              <div className="mt-3 flex flex-col gap-2">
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
            )}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <ShareButton
                url={`/blogs/${post.sourceId}/${post.slug}`}
                title={`${post.title} - Mobile #MACtion`}
                description={post.excerpt}
              />
              <Link href="/blogs" className="gd-btn">
                Back to Fan Blogs
              </Link>
            </div>
          </div>
        </div>

        <article className="gd-plain-card">
          <header className="gd-article-head">
            <div className="gd-article-tags">
              {post.schoolId ? (
                <Link
                  href={`/schools/${post.schoolId}`}
                  className="gd-article-tag gd-article-tag--accent"
                >
                  {post.schoolLabel}
                </Link>
              ) : (
                <span className="gd-article-tag gd-article-tag--accent">
                  {post.schoolLabel}
                </span>
              )}
              <span className="gd-article-tag">{post.sourceName}</span>
              <span className="gd-article-tag">{post.platform}</span>
            </div>

            <h1 className="gd-article-title mt-2.5">{post.title}</h1>
            <p className="gd-article-excerpt">{post.excerpt}</p>

            <p className="gd-article-meta">
              <span>By {post.author}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDate(post.publishedAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{post.readMinutes} min read</span>
            </p>
          </header>

          <div className="gd-article-body">
            {post.blocks.map((block, index) => (
              <Block key={`${post.id}-${index}`} block={block} />
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
