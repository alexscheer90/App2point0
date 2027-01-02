import { useMemo, useState } from "react";
import { Trophy } from "lucide-react";
import type { Rivalry } from "@shared/schema";
import PageHero from "../components/PageHero";
import RivalryCard from "../components/RivalryCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useRivalries } from "../hooks/useRivalries";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import {
  RIVALRY_SPORT_LABELS,
  getRivalryFilterSchools,
  getRivalryScope,
  getRivalrySportId,
  isRivalrySupported,
} from "../lib/rivalries";

type RivalryTab = "mac" | "non-conference";

const STATUS_ORDER: Record<string, number> = {
  active: 0,
  intermittent: 1,
  dormant: 2,
  historical: 3,
};

const tabs: { id: RivalryTab; label: string }[] = [
  { id: "mac", label: "MAC Rivalries" },
  { id: "non-conference", label: "Non-Con Rivals" },
];

const RivalriesPage = () => {
  const { data: rivalries, isLoading } = useRivalries();
  const favoriteSchoolId = useFavoriteSchoolId();
  const [activeTab, setActiveTab] = useState<RivalryTab>("mac");
  const [schoolFilter, setSchoolFilter] = useState("all");
  const [sportFilter, setSportFilter] = useState("all");

  const supported = useMemo(
    () => (rivalries ?? []).filter((rivalry) => isRivalrySupported(rivalry)),
    [rivalries],
  );

  const schools = useMemo(
    () => getRivalryFilterSchools(favoriteSchoolId),
    [favoriteSchoolId],
  );

  const sportIds = useMemo(() => {
    const ids = new Set<string>();
    for (const rivalry of supported) ids.add(getRivalrySportId(rivalry));
    return Array.from(ids).sort();
  }, [supported]);

  const filteredRivalries = useMemo(() => {
    return supported
      .map((rivalry, index) => ({ rivalry, index }))
      .filter(({ rivalry }) => getRivalryScope(rivalry) === activeTab)
      .filter(({ rivalry }) => {
        if (schoolFilter !== "all") {
          const ids = [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id];
          if (!ids.includes(schoolFilter)) return false;
        }
        if (sportFilter !== "all" && getRivalrySportId(rivalry) !== sportFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aFavorite =
          favoriteSchoolId &&
          [a.rivalry.team1Id, a.rivalry.team2Id, a.rivalry.team3Id].includes(favoriteSchoolId);
        const bFavorite =
          favoriteSchoolId &&
          [b.rivalry.team1Id, b.rivalry.team2Id, b.rivalry.team3Id].includes(favoriteSchoolId);
        const favoriteDiff = Number(Boolean(bFavorite)) - Number(Boolean(aFavorite));
        if (favoriteDiff !== 0) return favoriteDiff;
        const statusA = STATUS_ORDER[a.rivalry.status ?? "active"] ?? 4;
        const statusB = STATUS_ORDER[b.rivalry.status ?? "active"] ?? 4;
        if (statusA !== statusB) return statusA - statusB;
        return a.index - b.index;
      })
      .map(({ rivalry }) => rivalry);
  }, [supported, activeTab, schoolFilter, sportFilter, favoriteSchoolId]);

  const countForTab = (tab: RivalryTab) =>
    supported.filter((rivalry) => getRivalryScope(rivalry) === tab).length;

  const hasFilters = schoolFilter !== "all" || sportFilter !== "all";
  const formatCount = (count: number, noun: string) => {
    const plural = noun === "rivalry" ? "rivalries" : `${noun}s`;
    return `${count} ${count === 1 ? noun : plural}`;
  };

  return (
    <div className="pb-6">
      <PageHero
        kicker="MAC Legacy"
        title="Rivalries"
        watermark="RIVALRY"
      />

      <div className="gd-section">
        <div className="gd-rivalry-tabs" role="tablist" aria-label="Rivalry type">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`rivalry-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls="rivalries-panel"
              className={`gd-rivalry-tab${activeTab === tab.id ? " is-active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <span className="gd-rivalry-tab-count">{countForTab(tab.id)}</span>
            </button>
          ))}
        </div>

        <div className="gd-rivalry-filters">
          <div className="gd-rivalry-filter-grid">
            <div>
              <label htmlFor="rivalry-school-filter" className="gd-rivalry-filter-label">
                School
              </label>
              <select
                id="rivalry-school-filter"
                value={schoolFilter}
                onChange={(event) => setSchoolFilter(event.target.value)}
                className="gd-rivalry-select"
              >
                <option value="all">All schools</option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                    {school.id === favoriteSchoolId ? " (Favorite)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rivalry-sport-filter" className="gd-rivalry-filter-label">
                Sport
              </label>
              <select
                id="rivalry-sport-filter"
                value={sportFilter}
                onChange={(event) => setSportFilter(event.target.value)}
                className="gd-rivalry-select"
              >
                <option value="all">All sports</option>
                {sportIds.map((sportId) => (
                  <option key={sportId} value={sportId}>
                    {RIVALRY_SPORT_LABELS[sportId] ?? sportId}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-gray-600" role="status" aria-live="polite">
              Showing {formatCount(filteredRivalries.length, "rivalry")} in{" "}
              {activeTab === "mac" ? "MAC Rivalries" : "Non-Con Rivals"}
              {favoriteSchoolId ? ". Rivalries for your favorite school are listed first." : "."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSchoolFilter("all");
                  setSportFilter("all");
                }}
                className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-xs font-semibold underline"
                style={{ color: "var(--ink)" }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div
          id="rivalries-panel"
          role="tabpanel"
          aria-labelledby={`rivalry-tab-${activeTab}`}
        >
          {isLoading || !rivalries ? (
            <div className="gd-rivalries-grid">
              <Skeleton className="h-64 w-full rounded-xl" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </div>
          ) : filteredRivalries.length > 0 ? (
            <div className="gd-rivalries-grid">
              {filteredRivalries.map((rivalry: Rivalry) => (
                <RivalryCard key={rivalry.id} rivalry={rivalry} favoriteSchoolId={favoriteSchoolId} />
              ))}
            </div>
          ) : (
            <div className="gd-plain-card flex flex-col items-center gap-2 p-8 text-center">
              <Trophy className="h-10 w-10 text-gray-300" aria-hidden="true" />
              <p className="text-sm text-gray-500">
                {hasFilters
                  ? "No rivalries match these filters."
                  : activeTab === "mac"
                    ? "No MAC rivalries available."
                    : "No non-conference rivals available."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RivalriesPage;
