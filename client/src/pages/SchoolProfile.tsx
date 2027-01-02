import { useParams, Link, useSearch } from "wouter";
import SafeImage from "@/components/SafeImage";
import LogoPlate from "@/components/LogoPlate";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Star, Trophy, Music, Utensils, Pause, Users, BarChart, Ticket, ExternalLink } from "lucide-react";

// Import school logo images
import akronLogo from "@assets/Akron.png";
import bgsuLogo from "@assets/BGSU.png";
import ballStateLogo from "@assets/Ball State.png";
import buffaloLogo from "@assets/Buffalo.png";
import cmuLogo from "@assets/CMU.png";
import emuLogo from "@assets/EMU.png";
import kentStateLogo from "@assets/Kent State.png";
import miamiLogo from "@assets/Miami.png";
import ohioLogo from "@assets/Ohio.png";
import toledoLogo from "@assets/Toledo.png";
import wmuLogo from "@assets/WMU.png";
import { useSchool } from "../hooks/useSchool";
import { useSchoolGames, matchesSport } from "../hooks/useScores";
import { useSchoolNews } from "../hooks/useNews";
import { useSchoolStandings } from "../hooks/useStandings";
import { useSchoolRivalries } from "../hooks/useRivalries";
import { useSchoolSounds } from "../hooks/useSchoolSounds";
import { useLocalEats } from "../hooks/useLocalEats";
import { useTeamStats } from "../hooks/useTeamStats";
import { usePlayers } from "../hooks/usePlayers";
import { useSchoolSiteSchedule, type SchoolSiteGame } from "../hooks/useSchoolSiteSchedule";
import GameScoreCard from "../components/GameScoreCard";
import ScoreListRow from "../components/ScoreListRow";
import NewsItem from "../components/NewsItem";
import PublisherBrowserActions from "../components/PublisherBrowserActions";
import PageHero from "../components/PageHero";
import { hasNativeArticleReader } from "../lib/publisherBrowser";
import { resolveEspnTeamLogo, resolveExactTeamLogo } from "../utils/teamLogo";
import { sportIcon } from "../data/sportIcons";
import StandingsTable from "../components/StandingsTable";
import { macSports } from "../data/macSports";
import { macSchools } from "../data/macSchools";
import RivalryCard from "../components/RivalryCard";
import SchoolSoundCard from "../components/SchoolSoundCard";
import LocalEatCard from "../components/LocalEatCard";
import TeamStatsCard from "../components/TeamStatsCard";
import PlayerRoster from "../components/PlayerRoster";
import { Skeleton } from "@/components/ui/skeleton";
import { setFavoriteSchool, useFavoriteSchoolId } from "../lib/favoriteSchool";
import { useToast } from "@/hooks/use-toast";
import { Game, NewsItem as NewsItemType } from "@shared/schema";
import { MAC_AFFILIATE_MEMBERSHIPS, isAffiliateMembershipActive } from "@shared/conferenceMembership";
import { Fragment, useState } from "react";
import { usePersistentState } from "../hooks/usePersistentState";
import { mergeSchoolSchedule } from "../lib/schoolSchedule";
import { format } from "date-fns";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { getTicketUrl } from "../lib/ticketLinks";

const SPORT_LABELS: Record<string, string> = {
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  football: "Football",
  baseball: "Baseball",
  softball: "Softball",
  volleyball: "Volleyball",
  msoccer: "Soccer",
  wsoccer: "Soccer",
  soccer: "Soccer",
  wrestling: "Wrestling",
  gymnastics: "Gymnastics",
  mswim: "Men's Swimming & Diving",
  wswim: "Women's Swimming & Diving",
  swimming: "Swimming & Diving",
  mgolf: "Men's Golf",
  wgolf: "Women's Golf",
  golf: "Golf",
  mtennis: "Men's Tennis",
  wtennis: "Women's Tennis",
  mten: "Men's Tennis",
  wten: "Women's Tennis",
  tennis: "Tennis",
  wvball: "Volleyball",
  wsoc: "Soccer",
  gym: "Gymnastics",
  crosscountry: "Cross Country",
  xc: "Cross Country",
  track: "Track & Field",
  fhockey: "Field Hockey",
  wlax: "Lacrosse",
};

