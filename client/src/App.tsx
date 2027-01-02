import { Switch, Route, Redirect, useLocation, useSearch } from "wouter";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { useDevicePlatform } from "./hooks/useDevicePlatform";
import { useTeamTheme } from "./hooks/useTeamTheme";

import Header from "./components/Header";
import BottomNav from "./components/BottomNav";
import AudioPlayerBar from "./components/AudioPlayerBar";
import UpdateDialog from "./components/UpdateDialog";
import PublisherBrowserFailureDialog from "./components/PublisherBrowserFailureDialog";
import { AudioPlayerProvider } from "./context/AudioPlayerContext";
import ErrorBoundary from "./components/ErrorBoundary";
import { lazyLoad } from "./utils/lazyLoad";
import { listenForAppLinks } from "./lib/appDeepLink";
import { openArticleFromAppPath } from "./lib/articleLauncher";
import { preloadNewsReaderMode } from "./lib/newsReaderMode";
import { syncAppHistoryDepth } from "./hooks/useGoBack";
import { initGameAlertsOnLaunch } from "./lib/pushAlerts";
import { initLiveActivitiesOnLaunch } from "./lib/liveActivities";
import { runSecurityChecksOnLaunch } from "./lib/securityChecks";
import {
  installBetaErrorReporting,
  installBetaSessionTracking,
  trackAppOpen,
  trackFeature,
} from "./lib/betaMonitoring";

// Every page loads on demand, so the first screen ships less code.
const TodayPage = lazyLoad(() => import("./pages/TodayPage"), 'page');
const ScenariosPage = lazyLoad(() => import("./pages/ScenariosPage"), 'page');
const ScoresPage = lazyLoad(() => import("./pages/ScoresPage"), 'page');
const StandingsPage = lazyLoad(() => import("./pages/StandingsPage"), 'page');
const NewsPage = lazyLoad(() => import("./pages/NewsPage"), 'page');
const SchoolsPage = lazyLoad(() => import("./pages/SchoolsPage"), 'page');
const SchoolProfile = lazyLoad(() => import("./pages/SchoolProfile"), 'page');
const RivalriesPage = lazyLoad(() => import("./pages/RivalriesPage"), 'page');
const SoundsPage = lazyLoad(() => import("./pages/SoundsPage"), 'page');
const LocalEatsPage = lazyLoad(() => import("./pages/LocalEatsPage"), 'page');
const ConferenceHistoryPage = lazyLoad(() => import("./pages/ConferenceHistoryPage"), 'page');
const ChampionshipHistoryPage = lazyLoad(() => import("./pages/ChampionshipHistoryPage"), 'page');
const BeyondMacPage = lazyLoad(() => import("./pages/BeyondMacPage"), 'page');
const HallOfFamePage = lazyLoad(() => import("./pages/HallOfFamePage"), 'page');
const ChampionshipTrackerPage = lazyLoad(() => import("./pages/ChampionshipTrackerPage"), 'page');
const HighlightsPage = lazyLoad(() => import("./pages/HighlightsPage"), 'page');
const HighlightPlayerPage = lazyLoad(() => import("./pages/HighlightPlayerPage"), 'page');
const PodcastPage = lazyLoad(() => import("./pages/PodcastPage"), 'page');
const LegacyPage = lazyLoad(() => import("./pages/LegacyPage"), 'page');
const GameDayPage = lazyLoad(() => import("./pages/GameDayPage"), 'page');
const MediaPage = lazyLoad(() => import("./pages/MediaPage"), 'page');
const FanBlogsPage = lazyLoad(() => import("./pages/FanBlogsPage"), 'page');
const ExternalFanBlogPostPage = lazyLoad(() => import("./pages/ExternalFanBlogPostPage"), 'page');
const PodcastsPage = lazyLoad(() => import("./pages/PodcastsPage"), 'page');
const NewsArticlePage = lazyLoad(() => import("./pages/NewsArticlePage"), 'page');
const SettingsPage = lazyLoad(() => import("./pages/SettingsPage"), 'page');
const LegalPage = lazyLoad(() => import("./pages/LegalPage"), 'page');
const GameDetails = lazyLoad(() => import("./pages/GameDetails"), 'page');
const NotFound = lazyLoad(() => import("@/pages/not-found"), 'page');

