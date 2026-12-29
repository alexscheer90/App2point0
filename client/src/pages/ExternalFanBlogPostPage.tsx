import { Link, useParams } from "wouter";
import SafeImage from "@/components/SafeImage";
import { ExternalLink, RefreshCw } from "lucide-react";
import { FAN_BLOG_SOURCES, type FanBlogBlock } from "@shared/fanBlogs";
import { Skeleton } from "@/components/ui/skeleton";
import BackLink from "../components/BackLink";
import PageHero from "../components/PageHero";
import { useFanBlogPost } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";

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
 * One post from an outside fan blog, read inside the app from the blog's RSS
 * feed. The original post link is always shown.
 */
export default function ExternalFanBlogPostPage() {
  const params = useParams<{ source?: string; slug?: string }>();
  const source = FAN_BLOG_SOURCES.find((item) => item.id === params.source);
  const backHref = source ? `/blogs?blog=${encodeURIComponent(source.id)}` : "/blogs";
  const {
    data: post,
    isLoading,
    isError,
    refetch,
  } = useFanBlogPost(source?.id, params.slug);

  if (isLoading) {
    return (
      <div className="pb-6 page-enter" aria-label="Loading fan blog post">
        <div className="px-4 pt-3">
          <BackLink fallback={backHref} label="Fan Blogs" />
        </div>
        <PageHero
          kicker={source?.name ?? "Fan Blogs"}
          title="Fan Blog"
          subtitle="Loading this post from the blog feed."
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

  if (isError || !post) {
    return (
      <div className="pb-6 page-enter">
        <div className="px-4 pt-3">
          <BackLink fallback={backHref} label="Fan Blogs" />
        </div>
        <PageHero
          kicker={source?.name ?? "Fan Blogs"}
          title="Fan Blog"
          subtitle="Independent MAC coverage from around the web."
          watermark="FAN BLOG"
        />
        <div className="p-4">
          <div className="gd-plain-card gd-empty">
            <strong>Fan blog post not available</strong>
            <p>
              {source
                ? `${source.name} did not send this post right now. You can try again or open the original blog.`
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
                  <a
                    href={source.siteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gd-btn gd-btn--primary"
                  >
                    Open {source.name}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-6 page-enter">
      <div className="px-4 pt-3">
        <BackLink fallback={backHref} label="Fan Blogs" />
      </div>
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
        </article>

        <div className="gd-plain-card mt-4">
          <div className="gd-padded">
            <p className="text-xs leading-relaxed text-muted-foreground">
              This post was written by {post.author} and comes from {post.sourceName} on{" "}
              {post.platform}.
            </p>
            <a
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="gd-btn gd-btn--primary w-full"
            >
              Read on {post.platform}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
