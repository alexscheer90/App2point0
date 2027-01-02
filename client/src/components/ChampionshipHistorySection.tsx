import { useMemo } from "react";
import { ChevronDown, Trophy } from "lucide-react";
import { sportIcons } from "../data/sportIcons";
import { usePersistentState } from "../hooks/usePersistentState";
import {
  getChampionLists,
  type ChampionKind,
  type ChampionList,
  type ChampionYear,
} from "../data/championshipHistory";

/** Sports in the same order as the Championship History story cards. */
const CHAMPIONSHIP_SPORTS: { id: string; name: string; former?: boolean }[] = [
  { id: "football", name: "Football" },
  { id: "mbball", name: "Men's Basketball" },
  { id: "wbball", name: "Women's Basketball" },
  { id: "baseball", name: "Baseball" },
  { id: "softball", name: "Softball" },
  { id: "wvball", name: "Volleyball" },
  { id: "wsoc", name: "Women's Soccer" },
  { id: "fhockey", name: "Field Hockey" },
  { id: "wrestling", name: "Wrestling" },
  { id: "gym", name: "Gymnastics" },
  { id: "wlax", name: "Women's Lacrosse" },
  { id: "mten", name: "Men's Tennis" },
  { id: "wten", name: "Women's Tennis" },
  { id: "mgolf", name: "Men's Golf" },
  { id: "wgolf", name: "Women's Golf" },
  { id: "rowing", name: "Women's Rowing" },
  { id: "wswim", name: "Women's Swimming & Diving" },
  { id: "xc", name: "Cross Country" },
  { id: "track", name: "Track & Field" },
  { id: "msoccer", name: "Men's Soccer", former: true },
  { id: "mswim", name: "Men's Swimming & Diving", former: true },
];

const KIND_LABEL: Record<ChampionKind, string> = {
  regular: "Regular season",
  postseason: "Postseason",
  meet: "Championship meet",
  champion: "MAC champion",
};

function newestYear(list: ChampionList): number {
  return list.entries.reduce((max, entry) => Math.max(max, entry.year), 0);
}

function oldestYear(list: ChampionList): number {
  return list.entries.reduce((min, entry) => Math.min(min, entry.year), Infinity);
}

/** Most recent title type first, so the current champions show first. */
function listsForSport(sportId: string): ChampionList[] {
  return getChampionLists(sportId)
    .slice()
    .sort((a, b) => newestYear(b) - newestYear(a));
}

function groupByDecade(entries: ChampionYear[]): { decade: string; entries: ChampionYear[] }[] {
  const groups: { decade: string; entries: ChampionYear[] }[] = [];
  for (const entry of entries) {
    const decade = `${Math.floor(entry.year / 10) * 10}s`;
    const last = groups[groups.length - 1];
    if (last && last.decade === decade) {
      last.entries.push(entry);
    } else {
      groups.push({ decade, entries: [entry] });
    }
  }
  return groups;
}