function sportLabel(sportId: string): string {
  if (SPORT_LABELS[sportId]) return SPORT_LABELS[sportId];
  const cleaned = sportId.replace(/^[mw](?=[a-z])/, "");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** Logo for an opponent named by a school athletics site schedule, or none for an event. */
function opponentLogo(name: string): string | undefined {
  return resolveExactTeamLogo(name) || resolveEspnTeamLogo(name) || undefined;
}

/** One game that exists only on the school athletics site schedule. */
function SiteScheduleRow({ game }: { game: SchoolSiteGame }) {
  const start = new Date(game.date);
  const hasDate = Number.isFinite(start.getTime());
  const won = game.result?.startsWith("W");
  const lost = game.result?.startsWith("L");
  const logo = opponentLogo(game.opponent);
  return (
    <div className="gd-plain-row">
      <div className="flex min-w-0 items-center gap-2.5">
        <LogoPlate
          size="xs"
          src={logo}
          icon={logo ? undefined : sportIcon(game.sportId)}
          teamName={game.opponent}
        />
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">
            {hasDate ? `${format(start, "EEE, MMM d")} · ${format(start, "h:mm a")}` : "Date TBD"}
          </p>
          <p className="text-sm font-extrabold leading-snug" style={{ color: "var(--ink)" }}>
            <span className="mr-1.5 text-[10px] font-bold uppercase text-gray-500">
              {game.home ? "vs" : "at"}
            </span>
            {game.opponent}
          </p>
          {game.venue && (
            <p className="truncate text-xs text-gray-500">{game.venue}</p>
          )}
        </div>
      </div>
      {game.result && (
        <span
          className={`shrink-0 text-sm font-extrabold ${
            won ? "text-[rgb(var(--mac-green-dark-rgb))]" : lost ? "text-red-600" : "text-gray-700"
          }`}
        >
          {game.result}
        </span>
      )}
    </div>
  );
}

const SchoolProfile = () => {
  const { toast } = useToast();
  const { id } = useParams();
  const schoolId = id || "";
  // The standings cards link here with ?sport=wvball, so the page opens on
  // the sport the reader picked instead of every sport at once.
  const search = useSearch();
  const sportParam =
    new URLSearchParams(search.replace(/^\?/, "")).get("sport") || "all";
  const [selectedNews, setSelectedNews] = useState<NewsItemType | null>(null);
  const [showNewsDialog, setShowNewsDialog] = useState(false);
  // A deep-linked sport (?sport=...) gets its own saved picker, so it always
  // opens on that sport without erasing the reader's usual choices. Otherwise
  // tabs and sport pickers come back exactly as they were left.
  const sportKeySuffix = sportParam === "all" ? "" : `:${sportParam}`;
  const [selectedSportForStats, setSelectedSportForStats] = usePersistentState<string | null>(
    `school:${schoolId}:stats${sportKeySuffix}`,
    sportParam === "all" ? null : sportParam,
  );
  const [selectedSportForPlayers, setSelectedSportForPlayers] = usePersistentState<string | null>(
    `school:${schoolId}:players${sportKeySuffix}`,
    sportParam,
  );
  const [selectedSportForSchedule, setSelectedSportForSchedule] = usePersistentState<string>(
    `school:${schoolId}:schedule${sportKeySuffix}`,
    sportParam,
  );
  // Only the visible tab loads its network data. Schedule is the default tab.
  const [activeTab, setActiveTab] = usePersistentState<string>(`school:${schoolId}:tab`, "schedule");
  
  const {
    data: school,
    isLoading: isSchoolLoading,
    isError: isSchoolError,
    refetch: refetchSchool,
  } = useSchool(schoolId);
  const {
    allGames,
    liveGames,
    isLoading: isGamesLoading,
  } = useSchoolGames(schoolId, { enabled: activeTab === "schedule" });
  const {
    featuredNews,
    regularNews,
    isLoading: isNewsLoading,
    error: newsError,
    refetch: refetchNews,
    isFetching: isNewsFetching,
  } = useSchoolNews(schoolId, { enabled: activeTab === "news" });
  // Combine featured and regular news for display
  const news = [...(featuredNews || []), ...(regularNews || [])];
  const {
    data: standings,
    isLoading: isStandingsLoading,
    isError: isStandingsError,
    refetch: refetchStandings,
  } = useSchoolStandings(schoolId, { enabled: activeTab === "standings" });
  const { data: rivalries, isLoading: isRivalriesLoading } = useSchoolRivalries(schoolId, {
    enabled: activeTab === "rivalries",
  });
  const { data: schoolSounds, isLoading: isSchoolSoundsLoading } = useSchoolSounds(schoolId, {
    enabled: activeTab === "sounds",
  });
  const { data: localEats, isLoading: isLocalEatsLoading } = useLocalEats(schoolId, {
    enabled: activeTab === "eats",
  });
  // Team statistics are secondary content. Load them only when the reader
  // opens the Team Stats tab, never on the initial school profile render.
  const { data: teamStats, isLoading: isTeamStatsLoading } = useTeamStats(
    activeTab === "stats" ? schoolId : "",
  );
  const {
    data: playersResult,
    isLoading: isPlayersLoading,
    isError: isPlayersError,
    isFetching: isPlayersFetching,
    refetch: refetchPlayers,
  } = usePlayers(schoolId, "all", {
    enabled: activeTab === "players",
  });
  const players = playersResult?.players;
  const statsSportId =
    teamStats && teamStats.length > 0
      ? selectedSportForStats && teamStats.some((stat) => stat.sportId === selectedSportForStats)
        ? selectedSportForStats
        : teamStats[0].sportId
      : null;

  // The MAC calendar only lists current games, so a finished season shows
  // nothing. The school's own site has the full season, so use it to fill in.
  const siteSportId =
    selectedSportForSchedule && selectedSportForSchedule !== "all"
      ? selectedSportForSchedule
      : undefined;
  const {
    data: siteSeason,
    isLoading: isSiteScheduleLoading,
    isError: isSiteScheduleError,
    isFetching: isSiteScheduleFetching,
    refetch: refetchSiteSchedule,
  } = useSchoolSiteSchedule(schoolId, siteSportId, {
    enabled: activeTab === "schedule" && Boolean(siteSportId),
  });
  const siteSchedule = siteSeason?.games ?? [];
  const siteSeasonLabel = siteSeason?.season ?? "";
  
  // The favourite school lives on the device, so this needs no request.
  const favoriteSchoolId = useFavoriteSchoolId();
  const isFavorite = favoriteSchoolId === schoolId;

  const toggleFavorite = () => {
    const next = isFavorite ? null : schoolId;
    setFavoriteSchool(next);
    toast({
      title: next ? "Added to favorites" : "Removed from favorites",
      description: next
        ? "This school has been added to your favorites."
        : "This school has been removed from your favorites.",
    });
  };
  
  const handleNewsClick = (newsItem: NewsItemType) => {
    setSelectedNews(newsItem);
    setShowNewsDialog(true);
  };
  
  const handleCloseNewsDialog = () => {
    setShowNewsDialog(false);
  };
  
  // Function to get the school logo based on school ID
  const getSchoolLogo = (schoolId: string): string | undefined => {
    switch (schoolId) {
      case "akron":
        return akronLogo;
      case "ballstate":
        return ballStateLogo;
      case "bowlinggreen":
        return bgsuLogo;
      case "buffalo":
        return buffaloLogo;
      case "centralmichigan":
        return cmuLogo;
      case "easternmichigan":
        return emuLogo;
      case "kentstate":
        return kentStateLogo;
      case "miamioh": // Fixed Miami school ID
        return miamiLogo;
      case "sacramentostate":
        return "/school-logos/sacramentostate.png";
      case "ohio":
        return ohioLogo;
      case "toledo":
        return toledoLogo;
      case "westernmichigan":
        return wmuLogo;
      default:
        return undefined;
    }
  };
  
  if (isSchoolLoading) {
    return (
      <div className="pb-6 page-enter">
        <div className="p-4">
          <div className="gd-plain-card gd-padded">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </div>
    );
  }
  
  if (!school) {
    return (
      <div className="pb-6 page-enter">
        <PageHero
          kicker="MAC Schools"
          title={isSchoolError ? "School Unavailable" : "School Not Found"}
          watermark="MACS"
        />
        <div className="p-4">
          <div className="gd-plain-card gd-empty" role={isSchoolError ? "alert" : undefined}>
            {isSchoolError ? (
              <>
                <strong>We couldn't load this school profile right now</strong>
                <p>Try again in a moment.</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => refetchSchool()}
                    className="gd-btn gd-btn--primary"
                  >
                    Try again
                  </button>
                  <Link href="/schools" className="gd-btn">
                    Back to Schools
                  </Link>
                </div>
              </>
            ) : (
              <>
                <strong>School not found</strong>
                <p>This school is not in the MAC list.</p>
                <Link href="/schools" className="gd-btn gd-btn--primary">
                  Back to Schools
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Sport choices: an affiliate member only sees its active conference sports;
  // a full member sees every conference sport plus any sport found in feeds.
  // This list stays complete even when one schedule source is unavailable.
  const schoolRecord = macSchools.find((item) => item.id === schoolId);
  const sponsoredSportIds = schoolRecord?.affiliate
    ? MAC_AFFILIATE_MEMBERSHIPS.filter(
        (membership) =>
          membership.schoolId === schoolId && isAffiliateMembershipActive(membership),
      ).map((membership) => membership.sportId)
    : macSports.map((sport) => sport.id);
  const scheduleSportIds = Array.from(
    new Set([
      ...sponsoredSportIds,
      ...(allGames || []).map((game) => game.sportId).filter(Boolean),
      ...(siteSchedule || []).map((game) => game.sportId).filter(Boolean),
      ...(sportParam !== "all" ? [sportParam] : []),
    ]),
  ).sort((a, b) => sportLabel(a).localeCompare(sportLabel(b)));

  const ticketUrl = getTicketUrl(school.id);
  const athleticsUrl = school.sidearmUrl;

  const scheduleGames = (allGames || []).filter((game) =>
    selectedSportForSchedule === "all" ? true : matchesSport(game, selectedSportForSchedule),
  );

  // Merge verified school-site schedules into the conference calendar for the
  // selected sport. Unmatched site rows keep older results accessible.
  const mergedSchedule = selectedSportForSchedule === "all"
    ? mergeSchoolSchedule(scheduleGames, [], schoolId, "all")
    : mergeSchoolSchedule(
        scheduleGames,
        siteSchedule.filter((game) => matchesSport({ sportId: game.sportId } as Game, selectedSportForSchedule)),
        schoolId,
        selectedSportForSchedule,
      );

  const scheduleGroups: { key: string; label: string; entries: typeof mergedSchedule }[] = [];
  mergedSchedule.forEach((entry) => {
    const rawDate = entry.kind === "calendar" && entry.game
      ? entry.game.scheduledTime || entry.game.startTime || ""
      : entry.site?.date || "";
    const start = new Date(rawDate);
    const valid = Number.isFinite(start.getTime());
    const key = valid ? `${start.getFullYear()}-${start.getMonth()}` : "unknown";
    const existing = scheduleGroups.find((group) => group.key === key);
    if (existing) {
      existing.entries.push(entry);
    } else {
      scheduleGroups.push({
        key,
        label: valid ? format(start, "MMMM yyyy") : "Date to be announced",
        entries: [entry],
      });
    }
  });
  const siteScheduleUnavailable =
    selectedSportForSchedule !== "all" &&
    (isSiteScheduleError || Boolean(siteSeason?.unavailable));
  
  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker={school.shortName ? `${school.shortName} · ${school.mascot ?? "MAC"}` : school.mascot ?? "MAC"}
        title={school.name}
        subtitle={[school.city, school.state].filter(Boolean).join(", ") || school.mascot}
        watermark={school.mascot || school.shortName || "MACTION"}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <LogoPlate
            src={getSchoolLogo(school.id)}
            teamName={school.name}
            alt={`${school.name} logo`}
            size="lg"
            loading="eager"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={toggleFavorite} className="gd-btn">
              <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
              {isFavorite ? "Favorite" : "Add to Favorites"}
            </button>
            {ticketUrl && (
              <a href={ticketUrl} target="_blank" rel="noopener noreferrer" className="gd-btn">
                <Ticket className="h-4 w-4" aria-hidden="true" />
                Tickets
              </a>
            )}
            {athleticsUrl && (
              <a href={athleticsUrl} target="_blank" rel="noopener noreferrer" className="gd-btn">
                Athletics website
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </PageHero>

      <div className="px-4 pt-4">
      
            
      {sportParam !== "all" && (
        <div className="gd-plain-card mb-3 flex items-center justify-between gap-3 px-3 py-2">
          <span className="text-xs font-semibold text-gray-600">
            Viewing <span className="font-extrabold" style={{ color: "var(--ink)" }}>{sportLabel(sportParam)}</span>
          </span>
          <Link
            href={`/schools/${schoolId}`}
            className="gd-card-footlink mt-0 inline-flex min-h-[44px] items-center px-1"
          >
            Show all sports
          </Link>
        </div>
      )}
      
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Every section below had a TabsContent but no visible trigger, so the
            Schedule, Standings, News, Rivalries, Sounds and Eats tabs
            could never be opened from the UI. Scrollable bar instead. */}
        <TabsList className="no-scrollbar gd-tabs-scroll">
          <TabsTrigger value="schedule" className="gd-tab shrink-0">Schedule</TabsTrigger>
          <TabsTrigger value="stats" className="gd-tab shrink-0">Team Stats</TabsTrigger>
          <TabsTrigger value="standings" className="gd-tab shrink-0">Standings</TabsTrigger>
          <TabsTrigger value="players" className="gd-tab shrink-0">Players</TabsTrigger>
          <TabsTrigger value="news" className="gd-tab shrink-0">News</TabsTrigger>
          <TabsTrigger value="rivalries" className="gd-tab shrink-0">Rivalries</TabsTrigger>
          <TabsTrigger value="sounds" className="gd-tab shrink-0">Songs</TabsTrigger>
          <TabsTrigger value="eats" className="gd-tab shrink-0">Eats</TabsTrigger>
        </TabsList>
        
        <TabsContent value="schedule">
          {isGamesLoading && scheduleGroups.length === 0 && !siteScheduleUnavailable ? (
            <>
              <Skeleton className="h-32 w-full mb-3" />
              <Skeleton className="h-32 w-full mb-3" />
              <Skeleton className="h-32 w-full" />
            </>
          ) : (
            <>
              {liveGames.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center mb-3">
                    <div className="w-2 h-2 rounded-full mr-2 animate-pulse" style={{ backgroundColor: "var(--team-primary)" }}></div>
                    <h2 className="font-bold text-lg">Live Games</h2>
                  </div>

                  {liveGames.map(game => (
                    <GameScoreCard key={game.id} game={game} />
                  ))}
                </div>
              )}

              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-bold text-lg">
                  {selectedSportForSchedule === "all"
                    ? "Season Schedule"
                    : `${sportLabel(selectedSportForSchedule)} Schedule`}
                </h2>
                <Select value={selectedSportForSchedule} onValueChange={setSelectedSportForSchedule}>
                  <SelectTrigger className="gd-filter w-[170px]" aria-label="Choose a sport for the schedule">
                    <SelectValue placeholder="All sports" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All sports</SelectItem>
                    {scheduleSportIds.map(sportId => (
                      <SelectItem key={sportId} value={sportId}>
                        {sportLabel(sportId)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedSportForSchedule !== "all" && scheduleGroups.length > 0 && (
                <p className="gd-article-meta mb-2">
                  {siteSeasonLabel ? `${siteSeasonLabel} season` : "Season"} schedule combining the MAC calendar
                  {siteSchedule.length > 0 ? ` and the ${school.name} athletics site` : ""}.
                </p>
              )}

              {scheduleGroups.length > 0 ? (
                scheduleGroups.map(group => (
                  <div key={group.key} className="mb-5">
                    <h3 className="gd-kicker-text mb-2" style={{ fontSize: 10 }}>{group.label}</h3>
                    {group.entries.map(entry => (
                      entry.kind === "calendar" && entry.game ? (
                        <Fragment key={entry.key}>
                          <ScoreListRow game={entry.game} favoriteSchoolId={schoolId} />
                          {entry.conflict && (
                            <p
                              role="status"
                              className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
                            >
                              The school athletics site lists {entry.conflict.site.result}, which
                              differs from the conference final. Showing the conference result.
                            </p>
                          )}
                        </Fragment>
                      ) : entry.site ? (
                        <div key={entry.key} className="gd-plain-card mb-2">
                          <SiteScheduleRow game={entry.site} />
                        </div>
                      ) : null
                    ))}
                  </div>
                ))
              ) : selectedSportForSchedule !== "all" && isSiteScheduleLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : selectedSportForSchedule !== "all" && siteScheduleUnavailable ? (
                <div className="gd-plain-card gd-empty" role="alert">
                  <strong>We couldn't load the school schedule right now.</strong>
                  <p>Try again in a moment.</p>
                  <button
                    type="button"
                    onClick={() => refetchSiteSchedule()}
                    disabled={isSiteScheduleFetching}
                    className="gd-btn gd-btn--primary disabled:opacity-60"
                  >
                    {isSiteScheduleFetching ? "Trying again…" : "Try again"}
                  </button>
                </div>
              ) : (
                <div className="gd-plain-card gd-empty">
                  <strong>No games listed</strong>
                  <p>
                    {selectedSportForSchedule === "all"
                      ? `No games are listed for ${school.name} in the MAC calendar right now. Choose a sport to load the full season from the school athletics site.`
                      : `No ${sportLabel(selectedSportForSchedule)} games are listed for ${school.name} in the MAC calendar or the school athletics site.`}
                  </p>
                </div>
              )}
            </>
          )}
        </TabsContent>
        
        <TabsContent value="news">
          {isNewsLoading && news.length === 0 ? (
            <>
              <Skeleton className="h-28 w-full mb-3" />
              <Skeleton className="h-28 w-full mb-3" />
              <Skeleton className="h-28 w-full" />
            </>
          ) : newsError && news.length === 0 ? (
            <div className="gd-plain-card gd-empty" role="alert">
              <strong>News unavailable</strong>
              <p>We couldn't load news right now.</p>
              <button
                type="button"
                onClick={() => refetchNews()}
                disabled={isNewsFetching}
                className="gd-btn mt-3 disabled:opacity-60"
              >
                {isNewsFetching ? "Trying again…" : "Try again"}
              </button>
            </div>
          ) : news && news.length > 0 ? (
            <>
              {news.map((item: NewsItemType) => (
                <NewsItem key={item.id} news={item} onClick={handleNewsClick} />
              ))}
            </>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No news available for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="standings">
          {isStandingsLoading && standings.length === 0 ? (
            <Skeleton className="h-72 w-full" />
          ) : isStandingsError && standings.length === 0 ? (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">
                We couldn't load standings right now. Try again.
              </p>
              <button
                type="button"
                onClick={() => {
                  void refetchStandings();
                }}
                className="gd-btn mt-3"
              >
                Try again
              </button>
            </div>
          ) : standings && standings.length > 0 ? (
            <>
              {standings.map((standingGroup) => {
                const sport = macSports.find((item) => item.id === standingGroup.sportId);
                const label =
                  sport?.displayName ||
                  sport?.name ||
                  standingGroup.sportId.charAt(0).toUpperCase() +
                    standingGroup.sportId.slice(1);
                return (
                  <div key={standingGroup.sportId} className="mb-4">
                    <h3 className="mb-2 flex items-center gap-2 font-semibold">
                      {label}
                    </h3>
                    <StandingsTable
                      sport={standingGroup.sportId}
                      entries={standingGroup.entries}
                      favoriteSchoolId={favoriteSchoolId}
                    />
                  </div>
                );
              })}
            </>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No standings available for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="stats">
          {isTeamStatsLoading ? (
            <>
              <Skeleton className="h-48 w-full mb-3" />
              <Skeleton className="h-48 w-full mb-3" />
            </>
          ) : teamStats && teamStats.length > 0 ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-lg flex items-center">
                  <BarChart className="h-5 w-5 mr-2 text-blue-500" />
                  Team Statistics
                </h3>
                
                {teamStats.length > 1 && (
                  <Select
                    value={statsSportId ?? teamStats[0].sportId}
                    onValueChange={setSelectedSportForStats}
                  >
                    <SelectTrigger className="gd-filter w-[180px]" aria-label="Choose a sport for team stats">
                      <SelectValue placeholder="Select sport" />
                    </SelectTrigger>
                    <SelectContent>
                      {teamStats.map(stat => (
                        <SelectItem key={stat.id} value={stat.sportId}>
                          {sportLabel(stat.sportId)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              
              {teamStats
                .filter((stat) => stat.sportId === statsSportId)
                .map(stat => (
                  <TeamStatsCard key={stat.id} stats={stat} />
                ))}
            </div>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">Statistics not yet available.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="players">
          {isPlayersLoading && !players?.length ? (
            <>
              <Skeleton className="h-48 w-full mb-3" />
              <Skeleton className="h-48 w-full mb-3" />
            </>
          ) : isPlayersError && !players?.length ? (
            <div className="gd-plain-card gd-empty" role="alert">
              <strong>Players aren't available right now</strong>
              <p>Try again in a moment.</p>
              <button
                type="button"
                onClick={() => void refetchPlayers()}
                disabled={isPlayersFetching}
                className="gd-btn mt-3 disabled:opacity-60"
              >
                {isPlayersFetching ? "Trying again…" : "Try again"}
              </button>
            </div>
          ) : players && players.length > 0 ? (
            <>
              {/* Sport filter for players */}
              {players.filter(player => player.sportId).length > 1 && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center text-lg font-semibold">
                    <Users className="mr-2 h-5 w-5 text-indigo-500" aria-hidden="true" />
                    {school.name} Players
                  </h3>
                  
                  <Select 
                    defaultValue="all" 
                    value={selectedSportForPlayers || "all"}
                    onValueChange={setSelectedSportForPlayers}
                  >
                    <SelectTrigger className="gd-filter w-[180px]" aria-label="Choose a sport for players">
                      <SelectValue placeholder="All Sports" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sports</SelectItem>
                      {Array.from(new Set(players.map(player => player.sportId))).map(sportId => (
                        <SelectItem key={sportId} value={sportId}>
                          {sportLabel(sportId)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              
              <PlayerRoster 
                players={
                  selectedSportForPlayers && selectedSportForPlayers !== "all" 
                    ? players.filter(player => player.sportId === selectedSportForPlayers)
                    : players
                } 
                title={`${school.name} ${selectedSportForPlayers && selectedSportForPlayers !== "all" ? sportLabel(selectedSportForPlayers) : ""} Players`}
              />
            </>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No player information available for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="rivalries">
          {isRivalriesLoading ? (
            <>
              <Skeleton className="h-64 w-full mb-3" />
              <Skeleton className="h-64 w-full mb-3" />
            </>
          ) : rivalries && rivalries.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rivalries.map(rivalry => (
                <RivalryCard key={rivalry.id} rivalry={rivalry} />
              ))}
            </div>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No rivalries found for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="sounds">
          {isSchoolSoundsLoading ? (
            <>
              <Skeleton className="h-40 w-full mb-3" />
              <Skeleton className="h-40 w-full mb-3" />
            </>
          ) : schoolSounds && schoolSounds.length > 0 ? (
            <div className="space-y-4">
              {schoolSounds.filter(sound => sound.type === "fight_song").length > 0 && (
                <div>
                  <h3 className="font-semibold mb-2 text-lg flex items-center">
                    <Music className="h-4 w-4 mr-2 text-amber-500" />
                    Fight Songs
                  </h3>
                  <div className="space-y-3">
                    {schoolSounds
                      .filter(sound => sound.type === "fight_song")
                      .map(sound => (
                        <SchoolSoundCard key={sound.id} sound={sound} />
                      ))}
                  </div>
                </div>
              )}
              
              {schoolSounds.filter(sound => sound.type === "alma_mater").length > 0 && (
                <div>
                  <h3 className="font-semibold mb-2 text-lg flex items-center">
                    <Music className="h-4 w-4 mr-2 text-blue-500" />
                    Alma Maters
                  </h3>
                  <div className="space-y-3">
                    {schoolSounds
                      .filter(sound => sound.type === "alma_mater")
                      .map(sound => (
                        <SchoolSoundCard key={sound.id} sound={sound} />
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No school songs available for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="eats">
          {isLocalEatsLoading ? (
            <>
              <Skeleton className="h-48 w-full mb-3" />
              <Skeleton className="h-48 w-full mb-3" />
              <Skeleton className="h-48 w-full mb-3" />
            </>
          ) : localEats && localEats.length > 0 ? (
            <div>
              <h3 className="font-semibold mb-4 text-lg flex items-center">
                <Utensils className="h-4 w-4 mr-2 text-teal-500" />
                Local Restaurants in {school.city}, {school.state}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {localEats.map(restaurant => (
                  <LocalEatCard key={restaurant.id} restaurant={restaurant} />
                ))}
              </div>
            </div>
          ) : (
            <div className="gd-plain-card gd-empty">
              <p className="text-muted-foreground">No local restaurant recommendations found for {school.name}.</p>
            </div>
          )}
        </TabsContent>
        
      </Tabs>
      
      {/* News dialog */}
      <Dialog open={showNewsDialog} onOpenChange={handleCloseNewsDialog}>
        <DialogContent className="max-w-md" aria-describedby="news-dialog-description">
          <DialogHeader>
            <DialogTitle>{selectedNews?.title || "News"}</DialogTitle>
            <DialogDescription id="news-dialog-description" className="sr-only">
              News article details from {school?.name}
            </DialogDescription>
          </DialogHeader>
          
          {selectedNews && (
            <div>
              {selectedNews.imageUrl && (
                <SafeImage
                  src={selectedNews.imageUrl}
                  alt={selectedNews.title}
                  fallbackKind="brand"
                  className="w-full h-48 object-cover rounded-md mb-4"
                  loading="lazy"
                />
              )}
              
              <div className="flex items-center mb-3">
                <LogoPlate
                  size="xs"
                  src={getSchoolLogo(school.id)}
                  teamName={school.name}
                  alt={`${school.name} logo`}
                  className="mr-2"
                />
                <span className="text-xs text-muted-foreground">
                  <span className="italic">{school.name}</span>
                  {formatDate(selectedNews.publishedAt)
                    ? `${META_SEPARATOR}${formatDate(selectedNews.publishedAt)}`
                    : ""}
                </span>
              </div>
              
              <p className="text-sm text-gray-700 mb-4">{selectedNews.content || selectedNews.summary}</p>
              
              {selectedNews.url &&
                (hasNativeArticleReader(selectedNews.url, selectedNews.external) ? (
                  <Link
                    href={`/news/article?url=${encodeURIComponent(selectedNews.url)}`}
                    className="gd-btn gd-btn--primary w-full"
                  >
                    Read Full Article
                  </Link>
                ) : (
                  <PublisherBrowserActions
                    url={selectedNews.url}
                    label={selectedNews.source ?? school?.shortName ?? "the publisher"}
                    onOpenInApp={() => setShowNewsDialog(false)}
                  />
                ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
};

export default SchoolProfile;
