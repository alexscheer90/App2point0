import { useState } from "react";
import { Link } from "wouter";
import { ChevronRight, Trophy } from "lucide-react";
import { MAC_NAVY, MAC_GREEN, MAC_GREEN_DARK } from "../theme/brand";
import PageHero from "../components/PageHero";
import { TITLE_TYPE_LABELS, getPhaseProgress, isSeasonComplete } from "../data/championshipTracker";
import type { ChampionshipEntry, TitleType } from "../data/championshipTracker";
import { useChampionshipTracker } from "../lib/liveContent";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { useArticleOpener } from "../hooks/useArticleOpener";

type ViewMode = "school" | "sport";

interface SchoolGroup {
  school: string;
  entries: ChampionshipEntry[];
  total: number;
  regularSeason: number;
  postseason: number;
  tournament: number;
}

interface SportGroup {
  sport: string;
  entries: ChampionshipEntry[];
}

const TITLE_BADGE_STYLES: Record<TitleType, string> = {
  regular_season: "bg-emerald-50 text-emerald-700",
  tournament: "bg-blue-50 text-blue-700",
  meet: "bg-gray-100 text-gray-600",
  championship_game: "bg-amber-50 text-amber-800",
};

function titleCount(count: number) {
  return `${count} ${count === 1 ? "title" : "titles"}`;
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xl font-bold leading-none" style={{ color: MAC_NAVY }}>
        {value}
      </p>
      <p className="mt-1 break-words text-[10px] font-medium uppercase leading-tight tracking-wide text-gray-500">
        {label}
      </p>
    </div>
  );
}