function ChampionYearRow({ entry }: { entry: ChampionYear }) {
  return (
    <li className="grid grid-cols-[5.25rem_1fr] gap-3 border-t border-gray-100 px-4 py-2.5 first:border-t-0">
      <span className="text-sm font-semibold tabular-nums text-gray-500">{entry.season}</span>
      <div className="min-w-0">
        {entry.champions.length > 0 ? (
          <p className="text-sm font-semibold leading-snug text-macnavy">
            {entry.champions.join(" / ")}
          </p>
        ) : (
          <p className="text-sm font-medium leading-snug text-gray-500">No champion</p>
        )}
        {(entry.note || entry.champions.length > 1) && (
          <p className="mt-0.5 text-xs leading-snug text-gray-500">
            {entry.note ?? "Shared title"}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * All-time champions by sport: every regular-season, tournament, meet and
 * championship-game winner on record, grouped by decade.
 */
export default function ChampionshipHistorySection() {
  const [storedSportId, setStoredSportId] = usePersistentState("championship-history:sport", "football");
  const sportId = CHAMPIONSHIP_SPORTS.some((item) => item.id === storedSportId)
    ? storedSportId
    : "football";
  const lists = useMemo(() => listsForSport(sportId), [sportId]);
  const [listId, setListId] = usePersistentState(
    "championship-history:list",
    listsForSport("football")[0]?.id ?? "",
  );
  const activeList = lists.find((list) => list.id === listId) ?? lists[0];
  const sport = CHAMPIONSHIP_SPORTS.find((item) => item.id === sportId) ?? CHAMPIONSHIP_SPORTS[0];

  const changeSport = (nextSportId: string) => {
    setStoredSportId(nextSportId);
    setListId(listsForSport(nextSportId)[0]?.id ?? "");
  };

  const entries = useMemo(
    () =>
      activeList
        ? activeList.entries.slice().sort((a, b) => b.year - a.year)
        : [],
    [activeList],
  );
  const decades = useMemo(() => groupByDecade(entries), [entries]);
  const range =
    activeList && activeList.entries.length > 0
      ? `${oldestYear(activeList)}–${newestYear(activeList)}`
      : "";

  return (
    <section aria-labelledby="champions-by-year-heading" className="mb-8">
      <h2
        id="champions-by-year-heading"
        className="mb-1 flex items-center gap-2 text-xl font-black italic text-macnavy"
      >
        <Trophy className="h-5 w-5 shrink-0 text-macgreenDark" aria-hidden="true" /> Champions by year
      </h2>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        Every MAC regular-season, postseason and championship-meet winner on
        record. Pick a sport, then pick a title.
      </p>

      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="p-4 pb-3">
          <label
            htmlFor="champion-sport"
            className="block text-[11px] font-bold uppercase tracking-wide text-gray-500"
          >
            Sport
          </label>
          <div className="relative mt-1.5">
            <span
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xl leading-none"
              aria-hidden="true"
            >
              {sportIcons[sport.id] ?? "🏆"}
            </span>
            <select
              id="champion-sport"
              value={sportId}
              onChange={(event) => changeSport(event.target.value)}
              className="h-11 w-full appearance-none rounded-md border border-gray-300 bg-white pl-10 pr-9 text-[15px] font-semibold text-macnavy focus:border-macnavy focus:outline-none focus:ring-2 focus:ring-macnavy/15"
            >
              {CHAMPIONSHIP_SPORTS.filter((item) => !item.former).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              <optgroup label="Former MAC sports">
                {CHAMPIONSHIP_SPORTS.filter((item) => item.former).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
          </div>

          {lists.length > 1 && activeList && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                Title
              </p>
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label={`${sport.name} championship lists`}
              >
                {lists.map((list) => {
                  const selected = list.id === activeList.id;
                  return (
                    <button
                      key={list.id}
                      type="button"
                      role="tab"
                      id={`champion-tab-${list.id}`}
                      aria-selected={selected}
                      aria-controls="champion-list-panel"
                      onClick={() => setListId(list.id)}
                      className={`min-h-[44px] rounded-md border px-3 py-2 text-left text-sm font-semibold leading-tight transition-colors ${
                        selected
                          ? "border-macnavy bg-macnavy text-white"
                          : "border-gray-300 bg-white text-gray-700 hover:border-gray-400 hover:text-macnavy"
                      }`}
                    >
                      {list.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {activeList && (
          <div
            id="champion-list-panel"
            role="tabpanel"
            aria-labelledby={
              lists.length > 1 ? `champion-tab-${activeList.id}` : undefined
            }
            className="border-t border-gray-200"
          >
            <div className="px-4 pb-3 pt-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-base font-bold text-macnavy">
                  {activeList.label}
                </h3>
                <span className="text-xs font-semibold uppercase tracking-wide text-macgreenDark">
                  {KIND_LABEL[activeList.kind]}
                </span>
              </div>
              {activeList.description && (
                <p className="mt-1 text-sm leading-relaxed text-gray-600">
                  {activeList.description}
                </p>
              )}
              <p className="mt-1.5 text-xs text-gray-500">
                {activeList.entries.length} seasons
                {range ? ` · ${range}` : ""} · newest first
              </p>
            </div>

            <div className="mx-4 overflow-hidden rounded-md border border-gray-200">
              <div className="grid grid-cols-[5.25rem_1fr] gap-3 border-b border-gray-200 bg-gray-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                <span>Season</span>
                <span>Champion</span>
              </div>
              {decades.map((group) => (
                <div key={group.decade}>
                  <p className="border-b border-gray-200 bg-gray-50 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    {group.decade}
                  </p>
                  <ol>
                    {group.entries.map((entry) => (
                      <ChampionYearRow key={`${entry.season}-${entry.year}`} entry={entry} />
                    ))}
                  </ol>
                </div>
              ))}
            </div>

            {activeList.sourceNote && (
              <p className="px-4 pb-4 pt-2.5 text-xs leading-relaxed text-gray-500">
                Source: {activeList.sourceNote}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
