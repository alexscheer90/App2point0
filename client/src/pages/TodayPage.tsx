import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { format as formatDf } from "date-fns";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  LayoutGrid,
  ListChecks,
  Newspaper,
  Pencil,
  PlayCircle,
  Radio,
  Star,
  Swords,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { Game, NewsItem } from "@shared/schema";
import macLogo from "@assets/IMG_0693.png";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import SafeImage from "@/components/SafeImage";
import LogoPlate from "@/components/LogoPlate";
import RivalryCard from "@/components/RivalryCard";
import LiveGameCard from "@/components/LiveGameCard";
import UpdatedAt from "@/components/UpdatedAt";
import { useMacCalendar } from "../hooks/useMacCalendar";
import { useEspnRecentScores } from "../hooks/useEspnDailyScores";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { useMacSchools } from "../hooks/useSchool";
import { useNews } from "../hooks/useNews";
import { useHighlights } from "../hooks/useHighlights";
import { useRivalries } from "../hooks/useRivalries";
import { useAllStandings } from "../hooks/useStandings";
import { useTeamTheme } from "../hooks/useTeamTheme";
import { getSportDisplayName, resolveGameTeam } from "../components/ScoreListRow";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { gameScores, todayFavoriteNews, todayFavoriteResult } from "../lib/todayFavorite";
import { isConferenceMatchup } from "../utils/macSchoolFilters";
import { macSchools } from "../data/macSchools";
import { macRivalries as staticRivalries } from "../data/macRivalries";
import { useCurrentChampions } from "../lib/liveContent";
import { CHAMPIONSHIP_HISTORY } from "../data/championshipHistory";
import { resolveEspnTeamLogo, resolveExactTeamLogo } from "../utils/teamLogo";
import { cn } from "@/lib/utils";

type SectionId = "live" | "rivalries" | "scenarios" | "champions" | "news" | "hubs";
type ScoreTab = "live" | "upcoming" | "results";

const gameStart = (game: Game) => new Date(game.scheduledTime || game.startTime || "").getTime();

const MENU_STEP = 52;

const MENU_SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: "live", label: "Live Now", icon: Radio },
  { id: "rivalries", label: "Rivalries", icon: Swords },
  { id: "scenarios", label: "#MSCnarios", icon: ListChecks },
  { id: "champions", label: "Championship History", icon: Trophy },
  { id: "news", label: "Latest News", icon: Newspaper },
  { id: "hubs", label: "Fan Central", icon: LayoutGrid },
];

const SCORE_TABS: { id: ScoreTab; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "results", label: "Results" },
];

const SCENARIO_SPORTS: { id: string; label: string }[] = [
  { id: "football", label: "Football" },
  { id: "mbball", label: "M. Basketball" },
  { id: "wbball", label: "W. Basketball" },
  { id: "wvball", label: "Volleyball" },
  { id: "softball", label: "Softball" },
  { id: "baseball", label: "Baseball" },
];

const FEATURED_CHAMPION_SPORTS: { id: string; label: string }[] = [
  { id: "football", label: "Football" },
  { id: "wvball", label: "Volleyball" },
  { id: "softball", label: "Softball" },
  { id: "baseball", label: "Baseball" },
];

const FEATURED_RIVALRY_IDS = ["battle-of-i75", "battle-of-the-bricks"];

const TITLE_LIST_COUNT = CHAMPIONSHIP_HISTORY.length;
const SEASON_COUNT = CHAMPIONSHIP_HISTORY.reduce((sum, list) => sum + list.entries.length, 0);
const SPORT_COUNT = new Set(CHAMPIONSHIP_HISTORY.map((list) => list.sportId)).size;

const staticSchoolIds = new Set(macSchools.map((school) => school.id));

function articleHref(item: NewsItem): string {
  return item.url ? `/news/article?url=${encodeURIComponent(item.url)}` : "/news";
}

function newsMeta(item: NewsItem): string {
  return [item.source, formatDate(item.publishedAt)].filter(Boolean).join(META_SEPARATOR);
}

/** Split a school name into two balanced hero lines when it has spaces. */
function splitHeroName(name: string): string[] {
  const clean = name.trim();
  if (clean.length <= 9 || !clean.includes(" ")) return [clean];
  const words = clean.split(/\s+/);
  let best: string[] = [clean];
  let bestScore = clean.length;
  for (let i = 1; i < words.length; i += 1) {
    const first = words.slice(0, i).join(" ");
    const second = words.slice(i).join(" ");
    const score = Math.max(first.length, second.length) + Math.abs(first.length - second.length) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = [first, second];
    }
  }
  return best;
}

function isFavoriteGame(game: Game, favoriteSchoolId: string | null): boolean {
  return Boolean(
    favoriteSchoolId && (game.homeTeamId === favoriteSchoolId || game.awayTeamId === favoriteSchoolId),
  );
}

