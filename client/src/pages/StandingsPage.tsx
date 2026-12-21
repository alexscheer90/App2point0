import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { Star, Trophy } from "lucide-react";
import StandingsTable from "../components/StandingsTable";
import { getCurrentChampion, type CurrentChampion } from "../data/currentChampions";
import { resolveEspnTeamLogo, resolveExactTeamLogo } from "../utils/teamLogo";
import { useStandings, useMacSports } from "../hooks/useStandings";
import { useMacSchools } from "../hooks/useSchool";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { getAllStandings } from "../lib/api";
import { Skeleton } from "@/components/ui/skeleton";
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
  wten: "Tennis - Women",
  mten: "Tennis - Men",
  track: "Track & Field",
  wvball: "Volleyball",
  wrestling: "Wrestling",
};

const StandingsPage = () => {
  const search = useSearch();
  const querySport = new URLSearchParams(search).get("sport");
  const [selectedSport, setSelectedSport] = useState<string>(querySport || "all");
  const [, setLocation] = useLocation();

  const { data: sports } = useMacSports();
  const { data: schools } = useMacSchools();
  const favoriteSchoolId = useFavoriteSchoolId();

  useEffect(() => {
    setSelectedSport(querySport || "all");
  }, [querySport]);

  useEffect(() => {
    if (!sports || sports.length === 0) return;
    if (selectedSport !== "all" && !sports.some((sport) => sport.id === selectedSport)) {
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

  const allStandingsSports = (sports || []).filter(
    (s: Sport) => !s.scheduleOnly && s.showInStandings !== false
  );

  const standingsSports = allStandingsSports;

  // One request covers every sport, so the all view makes one call.
  const { data: allStandings, isLoading: isAllStandingsLoading } = useQuery({
    queryKey: ["/api/sheets/standings"],
    queryFn: getAllStandings,
    staleTime: 1000 * 60 * 5,
  });

  const selectedSportObj = sports?.find((sport: Sport) => sport.id === selectedSport);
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

  const selectedChampion = selectedSport === "all" ? undefined : getCurrentChampion(selectedSport);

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
    <div className="py-4 page-enter">
      <div className="px-4 relative">
        {selectedSport === "all" ? (
          <>
            <div className="flex items-center mb-3">
              <h2 className="font-bold text-xl mr-3">Standings Leaders</h2>
              <div className="w-10 h-10">
                <img src={macLogo} alt="MAC Conference Logo" className="w-full h-full object-contain" />
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              First place in each sport. Rows with a trophy show the tournament champion.
              Tap a sport for full standings.
            </p>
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
              <div className="bg-white rounded-lg shadow-md overflow-hidden border border-gray-200 divide-y divide-gray-200">
                {standingsSports.map((sport: Sport) => {
                  const entries = allStandings?.[sport.id] ?? [];
                  const rows = entries.slice(0, 1);
                  const champion = getCurrentChampion(sport.id);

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
                        className={`w-full flex items-center justify-between gap-2 px-4 py-3 hover:bg-gray-50 text-left hover-lift border-l-4 ${
                          favoriteChampion ? "bg-green-50/70" : ""
                        }`}
                        style={{ borderLeftColor: '#D97706' }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <div className="flex flex-col items-end flex-shrink-0">
                          <div className="flex items-center gap-2">
                            {logo ? (
                              <img src={logo} alt="" className="w-6 h-6 object-contain" />
                            ) : null}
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
                            Tournament champion · {champion.season}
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
                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 text-left hover-lift border-l-4"
                        style={{ borderLeftColor: '#9CA3AF' }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <span className="text-xs text-gray-400">No data</span>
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
                        className={`w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 text-left hover-lift border-l-4 ${
                          favoriteLeader ? "bg-green-50/70" : ""
                        }`}
                        style={{ borderLeftColor: school?.primaryColor || '#9CA3AF' }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-sm font-medium text-gray-900 truncate">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        {school ? (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {school.logoUrl ? (
                              <img src={school.logoUrl} alt="" className="w-6 h-6 object-contain" />
                            ) : null}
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
        ) : (
          <>
            <button
              onClick={() => selectSport("all")}
              className="mb-3 text-sm text-macnavy hover:underline"
            >
              ← All Sports
            </button>
            <div className="flex items-center mb-3">
              <h2 className="font-bold text-xl mr-3">{sportName} Standings</h2>
              <div className="w-10 h-10">
                <img src={macLogo} alt="MAC Conference Logo" className="w-full h-full object-contain" />
              </div>
            </div>

            <p className="mb-2 text-xs text-muted-foreground">
              Tap a team for its season schedule, stats and players.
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
                  Tournament champion shown
                </p>
                <p className="mt-0.5 text-sm font-semibold text-macnavy">
                  {selectedChampion.schoolName}
                  <span className="font-normal text-gray-600">
                    {" "}
                    · {selectedChampion.season} {selectedChampion.title}
                  </span>
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  This is the tournament champion. The standings below are regular season.
                </p>
                <Link
                  href={`/news/article?url=${encodeURIComponent(selectedChampion.sourceUrl)}`}
                  className="text-xs font-medium text-gray-600 underline"
                >
                  Read source
                </Link>
              </div>
            )}
            {isStandingsLoading ? (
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
                <p className="text-muted-foreground">No standings data available for {sportName}.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StandingsPage;
