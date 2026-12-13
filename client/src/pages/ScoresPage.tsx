import { useState } from "react";
import SportSelector from "../components/SportSelector";
import GameScoreCard from "../components/GameScoreCard";
import UpcomingGameCard from "../components/UpcomingGameCard";
import CompletedGameCard from "../components/CompletedGameCard";
import LockScreenScoreCard from "../components/LockScreenScoreCard";
import { useScores } from "../hooks/useScores";
import { useEspnDailyScores, localDateKey } from "../hooks/useEspnDailyScores";
import { usePinnedGame } from "../hooks/usePinnedGame";
import { useLiveBoardScores } from "../hooks/useLiveBoardScores";
import { useFollowing } from "../hooks/useFollowing";
import { gameMatchesFollowing } from "../lib/sportMatch";
import { Game } from "@shared/schema";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

const ScoresPage = () => {
  const [selectedSport, setSelectedSport] = useState<string>("all");
  // One switch, shared with Schedule, Standings and News.
  const { filterOn, schools: followedSchools, sports: followedSports } = useFollowing();
  // A pinned game keeps its score on the lock screen preview at the top.
  const { pinnedGameId, unpin } = usePinnedGame();
  // Games in progress refresh from the server's scoreboard watch, not a timer.
  useLiveBoardScores();
  
  const { 
    liveGames, 
    upcomingGames, 
    recentGames, 
    isLoading,
    refreshScores
  } = useScores(selectedSport);
  
  // Scores for the device's own calendar day (updates every 60s). The MAC feed
  // moves on at its own midnight, so this keeps a user's still-current day full
  // and also carries live and final scores.
  const { data: espnDailyGames } = useEspnDailyScores(selectedSport, localDateKey());
  const espnGames = (espnDailyGames || []) as Game[];

  const normalizeTeam = (value?: string) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const teamsMatch = (a?: string, b?: string) => {
    const left = normalizeTeam(a);
    const right = normalizeTeam(b);
    if (!left || !right) return false;
    if (left.includes(right) || right.includes(left)) return true;
    // Two long spellings of one name, e.g. "iuindy" and "iuindianapolisjaguars".
    let shared = 0;
    while (shared < left.length && shared < right.length && left[shared] === right[shared]) {
      shared += 1;
    }
    return shared >= 5;
  };

  const isNearToday = (game: Game) => {
    const start = new Date(game.scheduledTime || game.startTime || "").getTime();
    return Number.isFinite(start) && Math.abs(Date.now() - start) < 36 * 60 * 60 * 1000;
  };

  const sameSport = (a?: string, b?: string) => {
    if (!a || !b) return true;
    return a === b || a.includes(b) || b.includes(a);
  };

  const applyEspnScore = (game: Game): Game => {
    if (!isNearToday(game)) return game;

    const gameHome = game.homeTeamName ?? game.homeTeam;
    const gameAway = game.awayTeamName ?? game.awayTeam;

    const match = espnGames.find((candidate) => {
      if (!sameSport(game.sportId, candidate.sportId)) return false;
      const sameOrder =
        teamsMatch(gameHome, candidate.homeTeamName) && teamsMatch(gameAway, candidate.awayTeamName);
      const swapped =
        teamsMatch(gameHome, candidate.awayTeamName) && teamsMatch(gameAway, candidate.homeTeamName);
      return sameOrder || swapped;
    });

    if (!match) return game;

    // If ESPN lists the teams in the other order, swap the scores back.
    const swapped = !teamsMatch(gameHome, match.homeTeamName);

    return {
      ...game,
      status: match.status,
      homeTeamScore: swapped ? match.awayTeamScore : match.homeTeamScore,
      awayTeamScore: swapped ? match.homeTeamScore : match.awayTeamScore,
      clock: match.clock ?? game.clock,
      period: match.period ?? game.period,
      situation: match.situation ?? game.situation,
      homeTeamLogo: match.homeTeamLogo ?? game.homeTeamLogo,
      awayTeamLogo: match.awayTeamLogo ?? game.awayTeamLogo,
    };
  };

  // ESPN games that already stand in for a MAC calendar game. These must not be
  // added a second time below.
  const matchedEspnIds = new Set<string>();
  const mergedGames = new Map<string, Game>();
  for (const game of [...liveGames, ...upcomingGames, ...recentGames]) {
    const gameHome = game.homeTeamName ?? game.homeTeam;
    const gameAway = game.awayTeamName ?? game.awayTeam;
    const match = espnGames.find((candidate) => {
      if (!sameSport(game.sportId, candidate.sportId)) return false;
      const sameOrder =
        teamsMatch(gameHome, candidate.homeTeamName) && teamsMatch(gameAway, candidate.awayTeamName);
      const swapped =
        teamsMatch(gameHome, candidate.awayTeamName) && teamsMatch(gameAway, candidate.homeTeamName);
      return sameOrder || swapped;
    });
    if (match) matchedEspnIds.add(match.id);
    mergedGames.set(game.id, applyEspnScore(game));
  }
  const todayResults = Array.from(mergedGames.values());

  // ESPN games that do not match any MAC calendar game (for example a final
  // that the feed never carried) still belong on today's page.
  const unmatchedEspnGames = espnGames.filter((game) => !matchedEspnIds.has(game.id));

  // If the MAC feed has no game for the device's current date (its own midnight
  // already passed), show the ESPN games for that date instead.
  const isLocalToday = (game: Game) => {
    const date = new Date(game.scheduledTime || game.startTime || "");
    const now = new Date();
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  };
  const hasMacGameToday = [...liveGames, ...upcomingGames, ...recentGames].some(isLocalToday);
  const displayedGames =
    hasMacGameToday || espnGames.length === 0
      ? [...todayResults, ...unmatchedEspnGames]
      : espnGames;

  // The following switch narrows every list on this screen.
  const following = (games: Game[]) =>
    filterOn ? games.filter((game) => gameMatchesFollowing(game, followedSchools, followedSports)) : games;

  const liveGamesToShow = following(displayedGames.filter((game) => game.status === "live"));
  const upcomingGamesToShow = following(displayedGames.filter((game) => game.status === "scheduled"));
  const recentGamesToShow = following(displayedGames.filter((game) => game.status === "final"));
  
  const handleChangeSport = (sportId: string) => {
    setSelectedSport(sportId);
  };
  
  const renderLoadingState = () => (
    <>
      <div className="px-4 mb-6">
        <div className="flex items-center mb-3">
          <Skeleton className="w-6 h-6 rounded-full mr-2" />
          <Skeleton className="w-32 h-6" />
        </div>
        
        <Skeleton className="w-full h-32 mb-3" />
        <Skeleton className="w-full h-32 mb-3" />
      </div>
      
      <div className="px-4 mb-6">
        <Skeleton className="w-32 h-6 mb-3" />
        <Skeleton className="w-full h-24 mb-3" />
        <Skeleton className="w-full h-24 mb-3" />
      </div>
      
      <div className="px-4">
        <Skeleton className="w-32 h-6 mb-3" />
        <Skeleton className="w-full h-24 mb-3" />
      </div>
    </>
  );
  
  return (
    <div className="py-4">
      <div className="px-4 mb-4">
        <div className="flex justify-between items-center">
          <div className="flex-1">
            <SportSelector
              selectedSport={selectedSport}
              onChange={handleChangeSport}
              showAllOption={true}
            />
          </div>
          <Button 
            variant="outline" 
            size="sm" 
            className="ml-2 flex items-center gap-1" 
            onClick={() => refreshScores()}
            disabled={isLoading}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {pinnedGameId && (
        <div className="px-4">
          <LockScreenScoreCard gameId={pinnedGameId} onUnpin={() => unpin()} />
        </div>
      )}
      
      {isLoading ? (
        renderLoadingState()
      ) : (
        <>
          {liveGamesToShow.length > 0 && (
            <div className="px-4 mb-6">
              <div className="flex items-center mb-3">
                <div className="w-2 h-2 rounded-full bg-[#28A745] mr-2 animate-pulse"></div>
                <h2 className="font-bold text-lg">Live Games</h2>
              </div>
              
              {liveGamesToShow.map(game => (
                <GameScoreCard key={game.id} game={game} isLive />
              ))}
            </div>
          )}
          
          {upcomingGamesToShow.length > 0 && (
            <div className="px-4 mb-6">
              <h2 className="font-bold text-lg mb-3">Upcoming Games</h2>
              
              {upcomingGamesToShow.map(game => (
                <UpcomingGameCard key={game.id} game={game} />
              ))}
            </div>
          )}
          
          {recentGamesToShow.length > 0 && (
            <div className="px-4 mb-6">
              <h2 className="font-bold text-lg mb-3">Recent Results</h2>
              
              {recentGamesToShow.map(game => (
                <CompletedGameCard key={game.id} game={game} />
              ))}
            </div>
          )}
          
          {liveGamesToShow.length === 0 && upcomingGamesToShow.length === 0 && recentGamesToShow.length === 0 && (
            <div className="px-4 py-12 text-center relative min-h-[300px] flex flex-col items-center justify-center">
              {/* MAC Logo Background */}
              <div 
                className="absolute inset-0 flex items-center justify-center opacity-40 z-0"
                aria-hidden="true"
              >
                <img 
                  src="/mac-logo.png" 
                  alt="MAC Logo" 
                  className="max-w-[250px] max-h-[250px] object-contain"
                />
              </div>
              
              {/* Fun Message */}
              <div className="relative z-10 text-center">
                <h2 className="text-2xl font-bold mb-2 text-macnavy">
                  {filterOn ? "No #MACtion for your teams today" : "No #MACtion today, but never fear!"}
                </h2>
                <p className="text-xl font-semibold text-macgreenDark">
                  {filterOn ? "Change your teams in Settings to see every game." : "More #MACtion is coming soon!"}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ScoresPage;
