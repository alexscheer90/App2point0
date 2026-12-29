import { Link, useParams } from "wouter";
import SafeImage from "@/components/SafeImage";
import { ChevronLeft, Clock, ExternalLink, RefreshCw } from "lucide-react";
import { FAN_BLOG_SOURCES, type FanBlogBlock } from "@shared/fanBlogs";
import { Skeleton } from "@/components/ui/skeleton";
import { useFanBlogPost } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

function Block({ block }: { block: FanBlogBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2
          className="mt-5 text-lg font-bold leading-snug first:mt-0"
          style={{ color: MAC_NAVY }}
        >
          {block.text}
        </h2>
      );
    case "list":
      return (
        <ul className="list-disc space-y-1 pl-5 text-[15px] leading-7 text-gray-700">
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote
          className="border-l-4 pl-3 text-[15px] italic leading-7 text-gray-700"
          style={{ borderColor: MAC_GREEN }}
        >
          {block.text}
        </blockquote>
      );
    case "image":
      return (
        <figure className="py-1">
          <SafeImage
            src={block.src}
            alt={block.alt ?? ""}
            fallbackKind="brand"
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full min-h-40 rounded-xl border border-gray-200 object-contain"
          />
          {block.caption && (
            <figcaption className="mt-1.5 text-center text-xs leading-relaxed text-gray-500">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    default:
      return <p className="text-[15px] leading-7 text-gray-700">{block.text}</p>;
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
      <div className="p-4 page-enter" aria-label="Loading fan blog post">
        <Skeleton className="mb-3 h-5 w-32" />
        <div className="rounded-2xl bg-macnavy px-4 py-5 shadow-md">
          <Skeleton className="h-5 w-24 rounded-full bg-white/20" />
          <Skeleton className="mt-3 h-7 w-5/6 bg-white/20" />
          <Skeleton className="mt-2 h-4 w-full bg-white/15" />
          <Skeleton className="mt-1 h-4 w-2/3 bg-white/15" />
        </div>
        <div className="mt-5 space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className={item === 4 ? "h-4 w-2/3" : "h-4 w-full"} />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !post) {
    return (
      <div className="p-4 page-enter">
        <Link
          href={backHref}
          className="mb-3 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
          style={{ color: MAC_GREEN }}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Fan Blogs
        </Link>
        <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold" style={{ color: MAC_NAVY }}>
            Fan blog post not available
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-3.5 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try again
                </button>
                <a
                  href={source.siteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: MAC_GREEN }}
                >
                  Open {source.name}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 page-enter">
      <Link
        href={backHref}
        className="mb-3 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
        style={{ color: MAC_GREEN }}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Fan Blogs
      </Link>

      <article>
        <header className="rounded-2xl bg-macnavy px-4 py-5 text-white shadow-md">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {post.schoolId ? (
              <Link
                href={`/schools/${post.schoolId}`}
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: "rgb(var(--mac-green-rgb) / 0.19)", color: MAC_GREEN }}
              >
                {post.schoolLabel}
              </Link>
            ) : (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: "rgb(var(--mac-green-rgb) / 0.19)", color: MAC_GREEN }}
              >
                {post.schoolLabel}
              </span>
            )}
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/85">
              {post.sourceName}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/70">
              {post.platform}
            </span>
          </div>

          <h1 className="mt-2.5 text-2xl font-black leading-tight">{post.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/80">{post.excerpt}</p>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/15 pt-3 text-xs text-white/70">
            <span>By {post.author}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(post.publishedAt)}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {post.readMinutes} min read
            </span>
          </div>
        </header>

        <div className="mt-5 space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          {post.blocks.map((block, index) => (
            <Block key={`${post.id}-${index}`} block={block} />
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-muted-foreground">
            This post was written by {post.author} and comes from {post.sourceName} on{" "}
            {post.platform}.
          </p>
          <a
            href={post.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: MAC_GREEN }}
          >
            Read on {post.platform}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </article>
    </div>
  );
}
