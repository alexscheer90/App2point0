import type { ReactNode } from "react";
import { Link } from "wouter";
import { ChevronRight, Clock, Headphones, PenLine } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { latestFanBlogPosts } from "../data/fanBlogs";
import { useFanBlogs } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

interface HubCardProps {
  href: string;
  icon: ReactNode;
  title: string;
  text: string;
}

function HubCard({ href, icon, title, text }: HubCardProps) {
  return (
    <Link
      href={href}
      className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-macgreen hover:bg-green-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-macgreenDark"
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug" style={{ color: MAC_NAVY }}>
          {title}
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-gray-600">{text}</span>
      </span>
      <ChevronRight
        className="mt-2.5 h-4 w-4 shrink-0 text-gray-400"
        aria-hidden="true"
      />
    </Link>
  );
}

const mediaCards: HubCardProps[] = [
  {
    href: "/blogs",
    icon: <PenLine className="h-5 w-5" />,
    title: "Fan Blogs",
    text: "Fan blogs from around the MAC, readable in the app.",
  },
  {
    href: "/podcasts",
    icon: <Headphones className="h-5 w-5" />,
    title: "Podcasts",
    text: "MAC podcasts in ABC order, with links to each show.",
  },
];

export default function MediaPage() {
  const starterPosts = latestFanBlogPosts(3);
  const { data: feed, isLoading } = useFanBlogs();
  const livePosts = (feed?.posts ?? []).slice(0, 3);

  return (
    <div className="p-4 page-enter">
      <section className="rounded-2xl bg-macnavy px-4 py-5 text-white shadow-md">
        <p
          className="text-[11px] font-black italic uppercase tracking-[0.2em]"
          style={{ color: MAC_GREEN }}
        >
          MACTION
        </p>
        <h1 className="mt-1 text-3xl font-black leading-none tracking-tight">
          <span className="italic">MACtion</span>{" "}
          <span className="not-italic" style={{ color: MAC_GREEN }}>
            Media
          </span>
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Fan blogs and podcasts from across the MAC.
        </p>
      </section>

      <div className="mt-5 grid gap-3">
        {mediaCards.map((card) => (
          <HubCard key={card.title} {...card} />
        ))}
      </div>

      <section className="mt-6" aria-labelledby="latest-fan-blogs-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2
            id="latest-fan-blogs-heading"
            className="text-lg font-bold"
            style={{ color: MAC_NAVY }}
          >
            Latest fan blogs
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
          {livePosts.length > 0
            ? livePosts.map((post) => (
                <Link
                  key={post.id}
                  href={`/blogs/${post.sourceId}/${post.slug}`}
                  className="block rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm transition-colors hover:border-macgreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
                      >
                        {post.schoolLabel}
                      </span>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                        {post.sourceName}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-gray-500">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {post.readMinutes} min
                    </span>
                  </div>
                  <h3
                    className="mt-1.5 text-base font-bold leading-snug"
                    style={{ color: MAC_NAVY }}
                  >
                    {post.title}
                  </h3>
                  <p className="mt-1 text-sm leading-snug text-gray-600">{post.excerpt}</p>
                  <p className="mt-2 text-xs text-gray-500">
                    {formatDate(post.publishedAt)}
                  </p>
                </Link>
              ))
            : isLoading
              ? [0, 1, 2].map((item) => (
                  <div
                    key={item}
                    className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm"
                  >
                    <Skeleton className="h-5 w-28 rounded-full" />
                    <Skeleton className="mt-2.5 h-5 w-5/6" />
                    <Skeleton className="mt-2 h-4 w-full" />
                  </div>
                ))
              : starterPosts.map((post) => (
                  <Link
                    key={post.slug}
                    href={`/blogs/${post.slug}`}
                    className="block rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm transition-colors hover:border-macgreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
                      >
                        {post.schoolLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {post.readMinutes} min
                      </span>
                    </div>
                    <h3
                      className="mt-1.5 text-base font-bold leading-snug"
                      style={{ color: MAC_NAVY }}
                    >
                      {post.title}
                    </h3>
                    <p className="mt-1 text-sm leading-snug text-gray-600">{post.excerpt}</p>
                    <p className="mt-2 text-xs text-gray-500">
                      {formatDate(post.publishedAt)}
                    </p>
                  </Link>
                ))}
        </div>
      </section>
    </div>
  );
}
