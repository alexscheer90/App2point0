import type { ReactNode } from "react";
import { Link } from "wouter";
import { ChevronRight, Clock, Headphones, PenLine, School } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useFanBlogs } from "../hooks/useFanBlogs";
import { formatDate } from "../lib/formatDate";
import { MAC_GREEN_DARK, MAC_NAVY } from "../theme/brand";
import PageHero from "../components/PageHero";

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

const fanCards: HubCardProps[] = [
  {
    href: "/blogs",
    icon: <PenLine className="h-5 w-5" />,
    title: "Fan Blogs",
    text: "Fan blogs from around the MAC, readable in the app.",
  },
  {
    href: "/podcasts?group=fan",
    icon: <Headphones className="h-5 w-5" />,
    title: "Fan Podcasts",
    text: "Independent podcasts made by MAC fans.",
  },
];

const schoolCards: HubCardProps[] = [
  {
    href: "/podcasts?group=school",
    icon: <School className="h-5 w-5" />,
    title: "School Podcasts",
    text: "Official podcasts from MAC schools and the conference, plus campus media.",
  },
];

export default function MediaPage() {
  const { data: feed, isLoading, isError, isFetching, refetch } = useFanBlogs();
  const livePosts = (feed?.posts ?? []).slice(0, 3);

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker="Stories & shows"
        title="MACtion Media"
        watermark="MEDIA"
      />
      <div className="px-4 pt-5">
      <section aria-labelledby="fan-media-heading">
        <h2
          id="fan-media-heading"
          className="text-lg font-bold"
          style={{ color: MAC_NAVY }}
        >
          Fan Media
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Made by fans, not by a school.
        </p>
        <div className="mt-3 grid gap-3">
          {fanCards.map((card) => (
            <HubCard key={card.title} {...card} />
          ))}
        </div>
      </section>

      <section className="mt-6" aria-labelledby="school-media-heading">
        <h2
          id="school-media-heading"
          className="text-lg font-bold"
          style={{ color: MAC_NAVY }}
        >
          School Media
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Official shows from MAC schools and the conference.
        </p>
        <div className="mt-3 grid gap-3">
          {schoolCards.map((card) => (
            <HubCard key={card.title} {...card} />
          ))}
        </div>
      </section>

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
            className="inline-flex min-h-[44px] items-center text-sm font-semibold hover:underline"
            style={{ color: MAC_GREEN_DARK }}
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
                        style={{ backgroundColor: "rgb(var(--mac-green-rgb) / 0.094)", color: MAC_GREEN_DARK }}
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
            : isLoading && livePosts.length === 0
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
              : (
                  <div className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
                    <p className="text-sm text-muted-foreground">
                      {isError
                        ? "Fan blog posts aren't available right now."
                        : "No fan blog posts are listed right now."}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                      {isError && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void refetch()}
                          disabled={isFetching}
                        >
                          {isFetching ? "Trying again…" : "Try again"}
                        </Button>
                      )}
                      <Link
                        href="/blogs"
                        className="inline-flex min-h-[44px] items-center text-sm font-semibold hover:underline"
                        style={{ color: MAC_GREEN_DARK }}
                      >
                        Open Fan Blogs
                      </Link>
                    </div>
                  </div>
                )}
        </div>
      </section>
      </div>
    </div>
  );
}
