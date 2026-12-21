import { Link, useParams } from "wouter";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { getFanBlogPost, latestFanBlogPosts } from "../data/fanBlogs";
import { formatDate } from "../lib/formatDate";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

export default function FanBlogPostPage() {
  const params = useParams<{ slug?: string }>();
  const post = getFanBlogPost(params.slug ?? "");

  if (!post) {
    return (
      <div className="p-4 page-enter">
        <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold" style={{ color: MAC_NAVY }}>
            Fan blog not found
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This fan blog is not available.
          </p>
          <Link
            href="/blogs"
            className="mt-4 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
            style={{ color: MAC_GREEN }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All fan blogs
          </Link>
        </div>
      </div>
    );
  }

  const morePosts = latestFanBlogPosts()
    .filter((item) => item.slug !== post.slug)
    .slice(0, 2);

  return (
    <div className="p-4 page-enter">
      <Link
        href="/blogs?blog=mobile-maction"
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
                style={{ backgroundColor: `${MAC_GREEN}30`, color: "#8CF0B4" }}
              >
                {post.schoolLabel}
              </Link>
            ) : (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: `${MAC_GREEN}30`, color: "#8CF0B4" }}
              >
                {post.schoolLabel}
              </span>
            )}
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/80"
              >
                {tag}
              </span>
            ))}
          </div>

          <h1 className="mt-2.5 text-2xl font-black leading-tight">{post.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/80">{post.excerpt}</p>

          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/15 pt-3 text-xs text-white/70">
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

        <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          {post.sections.map((section, index) => (
            <section key={`${post.slug}-${index}`} className={index > 0 ? "mt-5" : ""}>
              {section.heading && (
                <h2
                  className="text-lg font-bold leading-snug"
                  style={{ color: MAC_NAVY }}
                >
                  {section.heading}
                </h2>
              )}
              <div className={section.heading ? "mt-2 space-y-3" : "space-y-3"}>
                {section.paragraphs.map((paragraph, paragraphIndex) => (
                  <p
                    key={paragraphIndex}
                    className="text-[15px] leading-7 text-gray-700"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </article>

      {morePosts.length > 0 && (
        <section className="mt-6" aria-labelledby="more-blogs-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2
              id="more-blogs-heading"
              className="text-lg font-bold"
              style={{ color: MAC_NAVY }}
            >
              More fan blogs
            </h2>
            <Link
              href="/blogs"
              className="text-sm font-semibold hover:underline"
              style={{ color: MAC_GREEN }}
            >
              All blogs
            </Link>
          </div>
          <div className="space-y-3">
            {morePosts.map((item) => (
              <Link
                key={item.slug}
                href={`/blogs/${item.slug}`}
                className="flex items-start justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm transition-colors hover:border-macgreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-snug" style={{ color: MAC_NAVY }}>
                    {item.title}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {item.schoolLabel} · {item.readMinutes} min read
                  </span>
                </span>
                <ChevronRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-gray-400"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