// Old Schedule bookmarks and home-screen shortcuts now open Scores.
const LegacyScheduleRedirect = () => <Redirect to="/scores" replace />;
// MACtion Live was removed because Scores and Today cover the same games.
const LegacyLiveRedirect = () => <Redirect to="/scores" replace />;

// Links that a reader may share. A cold phone launch on one of these keeps the
// link instead of jumping to the home screen.
const SHARED_ROUTE_PREFIXES = ["/games/", "/schools/", "/news/article", "/highlights/", "/blogs/", "/podcasts/", "/podcast", "/scenarios"];

function App() {
  // Reads iPhone, iPad, Android or web, and sets data-platform on <html>.
  useDevicePlatform();
  // Favorite-school color takeover: writes the team palette to <html>.
  useTeamTheme();

  const [location, setLocation] = useLocation();
  const search = useSearch();
  const wantsListen = new URLSearchParams(search).get("listen") === "1";
  const started = useRef(false);
  const openedFromAlert = useRef(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const scrollPositions = useRef<Record<string, number>>({});

  // A game-start alert opens /games/:id?listen=1. The phone app sends that
  // path here; a browser tab opened by the service worker already has it in
  // the address. This effect runs before the launch redirect below.
  useEffect(() => {
    return listenForAppLinks((path) => {
      openedFromAlert.current = true;
      // Article alerts open the native reader or overlay the in-app browser
      // on the current screen, so closing the story returns to the feed.
      if (openArticleFromAppPath(path, setLocation)) return;
      setLocation(path);
    });
  }, [setLocation]);

  // Read the reader mode before the first article tap, so a tap opens the
  // themed reader or in-app browser immediately with no confirmation step.
  useEffect(() => {
    preloadNewsReaderMode();
  }, []);

  // Track in-app history depth so a header back arrow never exits the app on
  // a direct or shared-link launch.
  useEffect(() => {
    syncAppHistoryDepth();
  }, [location]);

  // After the connection returns, refresh visible data instead of leaving a
  // cached error on screen. Saved data stays visible while requests run.
  useEffect(() => {
    const onOnline = () => {
      void queryClient.invalidateQueries({
        refetchType: "active",
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" &&
            (key.startsWith("/api/") ||
              key.startsWith("espn-") ||
              key === "news" ||
              key === "news-article")
          );
        },
      });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Watch for alert taps in the phone app and keep its push token fresh.
  useEffect(() => {
    void initGameAlertsOnLaunch();
  }, []);

  // Restore any Live Activity that survived a restart, attach its push-token
  // listener and open a game when the reader taps the live notification. It
  // never starts a Live Activity without a tap on Follow Live.
  useEffect(() => {
    void initLiveActivitiesOnLaunch();
  }, []);

  // Check the phone for signs of a jailbreak, root or an attached debugger.
  useEffect(() => {
    void runSecurityChecksOnLaunch();
  }, []);

  // Beta diagnostics are opt-in (Settings). These calls do nothing until the
  // reader turns them on, and the error listeners never store a device ID.
  useEffect(() => {
    trackAppOpen();
    const stopErrors = installBetaErrorReporting();
    const stopSessionTracking = installBetaSessionTracking();
    return () => {
      stopErrors();
      stopSessionTracking();
    };
  }, []);

  useEffect(() => {
    trackFeature(location);
  }, [location]);

  // A cold start on a phone opens Today, unless an alert sends the reader to a
  // game (?listen=1) or a shared game, school, article or highlight link was
  // opened. A browser keeps its address, so shared links also survive there.
  // Moves inside the app still work normally.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!Capacitor.isNativePlatform()) return;
    if (wantsListen || openedFromAlert.current) return;
    if (location === "/" || location === "/today") return;
    if (SHARED_ROUTE_PREFIXES.some((prefix) => location.startsWith(prefix))) return;
    setLocation("/", { replace: true });
  }, [location, setLocation, wantsListen]);

  // The scroll container stays mounted between routes. Remember where each
  // page was, so a new page starts at the top and a return to an old page lands
  // where the reader left it.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const remember = () => {
      scrollPositions.current[location] = main.scrollTop;
    };
    main.addEventListener("scroll", remember, { passive: true });
    return () => main.removeEventListener("scroll", remember);
  }, [location]);

  useLayoutEffect(() => {
    mainRef.current?.scrollTo(0, scrollPositions.current[location] ?? 0);
  }, [location]);

  try {

    // The Today page is the home screen, so "/" highlights the Today tab.
    const currentRoute = location === "/" ? "/today" : location;
    
    return (
      <QueryClientProvider client={queryClient}>
        {/* Audio lives above the router so playback survives scrolling and page
            changes; the mini player sits just above the bottom navigation. */}
        <AudioPlayerProvider>
          {/* The shell turns the platform class on and fills the phone screen,
              inside the safe areas, so no page can run under the notch or the
              home bar. */}
          <div className="app-shell flex flex-col max-w-md mx-auto bg-background sm:border-x sm:border-gray-200 sm:shadow-sm overflow-hidden">
            <Header />

            <main ref={mainRef} className="app-main flex-1 overflow-y-auto overflow-x-hidden pb-6">
              {/* One failed screen keeps the header and bottom bar usable. A new
                  route clears the error, so a screen that failed offline loads
                  again after the connection returns. */}
              <ErrorBoundary key={location}>
                <Switch>
                  <Route path="/" component={TodayPage} />
                  <Route path="/today" component={TodayPage} />
                  <Route path="/live" component={LegacyLiveRedirect} />
                  <Route path="/scenarios" component={ScenariosPage} />
                  <Route path="/scores" component={ScoresPage} />
                  <Route path="/standings" component={StandingsPage} />
                  <Route path="/news" component={NewsPage} />
                  <Route path="/news/article" component={NewsArticlePage} />
                  <Route path="/schools" component={SchoolsPage} />
                  <Route path="/schools/:id" component={SchoolProfile} />
                  <Route path="/schedule" component={LegacyScheduleRedirect} />
                  <Route path="/rivalries" component={RivalriesPage} />
                  <Route path="/sounds" component={SoundsPage} />
                  <Route path="/eats" component={LocalEatsPage} />
                  <Route path="/history" component={ConferenceHistoryPage} />
                  <Route path="/championship-history" component={ChampionshipHistoryPage} />
                  <Route path="/beyond" component={BeyondMacPage} />
                  <Route path="/hall-of-fame" component={HallOfFamePage} />
                  <Route path="/championships" component={ChampionshipTrackerPage} />
                  <Route path="/legacy" component={LegacyPage} />
                  <Route path="/gameday" component={GameDayPage} />
                  <Route path="/media" component={MediaPage} />
                  <Route path="/blogs" component={FanBlogsPage} />
                  <Route path="/blogs/:source/:slug" component={ExternalFanBlogPostPage} />
                  <Route path="/podcasts" component={PodcastsPage} />
                  <Route path="/podcasts/:podcastId" component={PodcastPage} />
                  <Route path="/highlights" component={HighlightsPage} />
                  <Route path="/highlights/:videoId" component={HighlightPlayerPage} />
                  <Route path="/podcast" component={PodcastPage} />
                  <Route path="/settings" component={SettingsPage} />
                  <Route path="/legal" component={LegalPage} />
                  <Route path="/games/:gameId" component={GameDetails} />

                  <Route component={NotFound} />
                </Switch>
              </ErrorBoundary>
            </main>

            <AudioPlayerBar />
            <BottomNav activeTab={currentRoute.substring(1).split('/')[0]} />
          </div>
          <Toaster />
          <UpdateDialog />
          <PublisherBrowserFailureDialog />
        </AudioPlayerProvider>
      </QueryClientProvider>
    );
  } catch (error) {
    console.error("Error in App component:", error);
    return <div className="error-boundary p-4 text-red-500">An error occurred while rendering the app. Check console for details.</div>;
  }
}

export default App;