function UpcomingRow({ game, favoriteSchoolId }: { game: Game; favoriteSchoolId: string | null }) {
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const start = new Date(game.scheduledTime || game.startTime || "");
  const hasStart = Number.isFinite(start.getTime());
  const sportName = getSportDisplayName(game);
  const favorite = isFavoriteGame(game, favoriteSchoolId);
  const conference = isConferenceMatchup(game);

  return (
    <Link
      href={`/games/${game.id}`}
      aria-label={`${sportName}: ${away.name} at ${home.name}${hasStart ? `, ${formatDf(start, "EEE MMM d h:mm a")}` : ""}. Game details`}
      className={cn("gd-up-row", favorite && "is-favorite")}
    >
      <span className="gd-up-date" aria-hidden="true">
        <b>{hasStart ? formatDf(start, "MMM d") : "TBD"}</b>
        <i>{hasStart ? formatDf(start, "h:mm a") : "Time"}</i>
      </span>
      <span className="gd-up-teams">
        <span className="gd-up-team">
          <span className="gd-up-at" aria-hidden="true">vs</span>
          <LogoPlate size="xs" src={away.logo} icon={away.icon} teamName={away.name} />
          <span>{away.name}</span>
        </span>
        <span className="gd-up-team">
          <span className="gd-up-at" aria-hidden="true">at</span>
          <LogoPlate size="xs" src={home.logo} icon={home.icon} teamName={home.name} />
          <span>{home.name}</span>
        </span>
      </span>
      <span className="gd-up-meta">
        {sportName}
        {conference ? " · MAC" : ""}
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </Link>
  );
}

