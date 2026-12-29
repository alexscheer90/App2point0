import { Link } from "wouter";
import { ExternalLink, Headphones, PlayCircle } from "lucide-react";
import BackLink from "../components/BackLink";
import { MAC_PODCASTS } from "../data/macPodcasts";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

function sortKey(name: string): string {
  return name.replace(/^The\s+/i, "").toLowerCase();
}

const sortedPodcasts = [...MAC_PODCASTS].sort((a, b) =>
  sortKey(a.name).localeCompare(sortKey(b.name)),
);
const activeCount = sortedPodcasts.filter((podcast) => !podcast.archived).length;
const archivedCount = sortedPodcasts.length - activeCount;

export default function PodcastsPage() {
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
          <span className="italic">MAC</span> Podcasts
        </h1>
        <p className="mt-2 text-sm font-medium text-white/85">
          Shows from across the MAC, in ABC order. Tap Listen in app to play episodes here, or open a show's page.
        </p>
        <p className="mt-1 text-xs font-medium text-white/70">
          {activeCount} active shows and {archivedCount} archived program
          {archivedCount === 1 ? "" : "s"}.
        </p>
      </section>

      <div className="mt-5 space-y-3">
        {sortedPodcasts.map((podcast) => (
          <section
            key={podcast.id}
            className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
            aria-labelledby={`podcast-${podcast.id}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span
                  className="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: `${MAC_GREEN}18`, color: MAC_GREEN }}
                >
                  {podcast.schoolLabel}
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
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-macnavy transition-colors hover:border-macgreen hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    {link.label}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ),
              )}
            </div>
          </section>
        ))}
      </div>

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        Every show can play in the app from its public podcast feed. School tags
        show which MAC school a show follows; “MAC” marks a conference-wide
        show. An archived show has ended; its episodes stay available in the
        app.
      </p>
    </div>
  );
}
