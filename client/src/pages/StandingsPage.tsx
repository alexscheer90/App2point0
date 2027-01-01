import { useEffect, useMemo, useState } from "react";
import LogoPlate from "@/components/LogoPlate";
import PageHero from "../components/PageHero";
import { Link, useLocation, useSearch } from "wouter";
import { AlertTriangle, RefreshCw, Star, Trophy } from "lucide-react";
import StandingsTable from "../components/StandingsTable";
import type { CurrentChampion } from "../data/currentChampions";
import { useCurrentChampions } from "../lib/liveContent";
import { resolveEspnTeamLogo, resolveExactTeamLogo } from "../utils/teamLogo";
import { useAllStandings, useStandings, useMacSports } from "../hooks/useStandings";
import { useMacSchools } from "../hooks/useSchool";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Sport } from "@shared/schema";
import macLogo from "@assets/IMG_0693.png";

const SPORT_DISPLAY_NAMES: Record<string, string> = {
  baseball: "Baseball",
  mbball: "Basketball - Men",
  wbball: "Basketball - Women",
  fhockey: "Field Hockey",
  football: "Football",
  gym: "Gymnastics",
  wlax: "Lacrosse",
  wsoc: "Soccer",
  softball: "Softball",
  wswim: "Swimming & Diving",
  mswim: "Swimming & Diving",
  rowing: "Women's Rowing",
  wten: "Tennis - Women",
  mten: "Tennis - Men",
  track: "Track & Field",
  wvball: "Volleyball",
  wrestling: "Wrestling",
};

