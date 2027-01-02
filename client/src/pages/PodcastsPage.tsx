import { Link, useSearch } from "wouter";
import { ExternalLink, Headphones, PlayCircle, School } from "lucide-react";
import {
  MAC_PODCASTS,
  type MacPodcast,
  type PodcastCategory,
} from "../data/macPodcasts";
import { MAC_GREEN_DARK, MAC_NAVY } from "../theme/brand";
import PageHero from "../components/PageHero";

function sortKey(name: string): string {
  return name.replace(/^The\s+/i, "").toLowerCase();
}

const sortedPodcasts = [...MAC_PODCASTS].sort((a, b) =>
  sortKey(a.name).localeCompare(sortKey(b.name)),
);

const GROUPS: {
  id: PodcastCategory;
  title: string;
  text: string;
}[] = [
  {
    id: "fan",
    title: "Fan Podcasts",
    text: "Independent shows made by MAC fans, not by a school.",
  },
  {
    id: "school",
    title: "School Podcasts",
    text: "Official shows from MAC schools and the conference, plus campus media.",
  },
];

const fanCount = sortedPodcasts.filter((podcast) => podcast.category === "fan").length;
const schoolCount = sortedPodcasts.filter((podcast) => podcast.category === "school").length;
const archivedCount = sortedPodcasts.filter((podcast) => podcast.archived).length;

function PodcastCard({ podcast }: { podcast: MacPodcast }) {
  return (
    <section
      className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
      aria-labelledby={`podcast-${podcast.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{ backgroundColor: "rgb(var(--mac-green-rgb) / 0.094)", color: MAC_GREEN_DARK }}
          >
            {podcast.schoolLabel}
          </span>
          <span className="ml-1.5 inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
            {podcast.category === "fan" ? "Fan show" : "School show"}
          </span>
          {podcast.archived && (
            <span className="ml-1.5 inline-flex rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              Archived
            </span>
          )}
          <h2
            id={`podcast-${podcast.id}`}
            className="mt-1.5 text-base font-bold leading-snug"
            style={{ color: MAC_NAVY }}
          >
            {podcast.name}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-gray-500">
            {podcast.host}
          </p>
        </div>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-macgreenDark"
          aria-hidden="true"
        >
          <Headphones className="h-5 w-5" />
        </span>
      </div>

      <p className="mt-2.5 text-sm leading-relaxed text-gray-700">
        {podcast.description}
      </p>
      {podcast.note && (
        <p className="mt-2 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
          {podcast.note}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
        {podcast.links.map((link) =>
          link.internal ? (
            <Link
              key={link.label}
              href={link.url}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
              style={{ backgroundColor: MAC_NAVY }}
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {link.label}
            </Link>
          ) : (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-macnavy transition-colors hover:border-macgreen hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
            >
              {link.label}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ),
        )}
      </div>
    </section>
  );
}

export default function PodcastsPage() {
  const search = useSearch();
  const requestedGroup = new URLSearchParams(search).get("group");
  const activeGroup: PodcastCategory | "all" =
    requestedGroup === "fan" || requestedGroup === "school" ? requestedGroup : "all";
  const visibleGroups = GROUPS.filter(
    (group) => activeGroup === "all" || group.id === activeGroup,
  );

  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker="MACTION"
        title={activeGroup === "all" ? "MAC Podcasts" : GROUPS.find((group) => group.id === activeGroup)?.title ?? "MAC Podcasts"}
        watermark="PODCASTS"
      >
        <p className="gd-page-hero-note">
          {fanCount} fan {fanCount === 1 ? "show" : "shows"} and {schoolCount} school{" "}
          {schoolCount === 1 ? "show" : "shows"}
          {archivedCount > 0 ? `, including ${archivedCount} archived` : ""}.
        </p>
      </PageHero>
      <div className="px-4 pt-5">
        {activeGroup !== "all" && (
          <div className="mb-4 flex flex-wrap gap-2">
            {GROUPS.map((group) => (
              <Link
                key={group.id}
                href={`/podcasts?group=${group.id}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                style={
                  group.id === activeGroup
                    ? { backgroundColor: MAC_NAVY, borderColor: MAC_NAVY, color: "#ffffff" }
                    : { borderColor: "#d1d5db", color: MAC_NAVY }
                }
              >
                {group.title}
              </Link>
            ))}
            <Link
              href="/podcasts"
              className="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 px-3 py-1.5 text-xs font-semibold text-macnavy transition-colors hover:border-macgreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
            >
              Show all
            </Link>
          </div>
        )}

        <div className="space-y-8">
          {visibleGroups.map((group) => {
            const shows = sortedPodcasts.filter(
              (podcast) => podcast.category === group.id,
            );
            return (
              <section
                key={group.id}
                aria-labelledby={`podcast-group-${group.id}`}
              >
                <div className="mb-3 flex items-start gap-3">
                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green-50 text-macgreenDark"
                    aria-hidden="true"
                  >
                    {group.id === "fan" ? (
                      <Headphones className="h-5 w-5" />
                    ) : (
                      <School className="h-5 w-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id={`podcast-group-${group.id}`}
                      className="text-lg font-bold"
                      style={{ color: MAC_NAVY }}
                    >
                      {group.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {group.text} {shows.length} {shows.length === 1 ? "show" : "shows"}.
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {shows.map((podcast) => (
                    <PodcastCard key={podcast.id} podcast={podcast} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
          Every show can play in the app from its public podcast feed. School tags
          show which MAC school a show follows; “MAC” marks a conference-wide
          show. An archived show has ended; its episodes stay available in the
          app.
        </p>
      </div>
    </div>
  );
}