function ResultRow({ game, favoriteSchoolId }: { game: Game; favoriteSchoolId: string | null }) {
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const scores = gameScores(game);
  const awayScore = typeof scores?.away === "number" ? scores.away : undefined;
  const homeScore = typeof scores?.home === "number" ? scores.home : undefined;
  const isLive = game.status === "live";
  const isFinal = game.status === "final";
  const hasBoth = awayScore !== undefined && homeScore !== undefined;
  const awayWon = isFinal && hasBoth && awayScore > homeScore;
  const homeWon = isFinal && hasBoth && homeScore > awayScore;
  const sportName = getSportDisplayName(game);
  const start = new Date(game.scheduledTime || game.startTime || "");
  const dateLabel = Number.isFinite(start.getTime()) ? formatDf(start, "MMM d") : "";
  const statusText = isLive ? "Live" : isFinal ? "Final" : game.status || "Game";
  const favorite = isFavoriteGame(game, favoriteSchoolId);

  return (
    <Link
      href={`/games/${game.id}`}
      aria-label={`${sportName}: ${away.name} ${awayScore ?? "score unavailable"}, ${home.name} ${homeScore ?? "score unavailable"}. ${statusText}. Game details`}
      className={cn("gd-res-row", favorite && "is-favorite")}
    >
      <span className="gd-res-main">
        <span className="gd-res-top">
          <span className={isLive ? "is-live" : undefined}>{statusText}</span>
          <span aria-hidden="true">·</span>
          <span>{sportName}</span>
          {dateLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{dateLabel}</span>
            </>
          )}
        </span>
        <span className={cn("gd-res-team", homeWon && "is-loser")}>
          <LogoPlate size="xs" src={away.logo} icon={away.icon} teamName={away.name} />
          <span className="gd-res-name">{away.name}</span>
          <b>{awayScore ?? "–"}</b>
        </span>
        <span className={cn("gd-res-team", awayWon && "is-loser")}>
          <LogoPlate size="xs" src={home.logo} icon={home.icon} teamName={home.name} />
          <span className="gd-res-name">{home.name}</span>
          <b>{homeScore ?? "–"}</b>
        </span>
      </span>
      <ChevronRight className="gd-res-chevron h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

function NewsRow({ item, highlight = false }: { item: NewsItem; highlight?: boolean }) {
  return (
    <Link href={articleHref(item)} className="gd-news-row">
      {item.imageUrl ? (
        <SafeImage
          src={item.imageUrl}
          alt=""
          fallbackKind="brand"
          loading="lazy"
          className="gd-news-row-img"
        />
      ) : (
        <span className="gd-news-placeholder" aria-hidden="true">
          <CalendarDays className="h-5 w-5" />
        </span>
      )}
      <span className="gd-news-row-body">
        <span className="gd-news-row-title">{item.title}</span>
        <span className="gd-news-meta">
          {highlight && <span className="gd-news-fav">Your team · </span>}
          {newsMeta(item)}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
    </Link>
  );
}

const TodayPage = () => {
  useLiveBoardScores();
  const currentChampions = useCurrentChampions();
  const favoriteSchoolId = useFavoriteSchoolId();
  const { favoriteSchool, theme } = useTeamTheme();
  const { schools: followedSchools } = useFollowing();
  const [activeSection, setActiveSection] = useState<SectionId>("live");
  const [deferredReady, setDeferredReady] = useState(false);
  const { data: schools } = useMacSchools({ enabled: activeSection === "champions" });
  const {
    data: calendarGames = [],
    isLoading: calendarLoading,
    updatedAt: calendarUpdatedAt,
    stale: calendarStale,
    unavailable: calendarUnavailable,
    refreshing: calendarRefreshing,
    refreshCalendar,
  } = useMacCalendar();
  const {
    games: feedGames,
    isLoading: scoresLoading,
    updatedAt: scoresUpdatedAt,
    stale: scoresStale,
    unavailable: scoresUnavailable,
    refreshing: scoresRefreshing,
    refetch: refetchScores,
  } = useEspnRecentScores("all", 2);
  // Sections load only when the reader opens them (or when the hero needs
  // them), so the first screen is not delayed by secondary feeds.
  const {
    items: allFetchedNews,
    isLoading: newsLoading,
    error: newsError,
    refetch: refetchNews,
    isFetching: newsFetching,
  } = useNews("all", undefined, favoriteSchoolId, {
    enabled: activeSection === "news",
  });
  const { data: highlights } = useHighlights({
    enabled: activeSection === "news" || activeSection === "hubs",
  });
  const { data: apiRivalries } = useRivalries({ enabled: activeSection === "rivalries" });
  const { data: standingsBySport } = useAllStandings({
    enabled: activeSection === "live" && Boolean(favoriteSchoolId) && deferredReady,
  });

  // Record tables are secondary to the live board and calendar. Wait a short
  // moment after the shell paints before asking for them.
  useEffect(() => {
    const id = window.setTimeout(() => setDeferredReady(true), 500);
    return () => window.clearTimeout(id);
  }, []);

  const [chosenScoreTab, setChosenScoreTab] = useState<ScoreTab | null>(null);
  const [scenarioPick, setScenarioPick] = useState<string | null>(null);
  const menuPickedRef = useRef(false);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const heroTitleRef = useRef<HTMLHeadingElement>(null);

  const schoolIds = useMemo(
    () =>
      Array.from(
        new Set([favoriteSchoolId, ...followedSchools].filter((id): id is string => Boolean(id))),
      ),
    [favoriteSchoolId, followedSchools],
  );

  // The favorite school's next game comes first. If it has no game listed, the
  // next game for any followed school is shown. Only real calendar games count.
  const nextGame = useMemo(() => {
    if (schoolIds.length === 0) return null;
    const now = Date.now();
    const upcoming = calendarGames
      .filter((game) => game.status === "scheduled")
      .filter((game) => schoolIds.includes(game.homeTeamId) || schoolIds.includes(game.awayTeamId))
      .filter((game) => Number.isFinite(gameStart(game)) && gameStart(game) >= now)
      .sort((a, b) => {
        const aFavorite = isFavoriteGame(a, favoriteSchoolId);
        const bFavorite = isFavoriteGame(b, favoriteSchoolId);
        return Number(bFavorite) - Number(aFavorite) || gameStart(a) - gameStart(b);
      });
    return upcoming[0] ?? null;
  }, [calendarGames, favoriteSchoolId, schoolIds]);

  const favoriteNextGame = useMemo(() => {
    if (!favoriteSchoolId) return null;
    const now = Date.now();
    return (
      calendarGames
        .filter((game) => game.status === "scheduled")
        .filter((game) => game.homeTeamId === favoriteSchoolId || game.awayTeamId === favoriteSchoolId)
        .filter((game) => Number.isFinite(gameStart(game)) && gameStart(game) >= now)
        .sort((a, b) => gameStart(a) - gameStart(b))[0] ?? null
    );
  }, [calendarGames, favoriteSchoolId]);

  // Every live game, favorite first, then earliest start.
  const liveGames = useMemo(
    () =>
      feedGames
        .filter((game) => game.status === "live")
        .slice()
        .sort(
          (a, b) =>
            Number(isFavoriteGame(b, favoriteSchoolId)) - Number(isFavoriteGame(a, favoriteSchoolId)) ||
            gameStart(a) - gameStart(b),
        ),
    [feedGames, favoriteSchoolId],
  );

  // Upcoming games: favorite first, then the next real scheduled games.
  const upcomingGames = useMemo(() => {
    const now = Date.now();
    return calendarGames
      .filter((game) => game.status === "scheduled")
      .filter((game) => Number.isFinite(gameStart(game)) && gameStart(game) >= now)
      .slice()
      .sort(
        (a, b) =>
          Number(isFavoriteGame(b, favoriteSchoolId)) - Number(isFavoriteGame(a, favoriteSchoolId)) ||
          gameStart(a) - gameStart(b),
      );
  }, [calendarGames, favoriteSchoolId]);

  // Verified finals from the score feed only. Favorite games come first.
  const finalGames = useMemo(
    () =>
      feedGames
        .filter((game) => game.status === "final")
        .slice()
        .sort(
          (a, b) =>
            Number(isFavoriteGame(b, favoriteSchoolId)) - Number(isFavoriteGame(a, favoriteSchoolId)) ||
            gameStart(b) - gameStart(a),
        ),
    [feedGames, favoriteSchoolId],
  );

  const scoreTab: ScoreTab =
    chosenScoreTab ?? (liveGames.length > 0 ? "live" : upcomingGames.length > 0 ? "upcoming" : "results");
  const scoreTabIndex = Math.max(0, SCORE_TABS.findIndex((tab) => tab.id === scoreTab));

  const allNewsList = allFetchedNews;
  const favoriteNewsList = useMemo(
    () =>
      favoriteSchoolId
        ? allNewsList.filter((item) => item.schoolId === favoriteSchoolId)
        : [],
    [favoriteSchoolId, allNewsList],
  );
  const latestNews = useMemo(
    () => todayFavoriteNews(allNewsList, favoriteSchoolId, favoriteNewsList, 3),
    [allNewsList, favoriteSchoolId, favoriteNewsList],
  );
  const newsStillLoading = newsLoading;
  const leadNews = latestNews[0] ?? null;
  const latestVideo = highlights?.[0] ?? null;

  // Real MAC rivalries. The API list is used when present, with the bundled
  // list as a fallback, and only rivalries whose schools the app knows render.
  const usableRivalries = useMemo(() => {
    const list = apiRivalries && apiRivalries.length > 0 ? apiRivalries : staticRivalries;
    return list.filter(
      (rivalry) =>
        staticSchoolIds.has(rivalry.team1Id) &&
        staticSchoolIds.has(rivalry.team2Id) &&
        (!rivalry.team3Id || staticSchoolIds.has(rivalry.team3Id)),
    );
  }, [apiRivalries]);

  const favoriteRivalries = useMemo(
    () =>
      favoriteSchoolId
        ? usableRivalries.filter((rivalry) =>
            [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id].includes(favoriteSchoolId),
          )
        : [],
    [usableRivalries, favoriteSchoolId],
  );
  const featuredRivalries = useMemo(() => {
    const featured = FEATURED_RIVALRY_IDS.map((id) =>
      usableRivalries.find((rivalry) => rivalry.id === id),
    ).filter((rivalry): rivalry is NonNullable<typeof rivalry> => Boolean(rivalry));
    return featured.length > 0 ? featured : usableRivalries.slice(0, 2);
  }, [usableRivalries]);
  const todayRivalries = (favoriteSchoolId ? favoriteRivalries : featuredRivalries).slice(0, 2);

  const schoolLookup = useMemo(
    () => new Map([...macSchools, ...(schools ?? [])].map((school) => [school.id, school])),
    [schools],
  );
  const featuredChampions = useMemo(
    () =>
      FEATURED_CHAMPION_SPORTS.map(({ id, label }) => {
        const champion = currentChampions.find((item) => item.sportId === id);
        if (!champion) return null;
        const school = schoolLookup.get(champion.schoolId);
        const logo =
          school?.logoUrl ??
          resolveExactTeamLogo(champion.schoolName) ??
          resolveEspnTeamLogo(champion.schoolName) ??
          null;
        return { ...champion, label, logo };
      }).filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [schoolLookup, currentChampions],
  );

  // Hero copy and the current record for the sport of the favorite's next game.
  const heroLines = useMemo(
    () => (favoriteSchool ? splitHeroName(favoriteSchool.name) : ["YOUR MAC"]),
    [favoriteSchool],
  );
  const heroKey = favoriteSchool ? favoriteSchool.id : "mac";
  const heroBaseScale = favoriteSchool ? (heroLines.length > 1 ? 13.4 : 17) : 15.5;
  const heroSportGame = favoriteNextGame ?? nextGame;
  const heroSportLabel = heroSportGame ? getSportDisplayName(heroSportGame) : "All sports";

  const recordText = useMemo(() => {
    if (!favoriteSchoolId || !favoriteNextGame) return null;
    const sportId = (favoriteNextGame.sportId || favoriteNextGame.sport || "").toLowerCase();
    const rows = standingsBySport?.[sportId] ?? [];
    const row = rows.find((entry) => entry.schoolId === favoriteSchoolId);
    if (!row) return null;
    const fmt = (wins: number, losses: number, ties?: number | null) =>
      `${wins}–${losses}${ties ? `–${ties}` : ""}`;
    return `${fmt(row.overall.wins, row.overall.losses, row.overall.ties)} · ${fmt(
      row.conference.wins,
      row.conference.losses,
      row.conference.ties,
    )} MAC`;
  }, [favoriteSchoolId, favoriteNextGame, standingsBySport]);

  // Scale the hero title to fill the copy column without ever clipping a name.
  useLayoutEffect(() => {
    const title = heroTitleRef.current;
    if (!title) return;
    const hero = title.closest(".gd-hero") as HTMLElement | null;
    if (!hero) return;
    let lastWidth = 0;

    const fit = () => {
      const width = hero.clientWidth;
      if (!width || width === lastWidth) return;
      lastWidth = width;
      const unit = width / 100;
      let scale = heroBaseScale;
      const apply = () => {
        title.style.fontSize = `${Math.max(scale, 5) * unit}px`;
      };
      apply();
      for (let i = 0; i < 48; i += 1) {
        const lines = Array.from(title.querySelectorAll<HTMLElement>("[data-hero-line]"));
        const widest = lines.reduce((max, element) => Math.max(max, element.scrollWidth), 0);
        if (widest <= title.clientWidth + 0.5 || scale <= 5.2) break;
        scale *= 0.96;
        apply();
      }
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(hero);
    return () => observer.disconnect();
  }, [heroKey, heroBaseScale]);

  const scenarioDefault = useMemo(() => {
    const raw = (favoriteNextGame?.sportId || favoriteNextGame?.sport || "").toLowerCase();
    return SCENARIO_SPORTS.some((sport) => sport.id === raw) ? raw : "football";
  }, [favoriteNextGame]);
  const scenarioSport = scenarioPick ?? scenarioDefault;
  const scenarioLabel = SCENARIO_SPORTS.find((sport) => sport.id === scenarioSport)?.label ?? "Football";

  const selectSection = (id: SectionId) => {
    setActiveSection(id);
    if (!menuPickedRef.current) menuPickedRef.current = true;
    window.setTimeout(() => {
      spotlightRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  // Each section waits only for its own feed. Verified scores or calendar data
  // render at once even while the other source is still loading.
  const scoresInitialLoading = scoresLoading && feedGames.length === 0;
  const calendarInitialLoading = calendarLoading && calendarGames.length === 0;
  const livePanelLoading = scoresInitialLoading;
  const upcomingPanelLoading = calendarInitialLoading && upcomingGames.length === 0 && feedGames.length === 0;
  const resultsPanelLoading = scoresInitialLoading && finalGames.length === 0 && calendarInitialLoading;
  const scorePanelLoading =
    scoreTab === "live"
      ? livePanelLoading
      : scoreTab === "upcoming"
        ? upcomingPanelLoading
        : resultsPanelLoading;
  const dataNotice =
    !(scoresInitialLoading && calendarInitialLoading) &&
    (scoresStale || scoresUnavailable || calendarStale || calendarUnavailable)
      ? scoresUnavailable && calendarUnavailable
        ? "The score and schedule feeds are unavailable right now. Showing the last verified data, if one is saved."
        : "Some data feeds did not answer. Showing the last verified scores and schedule."
      : !(scoresInitialLoading && calendarInitialLoading) && (scoresRefreshing || calendarRefreshing)
        ? "Checking for updated scores and schedule…"
        : null;

  const menuMeta: Record<SectionId, string> = {
    live: liveGames.length > 0 ? `${liveGames.length} live` : "Scores",
    rivalries: favoriteSchoolId
      ? favoriteRivalries.length > 0
        ? `${favoriteRivalries.length} series`
        : "Trophy"
      : "Trophy",
    scenarios: "Build",
    champions: `${TITLE_LIST_COUNT} lists`,
    news: "Campus",
    hubs: "4 hubs",
  };

  const favoriteRivalryCount = favoriteRivalries.length;

  // Next-game strip in the hero. Real calendar data only.
  let nextStrip: ReactNode;
  if (favoriteSchool) {
    if (nextGame) {
      const isFavoriteGameNext = isFavoriteGame(nextGame, favoriteSchoolId);
      const primaryTeamId = isFavoriteGameNext
        ? favoriteSchoolId
        : schoolIds.find(
            (id) => id === nextGame.homeTeamId || id === nextGame.awayTeamId,
          ) ?? favoriteSchoolId;
      const primaryIsHome = nextGame.homeTeamId === primaryTeamId;
      const opponent = resolveGameTeam(nextGame, primaryIsHome ? "away" : "home");
      const start = new Date(nextGame.scheduledTime || nextGame.startTime || "");
      const hasStart = Number.isFinite(start.getTime());
      const site = nextGame.location || nextGame.venue || "";
      const sportLabel = getSportDisplayName(nextGame);
      const when = hasStart ? formatDf(start, "EEE · h:mm a").toUpperCase() : "TBA";
      nextStrip = (
        <Link
          href={`/games/${nextGame.id}`}
          className="gd-hero-next"
          aria-label={`Next up for ${favoriteSchool.name}: ${primaryIsHome ? "vs" : "at"} ${opponent.name}, ${sportLabel}. Game details`}
        >
          <LogoPlate size="sm" src={opponent.logo} icon={opponent.icon} teamName={opponent.name} />
          <span className="gd-next-copy">
            <span className="gd-next-kicker">
              Next up · {sportLabel}
              {isConferenceMatchup(nextGame) ? " · MAC" : ""}
            </span>
            <span className="gd-next-matchup">
              {primaryIsHome ? "vs" : "at"} {opponent.name}
            </span>
          </span>
          <span className="gd-next-right">
            <span className="gd-next-when">{when}</span>
            {site && <span className="gd-next-where">{site}</span>}
          </span>
          <ChevronRight className="gd-next-arrow h-4 w-4" aria-hidden="true" />
        </Link>
      );
    } else {
      nextStrip = (
        <Link
          href="/scores"
          className="gd-hero-next"
          aria-label={`${favoriteSchool.name} schedule and scores`}
        >
          <LogoPlate size="sm" src={favoriteSchool.logoUrl} teamName={favoriteSchool.name} />
          <span className="gd-next-copy">
            <span className="gd-next-kicker">Your team · Schedule</span>
            <span className="gd-next-matchup">
              {calendarLoading ? "Loading schedule…" : "No upcoming games listed"}
            </span>
          </span>
          <span className="gd-next-right">
            <span className="gd-next-when">Scores</span>
            <span className="gd-next-where">All games</span>
          </span>
          <ChevronRight className="gd-next-arrow h-4 w-4" aria-hidden="true" />
        </Link>
      );
    }
  } else {
    nextStrip = (
      <Link
        href="/settings"
        className="gd-hero-next"
        aria-label="Choose your favorite school in Settings"
      >
        <LogoPlate size="sm" src={macLogo} teamName="Mid-American Conference" />
        <span className="gd-next-copy">
          <span className="gd-next-kicker">Next up · Make it yours</span>
          <span className="gd-next-matchup">Pick your favorite school</span>
        </span>
        <span className="gd-next-right">
          <span className="gd-next-when">Choose</span>
          <span className="gd-next-where">No account</span>
        </span>
        <ChevronRight className="gd-next-arrow h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div className="gd-today pb-4">
      <div className="gd-today-top">
        <section className="gd-hero" aria-label="Your team">
          <span className="gd-hero-stripes" aria-hidden="true" />
          <span className="gd-hero-wordmark" aria-hidden="true">
            {theme.watermark}
          </span>

          <div className="gd-hero-top">
            <span className="gd-eyebrow">
              <Star className="h-3 w-3" fill="currentColor" aria-hidden="true" />
              <span>
                {favoriteSchool ? `Your team / ${heroSportLabel}` : "Welcome · Pick your team"}
              </span>
            </span>
            <span className="gd-hero-top-right">
              <span className="gd-record-chip">{favoriteSchool ? recordText ?? "MAC" : "No account"}</span>
              {favoriteSchool && (
                <Link href="/settings" className="gd-hero-edit" aria-label="Change favorite school">
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </span>
          </div>

          <div className="gd-hero-main">
            <div className="gd-hero-copy">
              <h1
                ref={heroTitleRef}
                className="gd-hero-title"
                style={{ fontSize: `${heroBaseScale}cqw` }}
                aria-label={favoriteSchool ? `${favoriteSchool.name} ${favoriteSchool.mascot}` : "Make Mobile MACtion yours"}
              >
                {heroLines.map((line, index) => (
                  <span key={`${line}-${index}`} className="gd-hero-name" data-hero-line>
                    {line}
                  </span>
                ))}
                {!favoriteSchool && <span className="gd-hero-tagline">Your way</span>}
              </h1>
              <p className="gd-hero-mascot">
                {favoriteSchool ? favoriteSchool.mascot : "Mobile MACtion"}
              </p>
            </div>
            <div className="gd-hero-plate-wrap">
              <LogoPlate
                src={favoriteSchool ? favoriteSchool.logoUrl : macLogo}
                teamName={favoriteSchool ? favoriteSchool.name : "Mid-American Conference"}
                alt={favoriteSchool ? `${favoriteSchool.name} logo` : "MAC logo"}
                loading="eager"
                className="gd-hero-plate"
              />
            </div>
          </div>

          {nextStrip}
        </section>

        {dataNotice && (
          <div
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2"
            role="status"
          >
            <p className="text-[11px] font-medium leading-4 text-amber-900">{dataNotice}</p>
            <button
              type="button"
              onClick={() => {
                void refreshCalendar();
                void refetchScores();
              }}
              className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              Try again
            </button>
          </div>
        )}

        {/* Game day menu deck */}
        <section className="gd-deck" aria-label="Game day menu">
          <div className="gd-deck-head">
            <span>Game Day Menu</span>
            <span>Tap to switch</span>
          </div>
          <div className="gd-menu" role="tablist" aria-label="Today sections" aria-orientation="vertical">
            <span
              className="gd-menu-highlight"
              style={{
                transform: `translateY(${MENU_SECTIONS.findIndex((section) => section.id === activeSection) * MENU_STEP}px)`,
              }}
              aria-hidden="true"
            />
            {MENU_SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  role="tab"
                  id={`gd-menu-${section.id}`}
                  aria-selected={active}
                  aria-controls="gd-spotlight-panel"
                  className={cn("gd-menu-item", active && "is-active")}
                  onClick={() => selectSection(section.id)}
                >
                  <span className="gd-menu-icon">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />
                  </span>
                  <span className="gd-menu-label">{section.label}</span>
                  <span className="gd-menu-meta">{menuMeta[section.id]}</span>
                  <ChevronRight className="gd-menu-arrow" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Spotlight */}
      <section
        className="gd-spotlight px-3 sm:px-4"
        id="gd-spotlight-panel"
        role="tabpanel"
        aria-labelledby={`gd-menu-${activeSection}`}
        ref={spotlightRef}
      >
        <span className="gd-spot-watermark" aria-hidden="true">
          {theme.watermark.split(" ")[0]}
        </span>

        {activeSection === "live" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">Scores &amp; schedule</span>
                <h2 className="gd-board-title">Live Now</h2>
              </div>
              <div className="gd-spot-head-right">
                {liveGames.length > 0 && (
                  <span className="gd-live-chip">
                    <span className="gd-live-dot" aria-hidden="true" />
                    {liveGames.length} live
                  </span>
                )}
                <Link href="/scores" className="gd-head-link">
                  All scores
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="gd-panel">
              <div className="gd-seg" role="tablist" aria-label="Scores and schedule">
                <span
                  className="gd-seg-highlight"
                  style={{ transform: `translateX(calc(${scoreTabIndex} * (100% + 4px)))` }}
                  aria-hidden="true"
                />
                {SCORE_TABS.map((tab) => {
                  const active = scoreTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={cn("gd-seg-btn", active && "is-active")}
                      onClick={() => setChosenScoreTab(tab.id)}
                    >
                      {tab.id === "live" && liveGames.length > 0 && (
                        <span className="gd-seg-dot" aria-hidden="true" />
                      )}
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {scorePanelLoading ? (
                <div className="gd-seg-panel">
                  <Skeleton className="h-24 w-full rounded-lg" />
                  <Skeleton className="h-16 w-full rounded-lg" />
                </div>
              ) : scoreTab === "live" ? (
                <div className="gd-seg-panel">
                  {scoresStale && (
                    <p className="gd-live-note" role="status">
                      The live score feed did not answer. Showing the last verified scores. These
                      games may not reflect the current score.
                    </p>
                  )}
                  {liveGames.length > 0 ? (
                    liveGames.map((game) => <LiveGameCard key={game.id} game={game} />)
                  ) : (
                    <div className="gd-empty">
                      <strong>
                        {scoresUnavailable ? "Live scores unavailable" : "No games are live right now"}
                      </strong>
                      {scoresUnavailable
                        ? "The score feed did not answer. This is not an empty schedule. "
                        : "Check Scores for today's schedule and recent results. "}
                      <Link href="/scores">Open Scores</Link>
                    </div>
                  )}
                </div>
              ) : scoreTab === "upcoming" ? (
                <>
                  <div className="gd-seg-panel">
                    {calendarStale && (
                      <p className="gd-live-note" role="status">
                        The schedule feed did not answer. Showing the last verified schedule.
                      </p>
                    )}
                    {upcomingGames.length > 0 ? (
                      upcomingGames
                        .slice(0, 6)
                        .map((game) => (
                          <UpcomingRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
                        ))
                    ) : (
                      <div className="gd-empty">
                        <strong>
                          {calendarUnavailable ? "Schedule unavailable" : "No upcoming games listed"}
                        </strong>
                        {calendarUnavailable
                          ? "The schedule feed did not answer. This is not an empty schedule. "
                          : "Check the full schedule in Scores. "}
                        <Link href="/scores">Open Scores</Link>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="gd-seg-panel">
                    {scoresStale && (
                      <p className="gd-live-note" role="status">
                        The score feed did not answer. Showing the last verified results.
                      </p>
                    )}
                    {finalGames.length > 0 ? (
                      finalGames
                        .slice(0, 6)
                        .map((game) => (
                          <ResultRow key={game.id} game={game} favoriteSchoolId={favoriteSchoolId} />
                        ))
                    ) : (
                      <div className="gd-empty">
                        <strong>
                          {scoresUnavailable ? "Scores unavailable" : "No recent finals listed"}
                        </strong>
                        {scoresUnavailable
                          ? "The score feed did not answer. This is not the same as having no games. "
                          : "Check the Upcoming tab for the next games. "}
                        <Link href="/scores">Open Scores</Link>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {(scoresUpdatedAt || calendarUpdatedAt) && (
              <div className="gd-updated-row">
                {scoresUpdatedAt && (
                  <UpdatedAt timestamp={scoresUpdatedAt} label="Scores updated" />
                )}
                {calendarUpdatedAt && (
                  <UpdatedAt timestamp={calendarUpdatedAt} label="Schedule updated" />
                )}
              </div>
            )}
          </>
        )}

        {activeSection === "rivalries" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">
                  {favoriteSchool ? "Your team's trophy games" : "Trophy games · Featured"}
                </span>
                <h2 className="gd-board-title">Rivalries</h2>
              </div>
              <Link href="/rivalries" className="gd-head-link">
                All rivalries
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-3 flex flex-col gap-3">
              {todayRivalries.length > 0 ? (
                todayRivalries.map((rivalry) => (
                  <RivalryCard
                    key={rivalry.id}
                    rivalry={rivalry}
                    favoriteSchoolId={favoriteSchoolId}
                  />
                ))
              ) : (
                <div className="gd-panel">
                  <div className="gd-empty">
                    <strong>No listed rivalry found</strong>
                    No MAC rivalry on record includes {favoriteSchool?.name ?? "your team"} yet.{" "}
                    <Link href="/rivalries">Open MAC Rivalries</Link>
                  </div>
                </div>
              )}
              {favoriteSchoolId && favoriteRivalryCount > 2 && (
                <Link href="/rivalries" className="gd-more-link">
                  All {favoriteRivalryCount} {favoriteSchool?.shortName ?? "team"} rivalries
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          </>
        )}

        {activeSection === "scenarios" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">Scenario builder</span>
                <h2 className="gd-board-title">#MSCnarios</h2>
              </div>
              <Link
                href={`/scenarios?sport=${encodeURIComponent(scenarioSport)}`}
                className="gd-head-link"
              >
                Open builder
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="gd-panel gd-scenario">
              <h3>Who wins the MAC?</h3>
              <p>
                Pick a sport, then choose every remaining conference game. #MSCnarios projects the
                order and the bracket from real MAC tiebreakers.
              </p>
              <div className="gd-chip-row" role="group" aria-label="Choose a sport">
                {SCENARIO_SPORTS.map((sport) => (
                  <button
                    key={sport.id}
                    type="button"
                    className={cn("gd-chip", scenarioSport === sport.id && "is-active")}
                    aria-pressed={scenarioSport === sport.id}
                    onClick={() => setScenarioPick(sport.id)}
                  >
                    {sport.label}
                  </button>
                ))}
              </div>
              <Link
                href={`/scenarios?sport=${encodeURIComponent(scenarioSport)}`}
                className="gd-pick-result"
              >
                <span>
                  <small>Your scenario · {scenarioLabel}</small>
                  <strong>Open #MSCnarios</strong>
                </span>
                <span className="gd-pick-arrow">
                  Build
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
              </Link>
            </div>
          </>
        )}

        {activeSection === "champions" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">Title town</span>
                <h2 className="gd-board-title">Championship History</h2>
              </div>
              <Link href="/championship-history" className="gd-head-link">
                Full history
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="gd-panel">
              <div className="gd-champ-top">
                <div className="min-w-0">
                  <div className="gd-champ-stat">
                    {TITLE_LIST_COUNT}
                    <small>all-time title lists</small>
                  </div>
                  <p className="gd-champ-meta">
                    Across {SEASON_COUNT.toLocaleString("en-US")} seasons in {SPORT_COUNT} sports.{" "}
                    {currentChampions.length} current champions on record.
                  </p>
                </div>
                <LogoPlate
                  src={macLogo}
                  teamName="Mid-American Conference"
                  alt="MAC logo"
                  className="gd-champ-logo"
                />
              </div>
              <div className="gd-champ-list">
                {featuredChampions.map((champion) => (
                  <Link
                    key={champion.sportId}
                    href="/championship-history"
                    className="gd-champ-row"
                  >
                    <span className="gd-champ-year">{champion.season}</span>
                    <span className="gd-champ-sport">{champion.label}</span>
                    <span className="gd-champ-team">
                      <LogoPlate
                        size="xs"
                        src={champion.logo}
                        teamName={champion.schoolName}
                      />
                      <b>{champion.schoolName}</b>
                    </span>
                  </Link>
                ))}
              </div>
              <div className="gd-champ-foot">
                <span>{currentChampions.length} current champions on record</span>
              </div>
            </div>
          </>
        )}

        {activeSection === "news" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">Campus coverage</span>
                <h2 className="gd-board-title">Latest News</h2>
              </div>
              <Link href="/news" className="gd-head-link">
                All news
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {newsStillLoading ? (
              <div className="gd-panel gd-padded">
                <Skeleton className="h-36 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ) : newsError && latestNews.length > 0 ? (
              <div className="gd-panel gd-padded">
                <p className="gd-live-note" role="status">
                  The news feed did not answer. Showing saved headlines.
                </p>
                {latestNews.map(({ item, isFavorite }) => (
                  <NewsRow key={item.id} item={item} highlight={isFavorite} />
                ))}
              </div>
            ) : newsError && latestNews.length === 0 ? (
              <div className="gd-panel" role="alert">
                <div className="gd-empty">
                  <strong>News could not be loaded right now</strong>
                  This is a feed problem, not an empty news list.
                  <div className="mt-2 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => refetchNews()}
                      disabled={newsFetching}
                    >
                      {newsFetching ? "Trying again…" : "Try again"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : latestNews.length > 0 ? (
              <div className="gd-panel">
                {leadNews && (
                  <Link href={articleHref(leadNews.item)} className="gd-news-lead">
                    {leadNews.item.imageUrl && (
                      <SafeImage
                        src={leadNews.item.imageUrl}
                        alt=""
                        fallbackKind="brand"
                        loading="lazy"
                        className="gd-news-lead-img"
                      />
                    )}
                    <span className="gd-news-lead-body">
                      {leadNews.isFavorite && <span className="gd-news-badge">Your team</span>}
                      <span className="gd-news-lead-title">{leadNews.item.title}</span>
                      <span className="gd-news-meta">{newsMeta(leadNews.item)}</span>
                    </span>
                  </Link>
                )}
                {latestNews.slice(1).map(({ item, isFavorite }) => (
                  <NewsRow key={item.id} item={item} highlight={isFavorite} />
                ))}
              </div>
            ) : (
              <div className="gd-panel">
                <div className="gd-empty">
                  <strong>No news stories right now</strong>
                  The feed is empty. <Link href="/news">Open the news feed</Link>
                </div>
              </div>
            )}
          </>
        )}

        {activeSection === "hubs" && (
          <>
            <div className="gd-spot-head">
              <div>
                <span className="gd-kicker-text">Around the conference</span>
                <h2 className="gd-board-title">Fan Central</h2>
              </div>
              <Link href="/gameday" className="gd-head-link">
                GameDay
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="gd-panel">
              <div className="gd-hub-grid">
                <Link href="/scenarios" className="gd-hub-card">
                  <span className="gd-hub-top">
                    <span className="gd-hub-icon">
                      <ListChecks className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="gd-hub-tag">Build</span>
                  </span>
                  <span className="gd-hub-copy">
                    <span className="gd-hub-title">#MSCnarios</span>
                    <span className="gd-hub-text">Pick winners. See the order shift.</span>
                  </span>
                </Link>

                <Link
                  href={latestVideo ? `/highlights/${latestVideo.videoId}` : "/highlights"}
                  className="gd-hub-card gd-hub-card--dark"
                >
                  {latestVideo?.thumbnailUrl && (
                    <SafeImage
                      src={latestVideo.thumbnailUrl}
                      alt=""
                      fallbackKind="brand"
                      loading="lazy"
                      className="gd-hub-thumb"
                    />
                  )}
                  <span className="gd-hub-shade" aria-hidden="true" />
                  <span className="gd-hub-top">
                    <span className="gd-hub-icon">
                      <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="gd-hub-tag">Watch</span>
                  </span>
                  <span className="gd-hub-copy">
                    <span className="gd-hub-title">Latest highlights</span>
                    <span className="gd-hub-text">
                      {latestVideo ? latestVideo.title : "MAC videos"}
                    </span>
                  </span>
                </Link>

                <Link href="/championships" className="gd-hub-card">
                  <span className="gd-hub-top">
                    <span className="gd-hub-icon">
                      <Trophy className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="gd-hub-tag">Track</span>
                  </span>
                  <span className="gd-hub-copy">
                    <span className="gd-hub-title">This Year's Champions</span>
                    <span className="gd-hub-text">Fall titles are set. Winter and spring to come.</span>
                  </span>
                </Link>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export default TodayPage;
