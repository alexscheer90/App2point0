import { Switch, Route, Redirect, useLocation, useSearch } from "wouter";
import { useEffect, useLayoutEffect, useRef } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { useDevicePlatform } from "./hooks/useDevicePlatform";

import Header from "./components/Header";
import BottomNav from "./components/BottomNav";
import AudioPlayerBar from "./components/AudioPlayerBar";
import { AudioPlayerProvider } from "./context/AudioPlayerContext";
import ErrorBoundary from "./components/ErrorBoundary";
import { lazyLoad } from "./utils/lazyLoad";
import { listenForAlertGameLinks } from "./lib/appDeepLink";
import { initGameAlertsOnLaunch } from "./lib/pushAlerts";

// Every page loads on demand, so the first screen ships less code.
const ScoresPage = lazyLoad(() => import("./pages/ScoresPage"), 'page');
const StandingsPage = lazyLoad(() => import("./pages/StandingsPage"), 'page');
const NewsPage = lazyLoad(() => import("./pages/NewsPage"), 'page');
const SchoolsPage = lazyLoad(() => import("./pages/SchoolsPage"), 'page');
const SchoolProfile = lazyLoad(() => import("./pages/SchoolProfile"), 'page');
const RivalriesPage = lazyLoad(() => import("./pages/RivalriesPage"), 'page');
const SoundsPage = lazyLoad(() => import("./pages/SoundsPage"), 'page');
const LocalEatsPage = lazyLoad(() => import("./pages/LocalEatsPage"), 'page');
const ConferenceHistoryPage = lazyLoad(() => import("./pages/ConferenceHistoryPage"), 'page');
const BeyondMacPage = lazyLoad(() => import("./pages/BeyondMacPage"), 'page');
const ChampionshipTrackerPage = lazyLoad(() => import("./pages/ChampionshipTrackerPage"), 'page');
const HighlightsPage = lazyLoad(() => import("./pages/HighlightsPage"), 'page');
const HighlightPlayerPage = lazyLoad(() => import("./pages/HighlightPlayerPage"), 'page');
const NewsArticlePage = lazyLoad(() => import("./pages/NewsArticlePage"), 'page');
const SettingsPage = lazyLoad(() => import("./pages/SettingsPage"), 'page');
const LegalPage = lazyLoad(() => import("./pages/LegalPage"), 'page');
const GameDetails = lazyLoad(() => import("./pages/GameDetails"), 'page');
const NotFound = lazyLoad(() => import("@/pages/not-found"), 'page');

// Old Schedule bookmarks and home-screen shortcuts now open Scores.
const LegacyScheduleRedirect = () => <Redirect to="/scores" replace />;

function App() {
  // Reads iPhone, iPad, Android or web, and sets data-platform on <html>.
  useDevicePlatform();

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
    return listenForAlertGameLinks((path) => {
      openedFromAlert.current = true;
      setLocation(path);
    });
  }, [setLocation]);

  // Watch for alert taps in the phone app and keep its push token fresh.
  useEffect(() => {
    void initGameAlertsOnLaunch();
  }, []);

  // A launch always opens the news feed, which is the leftmost tab, except when
  // an alert sends the reader straight to a game (?listen=1). On a phone the
  // app keeps its last address, so a cold start on Settings or Eats would
  // otherwise reopen that page. Moves inside the app still work normally.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (location !== "/" && location !== "/news" && !wantsListen && !openedFromAlert.current) {
      setLocation("/news", { replace: true });
    }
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

    // Extract the current tab from the location
    // The news feed is the home screen, so "/" highlights the News tab.
    const currentRoute = location === "/" ? "/news" : location;
    
    return (
      <QueryClientProvider client={queryClient}>
        {/* Audio lives above the router so playback survives scrolling and page
            changes; the mini player sits just above the bottom navigation. */}
        <AudioPlayerProvider>
          {/* The shell turns the platform class on and fills the phone screen,
              inside the safe areas, so no page can run under the notch or the
              home bar. */}
          <div className="app-shell flex flex-col max-w-md mx-auto bg-white shadow-lg overflow-hidden">
            <Header />

            <main ref={mainRef} className="app-main flex-1 overflow-y-auto overflow-x-hidden pb-6">
              {/* One failed screen keeps the header and bottom bar usable. */}
              <ErrorBoundary>
                <Switch>
                  <Route path="/" component={NewsPage} />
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
                  <Route path="/beyond" component={BeyondMacPage} />
                  <Route path="/championships" component={ChampionshipTrackerPage} />
                  <Route path="/highlights" component={HighlightsPage} />
                  <Route path="/highlights/:videoId" component={HighlightPlayerPage} />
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
        </AudioPlayerProvider>
      </QueryClientProvider>
    );
  } catch (error) {
    console.error("Error in App component:", error);
    return <div className="error-boundary p-4 text-red-500">An error occurred while rendering the app. Check console for details.</div>;
  }
}

export default App;
