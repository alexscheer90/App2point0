import { useEffect, useMemo, useState } from "react";
import LogoPlate from "@/components/LogoPlate";
import PageHero from "../components/PageHero";
import { Link, useLocation, useSearch } from "wouter";
import { RefreshCw, Star, Trophy } from "lucide-react";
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
import { conferencePlayStarted, standingsLeaders } from "@shared/standingsDisplay";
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

/** The academic season that contains today's date, shown as 2026–27. */
function currentSeasonLabel(): string {
  const now = new Date();
  const startYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}–${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const STANDINGS_SOURCE_NOTE =
  "Source: MAC regular-season standings from getsomemaction.com. #MSCnarios projections are separate and are not official standings.";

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
        className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-gray-300 px-4 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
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
  const sportsWithChampionshipOnly = sports || [];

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
    unavailableSports: allUnavailableSports,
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

  const selectedChampion = selectedSport === "all" ? undefined : championBySport.get(selectedSport);
  const selectedSeason = shownStandings[0]?.season ?? selectedChampion?.season;
  const selectedSeasonText = selectedSeason
    ? `${selectedSeason} season`
    : `${currentSeasonLabel()} season`;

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
              First place in each sport. Rows with a trophy show the current champion. Tap a
              sport for full standings.
            </p>
            <p className="mb-4 text-[11px] leading-4 text-gray-500">
              Spring sports keep the last completed table until the new season begins.{" "}
              {STANDINGS_SOURCE_NOTE}
            </p>
            {isAllStandingsError && Object.keys(allStandings).length === 0 && (
              <StandingsLoadError
                message="We couldn't load standings right now. Try again."
                onRetry={() => {
                  void refetchAllStandings();
                }}
                retrying={isAllStandingsFetching}
              />
            )}
            {!(isAllStandingsError && Object.keys(allStandings).length === 0) && (
              <>
            <div className="gd-leader-head px-4 pb-1">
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
                  const conferenceStarted = conferencePlayStarted(entries);
                  const leaders = standingsLeaders(entries);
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
                        className={cn("gd-plain-row gd-leader-row", favoriteChampion && "is-favorite")}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="break-words text-sm font-medium leading-tight text-gray-900">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <div className="flex min-w-0 max-w-full flex-col items-end">
                          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
                            {logo ? <LogoPlate size="xs" src={logo} teamName={champion.schoolName} /> : null}
                            <span className="min-w-0 break-words text-right text-sm font-semibold leading-tight text-gray-800">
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
                          <span className="mt-0.5 block text-right text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                            <Trophy
                              size={10}
                              aria-hidden="true"
                              className="mr-1 inline-block shrink-0 align-[-1px]"
                            />
                            {champion.title} ·{" "}
                            <span className="whitespace-nowrap">{champion.season}</span>
                          </span>
                        </div>
                      </button>
                    );
                  }

                  if (entries.length === 0) {
                    return (
                      <button
                        key={sport.id}
                        onClick={() => selectSport(sport.id)}
                        className="gd-plain-row gd-leader-row"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="break-words text-sm font-medium leading-tight text-gray-900">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <span className="break-words text-right text-xs text-gray-400">
                          {allUnavailableSports.includes(sport.id) ? "Not available" : "Not listed"}
                        </span>
                      </button>
                    );
                  }

                  // Before the first conference contest there is no leader.
                  if (!conferenceStarted) {
                    return (
                      <button
                        key={sport.id}
                        onClick={() => selectSport(sport.id)}
                        className="gd-plain-row gd-leader-row"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="break-words text-sm font-medium leading-tight text-gray-900">
                            {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          </span>
                        </div>
                        <span className="break-words text-right text-xs text-gray-400">Conference play not started</span>
                      </button>
                    );
                  }

                  const row = leaders[0];
                  if (!row) return null;
                  const leaderEntries = leaders.map((leader) => ({
                    leader,
                    school: schools?.find((sc) => sc.id === leader.schoolId),
                  }));
                  const favoriteLeader = leaderEntries.some(
                    ({ school }) => school && favoriteSchoolId === school.id,
                  );
                  const tiedLeaders = leaderEntries.length > 1;
                  return (
                    <button
                      key={`${sport.id}-${row.schoolId}`}
                      onClick={() => selectSport(sport.id)}
                      className={cn("gd-plain-row gd-leader-row", favoriteLeader && "is-favorite")}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="break-words text-sm font-medium leading-tight text-gray-900">
                          {SPORT_DISPLAY_NAMES[sport.id] || sport.name}
                          {tiedLeaders && (
                            <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                              Tied
                            </span>
                          )}
                        </span>
                      </div>
                      {leaderEntries.every(({ school }) => Boolean(school)) ? (
                        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
                          {leaderEntries.map(({ leader, school }) => (
                            <span key={leader.schoolId} className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                              {school?.logoUrl ? (
                                <LogoPlate size="xs" src={school.logoUrl} teamName={school.name!} />
                              ) : null}
                              <span className="min-w-0 break-words text-right text-sm font-semibold leading-tight text-gray-800">{school!.name}</span>
                            </span>
                          ))}
                          {favoriteLeader && (
                            <Star
                              role="img"
                              aria-label="Your favorite team"
                              size={13}
                              className="shrink-0 fill-current text-macgreenDark"
                            />
                          )}
                          <span className="text-xs text-muted-foreground">
                            {row.conference.winningPercentage.toFixed(3).replace(/^0+/, "")}
                            {" · "}
                            {row.overall.wins}-{row.overall.losses}
                            {row.overall.ties ? `-${row.overall.ties}` : ""}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">Not listed</span>
                      )}
                    </button>
                  );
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

            <p className="mb-2 text-[11px] leading-4 text-gray-500">
              {selectedSeasonText}. {STANDINGS_SOURCE_NOTE}
            </p>
            {favoriteSchoolId && shownStandings.some((row) => row.schoolId === favoriteSchoolId) && (
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-macgreenDark">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                Your favorite team is marked.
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
            {(isAllStandingsError || allUnavailableSports.includes(selectedSport)) &&
            shownStandings.length === 0 &&
            !selectedChampion ? (
              <StandingsLoadError
                message={`We couldn't load ${sportName} standings right now. Try again.`}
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
                  {selectedChampion
                    ? `${sportName} has no regular-season standings table. ${selectedChampion.schoolName} won the ${selectedChampion.season} ${selectedChampion.title}.`
                    : `No standings are listed for ${sportName} right now.`}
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
