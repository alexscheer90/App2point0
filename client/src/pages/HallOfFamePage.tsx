import { useMemo } from "react";
import { ExternalLink, Search, Trophy } from "lucide-react";
import PageHero from "../components/PageHero";
import { MAC_GREEN, MAC_GREEN_DARK, MAC_NAVY } from "../theme/brand";
import { useHallOfFame } from "../lib/liveContent";
import { usePersistentState } from "../hooks/usePersistentState";

type ClassFilter = { kind: "all" } | { kind: "year"; year: number } | { kind: "decade"; decade: number };

function matchesClass(year: number, filter: ClassFilter): boolean {
  if (filter.kind === "all") return true;
  if (filter.kind === "year") return year === filter.year;
  return Math.floor(year / 10) * 10 === filter.decade;
}

export default function HallOfFamePage() {
  const { members: allMembers, updated, established, sourceUrl } = useHallOfFame();
  const [query, setQuery] = usePersistentState("hall-of-fame:query", "");
  const [sport, setSport] = usePersistentState("hall-of-fame:sport", "all");
  const [classValue, setClassValue] = usePersistentState("hall-of-fame:class", "all");

  /** Classes and decades for the browse menu. */
  const classYears = useMemo(
    () => Array.from(new Set(allMembers.map((member) => member.year))).sort((a, b) => b - a),
    [allMembers],
  );
  const decades = useMemo(
    () =>
      Array.from(new Set(classYears.map((year) => Math.floor(year / 10) * 10))).sort(
        (a, b) => b - a,
      ),
    [classYears],
  );
  const sports = useMemo(
    () =>
      Array.from(new Set(allMembers.flatMap((member) => member.sports))).sort((a, b) => {
        if (a === "Administration") return 1;
        if (b === "Administration") return -1;
        return a.localeCompare(b);
      }),
    [allMembers],
  );

  const classFilter: ClassFilter = useMemo(() => {
    if (classValue === "all") return { kind: "all" };
    const [kind, value] = classValue.split(":");
    return kind === "decade"
      ? { kind: "decade", decade: Number(value) }
      : { kind: "year", year: Number(value) };
  }, [classValue]);

  const members = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allMembers.filter((member) => {
      if (sport !== "all" && !member.sports.includes(sport)) return false;
      if (!matchesClass(member.year, classFilter)) return false;
      if (!needle) return true;
      const haystack = [member.name, member.school, member.sports.join(" "), member.summary]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [allMembers, query, sport, classFilter]);

  const hasFilters = query.trim() !== "" || sport !== "all" || classValue !== "all";

  return (
    <div className="pb-6 page-enter">
      <PageHero kicker="MAC Legacy" title="Hall of Fame" watermark="LEGENDS" />
      <div className="px-4 pt-4">
        <p className="text-sm leading-relaxed text-gray-700">
          The Mid-American Conference Hall of Fame was established in {established}.
          It honors players, coaches, administrators, and officials who shaped the league. Browse all{" "}
          {allMembers.length} inductees by name, sport, or induction class.
        </p>
        <p className="mt-2 mb-4 text-xs leading-relaxed text-muted-foreground">
          Names, classes, schools, and sports come from the official MAC Hall of Fame. Each entry
          links to the full bio on{" "}
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline"
            style={{ color: MAC_NAVY }}
          >
            getsomemaction.com
          </a>
          . List updated {updated}.
        </p>

        <div className="mb-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
          <label htmlFor="hof-search" className="sr-only">
            Search Hall of Fame inductees
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="hof-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search names, schools, sports..."
              className="h-11 w-full rounded-md border border-gray-300 bg-white pl-9 pr-3 text-sm text-gray-900 focus:border-macnavy focus:outline-none focus:ring-2 focus:ring-macnavy/15"
            />
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hof-sport"
                className="block text-[11px] font-bold uppercase tracking-wide text-gray-500"
              >
                Sport
              </label>
              <select
                id="hof-sport"
                value={sport}
                onChange={(event) => setSport(event.target.value)}
                className="mt-1 h-11 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-900 focus:border-macnavy focus:outline-none focus:ring-2 focus:ring-macnavy/15"
              >
                <option value="all">All sports</option>
                {sports.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hof-class"
                className="block text-[11px] font-bold uppercase tracking-wide text-gray-500"
              >
                Induction class
              </label>
              <select
                id="hof-class"
                value={classValue}
                onChange={(event) => setClassValue(event.target.value)}
                className="mt-1 h-11 w-full rounded-md border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-900 focus:border-macnavy focus:outline-none focus:ring-2 focus:ring-macnavy/15"
              >
                <option value="all">All classes</option>
                <optgroup label="By decade">
                  {decades.map((decade) => (
                    <option key={`decade-${decade}`} value={`decade:${decade}`}>
                      {decade}s
                    </option>
                  ))}
                </optgroup>
                <optgroup label="By year">
                  {classYears.map((year) => (
                    <option key={`year-${year}`} value={`year:${year}`}>
                      Class of {year}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-gray-600" role="status" aria-live="polite">
              Showing {members.length} of {allMembers.length} inductees
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSport("all");
                  setClassValue("all");
                }}
                className="inline-flex min-h-[44px] items-center px-1 text-xs font-semibold underline"
                style={{ color: MAC_NAVY }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {members.length === 0 ? (
          <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">
              No Hall of Fame inductees match these filters.
            </p>
          </div>
        ) : (
          <ul className="gd-plain-card overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
            {members.map((member) => (
              <li
                key={member.id}
                className="border-t-2 border-[var(--line)] p-3.5 first:border-t-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold" style={{ color: MAC_NAVY }}>
                      {member.name}
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                      Class of {member.year} · {member.school}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {member.sports.map((memberSport) => (
                        <span
                          key={memberSport}
                          className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                          style={{
                            backgroundColor: "rgb(var(--mac-green-rgb) / 0.094)",
                            color: MAC_GREEN_DARK,
                          }}
                        >
                          {memberSport}
                        </span>
                      ))}
                    </div>
                  </div>
                  <a
                    href={member.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    aria-label={`Open ${member.name}'s official MAC Hall of Fame bio`}
                  >
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                    Bio
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">{member.summary}</p>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Summaries are short notes adapted from the official bio. The official MAC page holds the
          full bios. See the MAC Legacy hub for more conference history.
        </p>
      </div>
    </div>
  );
}