function TitleBadge({ type }: { type: TitleType }) {
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${TITLE_BADGE_STYLES[type]}`}
    >
      {TITLE_TYPE_LABELS[type]}
    </span>
  );
}

function SourceLink({ entry }: { entry: ChampionshipEntry }) {
  const openArticle = useArticleOpener();
  return (
    <Link
      href={`/news/article?url=${encodeURIComponent(entry.sourceUrl)}&from=championships`}
      onClick={(event) => {
        event.preventDefault();
        void openArticle({
          url: entry.sourceUrl,
          external: false,
          label: entry.school,
          from: "championships",
          returnTo: "/championships",
        });
      }}
      aria-label={`Read the source for ${entry.school} ${entry.sport} ${TITLE_TYPE_LABELS[entry.titleType]}`}
      className="-mr-2 inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-800"
    >
      Read source
      <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function EntryDetails({
  entry,
  showSchool = false,
}: {
  entry: ChampionshipEntry;
  showSchool?: boolean;
}) {
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium" style={{ color: MAC_NAVY }}>
            {showSchool ? entry.school : entry.sport}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatDate(entry.date)}
          </p>
          {entry.result && (
            <p className="text-xs text-gray-600">{entry.result}</p>
          )}
          {entry.note && (
            <p className="mt-0.5 text-xs text-gray-500">{entry.note}</p>
          )}
        </div>
        <TitleBadge type={entry.titleType} />
      </div>
      <div className="mt-2 flex justify-end">
        <SourceLink entry={entry} />
      </div>
    </div>
  );
}

export default function ChampionshipTrackerPage() {
  const [view, setView] = useState<ViewMode>("school");
  const {
    season: trackerSeason,
    updated: trackerUpdated,
    entries: trackerEntries,
  } = useChampionshipTracker();

  const seasonEntries = trackerEntries.filter(
    (entry) => entry.season === trackerSeason,
  );
  const seasonComplete = isSeasonComplete(seasonEntries, trackerSeason);

  const summary = {
    total: seasonEntries.length,
    regularSeason: seasonEntries.filter(
      (entry) => entry.titleType === "regular_season",
    ).length,
    postseason: seasonEntries.filter(
      (entry) => entry.titleType !== "regular_season",
    ).length,
    tournament: seasonEntries.filter(
      (entry) => entry.titleType === "tournament",
    ).length,
  };

  const schoolGroups: SchoolGroup[] = Array.from(
    new Set(seasonEntries.map((entry) => entry.school)),
  )
    .map((school) => {
      const entries = seasonEntries
        .filter((entry) => entry.school === school)
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        school,
        entries,
        total: entries.length,
        regularSeason: entries.filter(
          (entry) => entry.titleType === "regular_season",
        ).length,
        postseason: entries.filter(
          (entry) => entry.titleType !== "regular_season",
        ).length,
        tournament: entries.filter(
          (entry) => entry.titleType === "tournament",
        ).length,
      };
    })
    .sort((a, b) => b.total - a.total || a.school.localeCompare(b.school));

  const sportGroups: SportGroup[] = Array.from(
    new Set(seasonEntries.map((entry) => entry.sport)),
  )
    .sort((a, b) => a.localeCompare(b))
    .map((sport) => ({
      sport,
      entries: seasonEntries
        .filter((entry) => entry.sport === sport)
        .sort((a, b) => b.date.localeCompare(a.date)),
    }));

  return (
    <div className="pb-6">
      <PageHero
        kicker={`${trackerSeason} · MAC team titles`}
        title="This Year's Champions"
        watermark="CHAMPIONS"
      />
      <div className="p-4">

      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center gap-1.5">
          <Trophy className="h-3.5 w-3.5" style={{ color: MAC_GREEN }} />
          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
            {trackerSeason} team titles
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          <Stat value={summary.total} label="Total" />
          <Stat value={summary.regularSeason} label="Regular" />
          <Stat value={summary.postseason} label="Postseason" />
          <Stat value={summary.tournament} label="Tournament" />
        </div>
        <p className="mt-2 text-center text-[10px] leading-snug text-muted-foreground">
          Tournament titles are part of postseason titles.
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {(["Fall", "Winter", "Spring"] as const).map((phase) => {
            const progress = getPhaseProgress(seasonEntries, trackerSeason, phase);
            const complete = progress.complete;
            return (
              <span
                key={phase}
                title={`${phase}: ${progress.decided} of ${progress.required} championships decided`}
                aria-label={`${phase}: ${complete ? "complete" : `not complete, ${progress.decided} of ${progress.required} championships decided`}`}
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  complete
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {phase}: {complete ? "complete" : `${progress.decided} of ${progress.required}`}
              </span>
            );
          })}
        </div>
        <p className="mt-2 text-center text-[10px] leading-snug text-muted-foreground">
          {seasonComplete
            ? "Season complete: all MAC championships are decided."
            : "A phase is complete only when all of its MAC championships are decided."}
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
        {(
          [
            { value: "school", label: "By school" },
            { value: "sport", label: "By sport" },
          ] as const
        ).map((option) => {
          const active = view === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setView(option.value)}
              aria-pressed={active}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                active ? "bg-white shadow-sm" : "text-gray-500"
              }`}
              style={active ? { color: MAC_NAVY } : undefined}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {view === "school" ? (
        <div className="space-y-3">
          {schoolGroups.map((group) => (
            <section
              key={group.school}
              className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm"
            >
              <div className="border-b border-gray-100 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2
                    className="text-base font-semibold"
                    style={{ color: MAC_NAVY }}
                  >
                    {group.school}
                  </h2>
                  <span
                    className="shrink-0 text-sm font-bold"
                    style={{ color: MAC_GREEN_DARK }}
                  >
                    {titleCount(group.total)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  <strong style={{ color: MAC_NAVY }}>
                    {group.regularSeason}
                  </strong>{" "}
                  regular season{META_SEPARATOR}
                  <strong style={{ color: MAC_NAVY }}>
                    {group.postseason}
                  </strong>{" "}
                  postseason{META_SEPARATOR}
                  <strong style={{ color: MAC_NAVY }}>
                    {group.tournament}
                  </strong>{" "}
                  tournament
                </p>
              </div>
              <ul className="divide-y divide-gray-100">
                {group.entries.map((entry) => (
                  <li
                    key={`${entry.sport}-${entry.titleType}-${entry.date}`}
                    className="p-3.5"
                  >
                    <EntryDetails entry={entry} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {sportGroups.map((group) => (
            <section
              key={group.sport}
              className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm"
            >
              <div className="flex items-baseline justify-between gap-2 border-b border-gray-100 p-3.5">
                <h2
                  className="text-base font-semibold"
                  style={{ color: MAC_NAVY }}
                >
                  {group.sport}
                </h2>
                <span
                  className="shrink-0 text-sm font-bold"
                  style={{ color: MAC_GREEN_DARK }}
                >
                  {titleCount(group.entries.length)}
                </span>
              </div>
              <ul className="divide-y divide-gray-100">
                {group.entries.map((entry) => (
                  <li
                    key={`${entry.school}-${entry.titleType}-${entry.date}`}
                    className="p-3.5"
                  >
                    <EntryDetails entry={entry} showSchool />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <div className="mt-5 space-y-2">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Team titles only. Individual titles and player awards are not
          included.
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Football: the MAC championship game decides the conference title. No
          separate official regular-season title is listed.
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Last updated {trackerUpdated}. Champions are added as each title is
          decided. Every entry links to its source.
        </p>
      </div>
      </div>
    </div>
  );
}