function formatUpdatedAt(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The academic season that contains today's date, shown as 2026–27. */
function currentSeasonLabel(): string {
  const now = new Date();
  const startYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}–${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const STANDINGS_SOURCE_NOTE =
  "Source: MAC regular-season standings from getsomemaction.com. #MSCnarios projections are separate and are not official standings.";

// Sports that award a MAC championship but have no regular-season table on
// the MAC site. They still appear in Standings Leaders with their champion.
const CHAMPIONSHIP_ONLY_SPORTS: Sport[] = [
  {
    id: "rowing",
    name: "Rowing",
    gender: "women",
    displayName: "Women's Rowing",
    showInStandings: true,
  },
];

function StandingsLoadError({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-md">
      <p className="text-sm text-muted-foreground">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-3.5 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}

const StandingsPage = () => {
  const search = useSearch();
  const querySport = new URLSearchParams(search).get("sport");
  const [selectedSport, setSelectedSport] = useState<string>(querySport || "all");
  const [, setLocation] = useLocation();

  const { data: sports } = useMacSports();
  const { data: schools } = useMacSchools();
  const favoriteSchoolId = useFavoriteSchoolId();
  const currentChampions = useCurrentChampions();
  const championBySport = useMemo(
    () => new Map(currentChampions.map((champion) => [champion.sportId, champion])),
    [currentChampions],
  );
  const sportsWithChampionshipOnly = [
    ...(sports || []),
    ...CHAMPIONSHIP_ONLY_SPORTS.filter(
      (extra) => !(sports || []).some((sport) => sport.id === extra.id),
    ),
  ];

  useEffect(() => {
    setSelectedSport(querySport || "all");
  }, [querySport]);

  useEffect(() => {
    if (sportsWithChampionshipOnly.length === 0) return;
    if (
      selectedSport !== "all" &&
      !sportsWithChampionshipOnly.some((sport) => sport.id === selectedSport)
    ) {
      setSelectedSport("all");
    }
  }, [sports, selectedSport]);

  const selectSport = (sportId: string) => {
    setSelectedSport(sportId);
    setLocation(
      sportId === "all" ? "/standings" : `/standings?sport=${encodeURIComponent(sportId)}`,
      { replace: true },
    );
  };

  const allStandingsSports = sportsWithChampionshipOnly.filter(
    (s: Sport) => !s.scheduleOnly && s.showInStandings !== false
  );

  const standingsSports = allStandingsSports;

  // One request covers every sport, so the all view makes one call. A failed
  // request is an error, not an empty table.
  const {
    data: allStandings,
    isLoading: isAllStandingsLoading,
    isError: isAllStandingsError,
    stale: isAllStandingsStale,
    refreshing: isAllStandingsRefreshing,
    staleSports: allStaleSports,
    unavailableSports: allUnavailableSports,
    updatedAt: allStandingsUpdatedAt,
    sportUpdatedAt: allSportUpdatedAt,
    refetch: refetchAllStandings,
    isFetching: isAllStandingsFetching,
  } = useAllStandings();

  const selectedSportObj = sportsWithChampionshipOnly.find((sport: Sport) => sport.id === selectedSport);
  const sportName = selectedSportObj
    ? selectedSportObj.displayName || SPORT_DISPLAY_NAMES[selectedSportObj.id] || selectedSportObj.name
    : selectedSport === "all"
    ? "All Sports"
    : selectedSport.charAt(0).toUpperCase() + selectedSport.charAt(1).toLowerCase() + selectedSport.slice(2);

  const { data: standings, isLoading: isStandingsLoading } = useStandings(
    selectedSport === "all" ? "football" : selectedSport
  );

  // Every school in the sport, with the reader's favourite school highlighted.
  const shownStandings = standings ?? [];

  // A sport is stale when saved rows are shown after a failed refresh, or when
  // a request error left older rows on screen.
  const selectedSportStale =
    selectedSport !== "all" &&
    (allStaleSports.includes(selectedSport) ||
      (isAllStandingsError && shownStandings.length > 0));
  const selectedSportUpdatedAt =
    allSportUpdatedAt[selectedSport] ?? allStandingsUpdatedAt ?? null;

  const selectedChampion = selectedSport === "all" ? undefined : championBySport.get(selectedSport);

  // A champion can be a school that left the MAC (for example Northern Illinois
  // in baseball), so fall back to the name and the logo list when the school is
  // not in the app's school list.
  const championLogo = (champion: CurrentChampion) => {
    const school = schools?.find((sc) => sc.id === champion.schoolId);
    return (
      school?.logoUrl ??
      resolveExactTeamLogo(champion.schoolName) ??
      resolveEspnTeamLogo(champion.schoolName)
    );
  };

  return (
    <div className="pb-6">
      <PageHero
        kicker="Every sport · Every table"
        title="Standings"
        watermark="STANDINGS"
      />
      <div className="relative px-4 pt-4">
        {selectedSport === "all" ? (
          <>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-2xl font-black italic text-macnavy">Standings Leaders</h2>
              <LogoPlate
                size="sm"
                src={macLogo}
                teamName="Mid-American Conference"
                alt="MAC Conference Logo"
              />
            </div>
            <p className="text-sm text-muted-foreground mb-2">
              First place in each sport. Rows with a trophy show the current champion.
              Tap a sport for full standings.
            </p>
            <p className="mb-4 text-[11px] leading-4 text-gray-500">
              {currentSeasonLabel()} season. {STANDINGS_SOURCE_NOTE}
            </p>
            {(isAllStandingsStale ||
              (isAllStandingsError && Object.keys(allStandings).length > 0)) && (
              <div
                className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900"
                role="status"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  Some MAC standings could not be refreshed. Showing the last verified tables.
                  {allStandingsUpdatedAt
                    ? ` Last updated ${formatUpdatedAt(allStandingsUpdatedAt)}.`
                    : ""}
                </p>
              </div>
            )}
            {!isAllStandingsStale && !isAllStandingsError && isAllStandingsRefreshing && (
              <p className="-mt-2 mb-3 text-[11px] text-gray-500" role="status">
                Checking for updated standings…
              </p>
            )}
            {!isAllStandingsStale && !isAllStandingsError && !isAllStandingsRefreshing && allStandingsUpdatedAt && (
              <p className="-mt-2 mb-3 text-[11px] text-gray-500">
                Last updated {formatUpdatedAt(allStandingsUpdatedAt)}
              </p>
            )}
            {isAllStandingsError && Object.keys(allStandings).length === 0 && (
              <StandingsLoadError
                message="Standings could not be loaded right now. Check your connection and try again."
                onRetry={() => {
                  void refetchAllStandings();
                }}
                retrying={isAllStandingsFetching}
              />
            )}
            {!(isAllStandingsError && Object.keys(allStandings).length === 0) && (
              <>
            <div className="flex items-center justify-between px-4 pb-1">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Sport</span>
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Leader / Tournament Champion
              </span>
            </div>

            {isAllStandingsLoading ? (
              <div className="space-y-2">
                {standingsSports.map((s: Sport) => (
                  <Skeleton key={s.id} className="h-14 w-full" />
                ))}
              </div>
            ) : (
              <div className="gd-plain-card">
                {standingsSports.map((sport: Sport) => {
                  const entries = allStandings?.[sport.id] ?? [];
                  const rows = entries.slice(0, 1);
                  const champion = championBySport.get(sport.id);

                  // Out-of-season sports show the current champion instead of a
                  // leader that may come from last season's final table.
                  if (champion) {
                    const logo = championLogo(champion);
                    const favoriteChampion = Boolean(
                      favoriteSchoolId && champion.schoolId === favoriteSchoolId,
                    );
                    return (
                      <button
                        key={sport.id}
                        onClick={() => selectSport(sport.id)}
                        className={cn("gd-plain-row", favoriteChampion && "is-favorite")}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <div className="flex flex-col items-end flex-shrink-0">
                          <div className="flex items-center gap-2">
                            {logo ? <LogoPlate size="xs" src={logo} teamName={champion.schoolName} /> : null}
                            <span className="text-sm font-semibold text-gray-800">
                              {champion.schoolName}
                            </span>
                            {favoriteChampion && (
                              <Star
                                role="img"
                                aria-label="Your favorite team"
                                size={13}
                                className="shrink-0 fill-current text-macgreenDark"
                              />
                            )}
                          </div>
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                            <Trophy size={10} aria-hidden="true" />
                            {champion.title} · {champion.season}
                          </span>
                        </div>
                      </button>
                    );
                  }

                  if (rows.length === 0) {
                    return (
                      <button
                        key={sport.id}
                        onClick={() => selectSport(sport.id)}
                        className="gd-plain-row"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <span className="text-xs text-gray-400">
                          {allUnavailableSports.includes(sport.id) ? "Unavailable" : "No data"}
                        </span>
                      </button>
                    );
                  }

                  return rows.map((row) => {
                    const school = schools?.find((sc) => sc.id === row.schoolId);
                    const favoriteLeader = Boolean(
                      favoriteSchoolId && row.schoolId === favoriteSchoolId,
                    );
                    return (
                      <button
                        key={`${sport.id}-${row.schoolId}`}
                        onClick={() => selectSport(sport.id)}
                        className={cn("gd-plain-row", favoriteLeader && "is-favorite")}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        {school ? (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {school.logoUrl ? <LogoPlate size="xs" src={school.logoUrl} teamName={school.name} /> : null}
                            <span className="text-sm font-semibold text-gray-800">{school.name}</span>
                            {favoriteLeader && (
                              <Star
                                role="img"
                                aria-label="Your favorite team"
                                size={13}
                                className="shrink-0 fill-current text-macgreenDark"
                              />
                            )}
                            <span className="text-xs text-muted-foreground">
                              {row.conference.wins}-{row.conference.losses}
                              {row.conference.ties ? `-${row.conference.ties}` : ""}
                              {" / "}
                              {row.overall.wins}-{row.overall.losses}
                              {row.overall.ties ? `-${row.overall.ties}` : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">No data</span>
                        )}
                      </button>
                    );
                  });
                })}
              </div>
            )}
              </>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={() => selectSport("all")} className="gd-more-link mb-3">
              ← All Sports
            </button>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-2xl font-black italic text-macnavy">{sportName} Standings</h2>
              <LogoPlate
                size="sm"
                src={macLogo}
                teamName="Mid-American Conference"
                alt="MAC Conference Logo"
              />
            </div>

            <p className="mb-2 text-xs text-muted-foreground">
              Tap a team for its season schedule, stats and players.
            </p>
            <p className="mb-2 text-[11px] leading-4 text-gray-500">
              {currentSeasonLabel()} season. {STANDINGS_SOURCE_NOTE}
            </p>
            {favoriteSchoolId && shownStandings.some((row) => row.schoolId === favoriteSchoolId) && (
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-macgreenDark">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                Your favorite team is marked. Standings order is unchanged.
              </p>
            )}
            {selectedChampion && (
              <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                  <Trophy size={12} aria-hidden="true" />
                  {selectedChampion.title} shown
                </p>
                <p className="mt-0.5 text-sm font-semibold text-macnavy">
                  {selectedChampion.schoolName}
                  <span className="font-normal text-gray-600">
                    {" "}
                    · {selectedChampion.season} {selectedChampion.title}
                  </span>
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  This is the current champion. The standings below are regular season.
                </p>
                <Link
                  href={`/news/article?url=${encodeURIComponent(selectedChampion.sourceUrl)}`}
                  className="text-xs font-medium text-gray-600 underline"
                >
                  Read source
                </Link>
              </div>
            )}
            {selectedSportStale && (
              <div
                className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900"
                role="status"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  The MAC standings page did not answer. Showing the last verified {sportName}{" "}
                  standings
                  {selectedSportUpdatedAt
                    ? ` from ${formatUpdatedAt(selectedSportUpdatedAt)}`
                    : ""}
                  .
                </p>
              </div>
            )}
            {!selectedSportStale && !isAllStandingsError && selectedSportUpdatedAt && (
              <p className="mb-2 text-[11px] text-gray-500">
                Last updated {formatUpdatedAt(selectedSportUpdatedAt)}
              </p>
            )}
            {isAllStandingsError && shownStandings.length === 0 ? (
              <StandingsLoadError
                message={`${sportName} standings could not be loaded right now. Check your connection and try again.`}
                onRetry={() => {
                  void refetchAllStandings();
                }}
                retrying={isAllStandingsFetching}
              />
            ) : isStandingsLoading ? (
              <Skeleton className="w-full h-96" />
            ) : shownStandings.length > 0 ? (
              <div className="relative">
                <StandingsTable
                  sport={selectedSport}
                  entries={shownStandings}
                  favoriteSchoolId={favoriteSchoolId}
                />
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200">
                <p className="text-muted-foreground">
                  {allUnavailableSports.includes(selectedSport)
                    ? `${sportName} standings could not be loaded right now.`
                    : selectedChampion
                      ? `${sportName} has no regular-season standings table. ${selectedChampion.schoolName} won the ${selectedChampion.season} ${selectedChampion.title}.`
                      : `No standings data available for ${sportName}.`}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StandingsPage;
