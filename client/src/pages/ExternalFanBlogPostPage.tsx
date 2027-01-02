import { Link, useParams } from "wouter";
import SafeImage from "@/components/SafeImage";
import { ExternalLink, RefreshCw } from "lucide-react";
import { FAN_BLOG_SOURCES, type FanBlogBlock } from "@shared/fanBlogs";
import { Skeleton } from "@/components/ui/skeleton";
import PageHero from "../components/PageHero";
import ShareButton from "../components/ShareButton";
import { useFanBlogPost } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";
import { isSafePublisherUrl, openPublisherInApp } from "../lib/publisherBrowser";
import { reportPublisherFailure } from "../lib/publisherBrowserCore";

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

/**
 * One post from an outside fan blog, read in the themed native reader from the
 * fanBlogService feed preview. No publisher page opens automatically; the
 * original post opens in the in-app browser only when the reader taps the
 * explicit original-source button.
 */
export default function ExternalFanBlogPostPage() {
  const params = useParams<{ source?: string; slug?: string }>();
  const source = FAN_BLOG_SOURCES.find((item) => item.id === params.source);
  const { data: post, isLoading, isFetching, refetch } = useFanBlogPost(source?.id, params.slug);
  const postUrl = post && isSafePublisherUrl(post.url) ? post.url.trim() : null;

  const openOriginal = async (url: string | null, label: string) => {
    if (!url || !isSafePublisherUrl(url)) return;
    const opened = await openPublisherInApp(url);
    if (!opened) {
      reportPublisherFailure({ url, label, reason: "in-app" });
    }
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
                ? "We couldn't load this post right now. Try again, or open the original blog."
                : "This fan blog is not available."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {source && (
                <>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    disabled={isFetching}
                    className="gd-btn"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                  <button
                    type="button"
                    onClick={() => void openOriginal(source.siteUrl, source.name)}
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

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={post.schoolLabel || "Fan Blogs"}
        title="Fan Blog"
        subtitle={`${post.sourceName} · ${post.platform}`}
        watermark="FAN BLOG"
      />

      <div className="p-4">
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

          <div className="gd-article-foot flex flex-wrap gap-2">
            <ShareButton
              url={`/blogs/${post.sourceId}/${post.slug}`}
              title={`${post.title} - Mobile #MACtion`}
              description={post.excerpt}
            />
            {postUrl && (
              <button
                type="button"
                onClick={() => void openOriginal(postUrl, post.sourceName || post.platform)}
                className="gd-btn gd-btn--primary min-h-[44px]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Read original post on {post.platform}
              </button>
            )}
            <Link href="/blogs" className="gd-btn min-h-[44px]">
              Back to Fan Blogs
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}
