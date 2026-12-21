import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  PenLine,
  Rss,
} from "lucide-react";
import {
  FAN_BLOG_SOURCES,
  type FanBlogPostSummary,
  type FanBlogSource,
} from "@shared/fanBlogs";
import BackLink from "../components/BackLink";
import { Skeleton } from "@/components/ui/skeleton";
import { latestFanBlogPosts } from "../data/fanBlogs";
import { useFanBlogs } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

const STARTER_BLOG_ID = "mobile-maction";

interface BlogOption {
  value: string;
  label: string;
}

function BlogDropdown({
  options,
  value,
  onChange,
}: {
  options: BlogOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const focusOption = (which: "selected" | "first" | "last" = "selected") => {
    requestAnimationFrame(() => {
      const items = Array.from(
        listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
      );
      if (items.length === 0) return;
      if (which === "first") {
        items[0].focus();
      } else if (which === "last") {
        items[items.length - 1].focus();
      } else {
        const current = items.find((item) => item.getAttribute("aria-selected") === "true");
        (current ?? items[0]).focus();
      }
    });
  };

  const openMenu = (focus: "selected" | "first" | "last" = "selected") => {
    setOpen(true);
    focusOption(focus);
  };

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (open) focusOption("selected");
      else openMenu("selected");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (open) focusOption("last");
      else openMenu("last");
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[Math.min(items.length - 1, index + 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[Math.max(0, index - 1)]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative mt-2.5">
      <button
        ref={buttonRef}
        id="fan-blog-select"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="fan-blog-menu"
        aria-labelledby="choose-blog-label fan-blog-value"
        onClick={() => {
          if (open) setOpen(false);
          else openMenu("selected");
        }}
        onKeyDown={onButtonKeyDown}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-left text-sm font-semibold text-gray-800 focus:border-macgreen focus:outline-none focus:ring-2 focus:ring-macgreen/30"
      >
        <span id="fan-blog-value" className="min-w-0 truncate">
          {selected.label}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={listRef}
          id="fan-blog-menu"
          role="listbox"
          aria-labelledby="choose-blog-label"
          onKeyDown={onListKeyDown}
          className="absolute left-0 right-0 z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                onClick={() => {
                  setOpen(false);
                  onChange(option.value);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
                  isSelected ? "bg-green-50 font-bold" : "text-gray-700 hover:bg-gray-50"
                }`}
                style={isSelected ? { color: MAC_NAVY } : undefined}
              >
                <span className="min-w-0">{option.label}</span>
                {isSelected && (
                  <Check
                    className="h-4 w-4 shrink-0"
                    style={{ color: MAC_GREEN }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ExternalPostCard({ post }: { post: FanBlogPostSummary }) {
  return (
    <Link
      href={`/blogs/${post.sourceId}/${post.slug}`}
      className="block rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-macgreen hover:bg-green-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
        >
          {post.schoolLabel}
        </span>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
          {post.sourceName}
        </span>
      </div>

      <h3 className="mt-2 text-lg font-bold leading-snug" style={{ color: MAC_NAVY }}>
        {post.title}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-gray-600">{post.excerpt}</p>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-2.5 text-xs text-gray-500">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{formatDate(post.publishedAt)}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {post.readMinutes} min read
          </span>
        </span>
        <span
          className="inline-flex shrink-0 items-center gap-0.5 font-semibold"
          style={{ color: MAC_GREEN }}
        >
          Read
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

function BlogSourceCard({ source }: { source: FanBlogSource }) {
  return (
    <a
      href={source.siteUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-macgreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
            >
              {source.schoolLabel}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
              {source.platform}
            </span>
          </div>
          <h3 className="mt-2 text-base font-bold leading-snug" style={{ color: MAC_NAVY }}>
            {source.name}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">{source.description}</p>
        </div>
        <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
      </div>
      <span
        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold"
        style={{ color: MAC_GREEN }}
      >
        Open on {source.platform}
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </span>
    </a>
  );
}

function ExternalPostSkeletons() {
  return (
    <div className="space-y-3" aria-label="Loading fan blogs">
      {[0, 1, 2].map((item) => (
        <div key={item} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="mt-3 h-5 w-5/6" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="mt-1 h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

function ExternalResults({
  posts,
  isLoading,
  isError,
  onRetry,
  stale,
  staleMessage,
  emptyMessage,
  notices,
}: {
  posts: FanBlogPostSummary[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  stale: boolean;
  staleMessage: string;
  emptyMessage: string;
  notices?: ReactNode;
}) {
  if (isLoading) return <ExternalPostSkeletons />;

  if (isError) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
        <p className="text-sm text-muted-foreground">
          Fan blogs from outside sites did not load right now.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-full px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: MAC_GREEN }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <>
      {stale && (
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {staleMessage}
        </p>
      )}
      {notices}
      <div className="space-y-3">
        {posts.map((post) => (
          <ExternalPostCard key={post.id} post={post} />
        ))}
      </div>
    </>
  );
}

function StarterPostsSection() {
  const starterPosts = latestFanBlogPosts();

  return (
    <section className="mt-6" aria-labelledby="starter-blogs-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="starter-blogs-heading" className="text-lg font-bold" style={{ color: MAC_NAVY }}>
          From Mobile MACtion
        </h2>
        <span className="text-xs text-muted-foreground">Starter posts</span>
      </div>
      <div className="space-y-3">
        {starterPosts.map((post) => (
          <Link
            key={post.slug}
            href={`/blogs/${post.slug}`}
            className="block rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-macgreen hover:bg-green-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
              >
                {post.schoolLabel}
              </span>
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600"
                >
                  {tag}
                </span>
              ))}
            </div>

            <h3 className="mt-2 text-lg font-bold leading-snug" style={{ color: MAC_NAVY }}>
              {post.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">{post.excerpt}</p>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-2.5 text-xs text-gray-500">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{formatDate(post.publishedAt)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {post.readMinutes} min read
                </span>
              </span>
              <span
                className="inline-flex shrink-0 items-center gap-0.5 font-semibold"
                style={{ color: MAC_GREEN }}
              >
                Read
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function FanBlogsPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const { data: feed, isLoading, isError, refetch } = useFanBlogs();

  const sources = feed?.sources?.length ? feed.sources : FAN_BLOG_SOURCES;
  const externalPosts = feed?.posts ?? [];
  const starterPostCount = latestFanBlogPosts().length;
  const requestedBlog = new URLSearchParams(search).get("blog") ?? "all";
  const validBlogIds = new Set(["all", STARTER_BLOG_ID, ...sources.map((source) => source.id)]);
  const selectedBlog = validBlogIds.has(requestedBlog) ? requestedBlog : "all";

  const showingAll = selectedBlog === "all";
  const selectedSource = sources.find((source) => source.id === selectedBlog);
  const showingStarter = selectedBlog === STARTER_BLOG_ID;
  const visiblePosts = selectedSource
    ? externalPosts.filter((post) => post.sourceId === selectedSource.id)
    : externalPosts;

  const chooseBlog = (value: string) => {
    setLocation(value === "all" ? "/blogs" : `/blogs?blog=${encodeURIComponent(value)}`, {
      replace: true,
    });
  };

  const statusText = showingAll
    ? isLoading
      ? "Loading posts from all blogs."
      : `Showing ${externalPosts.length + starterPostCount} posts from all blogs.`
    : selectedSource
      ? isLoading
        ? `Loading posts from ${selectedSource.name}.`
        : `Showing ${visiblePosts.length} posts from ${selectedSource.name}.`
      : `Showing ${starterPostCount} starter posts from Mobile MACtion.`;

  const options: BlogOption[] = [
    { value: "all", label: "All blogs" },
    ...sources.map((source) => ({
      value: source.id,
      label: `${source.name} · ${source.schoolLabel}`,
    })),
    { value: STARTER_BLOG_ID, label: "Mobile MACtion · Starter posts" },
  ];

  return (
    <div className="p-4 page-enter">
      <BackLink fallback="/media" label="MACtion Media" />

      <section className="rounded-2xl bg-macnavy px-4 py-5 text-white shadow-md">
        <p
          className="text-[11px] font-black italic uppercase tracking-[0.2em]"
          style={{ color: MAC_GREEN }}
        >
          MACTION
        </p>
        <h1 className="mt-1 text-3xl font-black leading-none tracking-tight">
          <span className="italic">Fan</span> Blogs
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Stories from MAC fans. Read posts from fan blogs here in the app.
        </p>
      </section>

      <section
        className="mt-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
        aria-labelledby="choose-blog-label"
      >
        <label
          id="choose-blog-label"
          htmlFor="fan-blog-select"
          className="block text-sm font-bold"
          style={{ color: MAC_NAVY }}
        >
          Choose a blog
        </label>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Pick a blog to see only its posts.
        </p>
        <BlogDropdown options={options} value={selectedBlog} onChange={chooseBlog} />
        <p className="sr-only" role="status" aria-live="polite">
          {statusText}
        </p>
      </section>

      {showingAll && (
        <>
          <section className="mt-6" aria-labelledby="from-the-blogs-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2
                id="from-the-blogs-heading"
                className="flex items-center gap-2 text-lg font-bold"
                style={{ color: MAC_NAVY }}
              >
                <Rss className="h-4 w-4" style={{ color: MAC_GREEN }} aria-hidden="true" />
                From the blogs
              </h2>
              <span className="text-xs text-muted-foreground">Latest posts</span>
            </div>

            <ExternalResults
              posts={externalPosts}
              isLoading={isLoading}
              isError={isError}
              onRetry={() => refetch()}
              stale={Boolean(feed?.stale)}
              staleMessage="Some blogs did not answer. Showing saved posts."
              emptyMessage="No posts from the blogs loaded right now. Use the blog links below to open their sites."
              notices={
                feed && feed.unavailableSources.length > 0 ? (
                  <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Could not load: {feed.unavailableSources.join(", ")}.
                  </p>
                ) : null
              }
            />
          </section>

          <section className="mt-6" aria-labelledby="blogs-we-follow-heading">
            <h2
              id="blogs-we-follow-heading"
              className="mb-3 text-lg font-bold"
              style={{ color: MAC_NAVY }}
            >
              Blogs we follow
            </h2>
            <div className="space-y-3">
              {sources.map((source) => (
                <BlogSourceCard key={source.id} source={source} />
              ))}
            </div>
          </section>

          <StarterPostsSection />
        </>
      )}

      {selectedSource && (
        <section className="mt-6" aria-labelledby="selected-blog-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2
              id="selected-blog-heading"
              className="flex items-center gap-2 text-lg font-bold"
              style={{ color: MAC_NAVY }}
            >
              <Rss className="h-4 w-4" style={{ color: MAC_GREEN }} aria-hidden="true" />
              From {selectedSource.name}
            </h2>
            <span className="text-xs text-muted-foreground">
              {isLoading ? "Loading" : `${visiblePosts.length} posts`}
            </span>
          </div>

          <BlogSourceCard source={selectedSource} />

          <div className="mt-3">
            <ExternalResults
              posts={visiblePosts}
              isLoading={isLoading}
              isError={isError}
              onRetry={() => refetch()}
              stale={Boolean(feed?.stale)}
              staleMessage="This blog did not answer. Showing saved posts."
              emptyMessage={`No posts from ${selectedSource.name} loaded right now. Open the blog to see its latest stories.`}
            />
          </div>
        </section>
      )}

      {showingStarter && <StarterPostsSection />}

      <div className="mt-5 flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <PenLine
          className="mt-0.5 h-5 w-5 shrink-0"
          style={{ color: MAC_GREEN }}
          aria-hidden="true"
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Posts from Ball State of the Union and BG Football Talk come from their
          public RSS feeds and open here in the app. Each post links to the original.
          Mobile MACtion starter posts use facts from the conference history in the
          app.
        </p>
      </div>
    </div>
  );
}
