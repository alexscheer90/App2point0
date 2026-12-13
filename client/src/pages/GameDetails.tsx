import React, { useEffect, useState } from 'react';
import { useParams } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Game } from '@shared/schema';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Spinner } from '@/components/ui/spinner';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useMacSchools } from '../hooks/useSchool';
import {
  useEspnGameStats,
  type PlayerStatGroup,
  type TeamGameStats,
} from '../hooks/useEspnGameStats';
import { usePinnedGame } from '../hooks/usePinnedGame';
import { formatGamePeriod } from '../utils/gamePeriod';
import { Button } from '@/components/ui/button';
import { Pin, PinOff, RefreshCw } from 'lucide-react';
import { wsUrl } from '../lib/apiBase';

const GameDetails: React.FC = () => {
  const { gameId } = useParams();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const { pinnedGameId, pin, unpin } = usePinnedGame();
  const queryClient = useQueryClient();
  const gameQueryKey = [`/api/games/${gameId}`];

  // The server refreshes this game from its provider when the page opens. Ask
  // again while the game can still change, so the status and score stay true.
  const { data: game, isLoading, error } = useQuery<Game>({
    queryKey: gameQueryKey,
    enabled: !!gameId,
    refetchInterval: (query) => {
      const current = query.state.data as Game | undefined;
      if (!current) return false;
      if (current.status === 'live') return 15 * 1000;
      if (current.status === 'scheduled' || current.status === 'postponed') return 60 * 1000;
      // A "final" label can be wrong while a feed catches up, so check for a
      // while after the start time and then stop.
      const start = new Date(current.startTime || current.scheduledTime || '').getTime();
      return Number.isFinite(start) && Date.now() - start < 6 * 60 * 60 * 1000
        ? 2 * 60 * 1000
        : false;
    },
  });

  // A score change that the server already pushed for this game needs no new
  // request. Write it into the cache so the page redraws at once.
  useEffect(() => {
    if (!gameId) return;
    const socket = new WebSocket(wsUrl());

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        const update = data?.game as Game | undefined;
        if (data?.type !== 'scoresUpdate' || !update || update.id !== gameId) return;
        queryClient.setQueryData<Game>(gameQueryKey, (old) =>
          old ? { ...old, ...update } : update,
        );
      } catch {
        // A message we do not use.
      }
    };

    return () => socket.close();
  }, [gameId, queryClient]);
  
  const { data: schools } = useMacSchools();

  // Stats for this game on the day it was played. ESPN games carry their own id;
  // MAC games are matched to the ESPN game by teams and date.
  const localDateKey = game
    ? (() => {
        const date = new Date(game.startTime);
        return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
          date.getDate(),
        ).padStart(2, '0')}`;
      })()
    : undefined;
  const { data: gameStatsData, isLoading: statsLoading } = useEspnGameStats({
    sportId: game?.sportId,
    eventId: game?.id?.startsWith('espn-') ? game.id : undefined,
    homeTeamName: game?.homeTeamName ?? game?.homeTeam,
    awayTeamName: game?.awayTeamName ?? game?.awayTeam,
    date: localDateKey,
    enabled: Boolean(game && game.status !== 'scheduled'),
    live: game?.status === 'live',
  });
  const gameStats = gameStatsData?.teams ?? null;
  const playerStats = gameStatsData?.players ?? [];
  
  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-96">
        <Spinner size="large" />
      </div>
    );
  }
  
  // Check the failure first: when the request errors there is no game either, so a
  // later `if (error)` would never be reached.
  if (error) {
    return (
      <Alert variant="default" className="mx-4 my-8">
        <AlertTitle>Temporarily Unavailable</AlertTitle>
        <AlertDescription>
          We couldn't load this game from the data feed. This is usually temporary —
          try again in a moment.
          <div className="mt-4 text-center text-sm text-muted-foreground">
            -- Mobile #MACtion --
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  if (!game) {
    // If we have gameId but no game data yet
    return (
      <div className="mx-4 my-8">
        <div className="bg-blue-50 p-6 rounded-lg border border-blue-100">
          <h2 className="text-xl font-bold text-blue-800 mb-2">Game Preview</h2>
          <p className="text-blue-700 mb-4">
            This game has not yet started. Live stats will automatically populate when the game begins.
          </p>
          
          {gameId && (
            <div className="p-4 bg-white rounded-md border border-blue-100 mb-4">
              <p className="text-sm text-muted-foreground mb-2">Game ID: {gameId}</p>
              <p className="text-sm text-muted-foreground">
                We're ready to connect to the official team stats feed as soon as the game goes live.
              </p>
            </div>
          )}
          
          <div className="mt-4 text-center">
            <div className="inline-block px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium">
              Ready for Live Updates
            </div>
          </div>
          
          <div className="mt-4 text-center text-sm text-muted-foreground">
            -- Mobile #MACtion --
          </div>
        </div>
      </div>
    );
  }
  
  const homeSchool = schools?.find(s => s.id === game.homeTeamId);
  const awaySchool = schools?.find(s => s.id === game.awayTeamId);
  
  // Format school names
  const homeName = homeSchool?.name || game.homeTeamName || 'Home Team';
  const awayName = awaySchool?.name || game.awayTeamName || 'Away Team';
  
  // Format game date
  const gameDate = new Date(game.startTime);
  const formattedDate = gameDate.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  
  const formattedTime = gameDate.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit'
  });

  // Only links with a real address. An empty feed field must not draw a button
  // that goes nowhere.
  const gameLinks = [
    { href: game.links?.s_video, label: 'Watch', style: 'bg-red-100 text-red-800 hover:bg-red-200' },
    { href: game.links?.s_audio, label: 'Listen', style: 'bg-blue-100 text-blue-800 hover:bg-blue-200' },
  ].filter((link): link is { href: string; label: string; style: string } => Boolean(link.href));
  
  return (
    <div className="p-4 max-w-4xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-bold mb-2">{awayName} at {homeName}</h1>
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <span className="text-muted-foreground">{formattedDate} • {formattedTime}</span>
          <GameStatusBadge status={game.status} />
          {pinnedGameId === game.id ? (
            <Button variant="outline" size="sm" onClick={() => unpin(game.id)}>
              <PinOff size={14} className="mr-1" />
              Unpin from lock screen
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => pin(game.id)}>
              <Pin size={14} className="mr-1" />
              Pin score to lock screen
            </Button>
          )}
        </div>
        {pinnedGameId === game.id && game.status !== 'final' && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
            <RefreshCw size={12} className="animate-spin" />
            Live score updates every 15 seconds.
          </div>
        )}
        <div className="text-sm text-muted-foreground">
          {game.venue && (
            <div>{game.venue}</div>
          )}
        </div>
      </header>
      
      <Tabs 
        value={activeTab} 
        onValueChange={setActiveTab}
        className="w-full"
      >
        <TabsList className="grid grid-cols-2 w-full">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="stats">Stats</TabsTrigger>
        </TabsList>
        
        <TabsContent value="overview" className="py-4">
          <div className="text-center mb-8 p-4 bg-gray-50 rounded-lg">
            <div className="flex justify-between items-center mb-2">
              <div className="text-center w-1/3">
                <div className="font-semibold mb-2">{awayName}</div>
                {game.awayTeamLogo || awaySchool?.logoUrl ? (
                  <img 
                    src={game.awayTeamLogo || awaySchool?.logoUrl} 
                    alt={`${awayName} logo`} 
                    className="h-24 mx-auto object-contain" 
                  />
                ) : (
                  <div 
                    className="h-24 w-24 rounded-full mx-auto flex items-center justify-center" 
                    style={{ 
                      backgroundColor: awaySchool?.primaryColor || '#ddd',
                      color: awaySchool?.secondaryColor || '#333'
                    }}
                  >
                    <span className="text-2xl font-bold">
                      {awayName.charAt(0)}
                    </span>
                  </div>
                )}
                <div className="text-3xl font-bold mt-2">
                  {game.awayTeamScore ?? game.awayScore ?? "–"}
                </div>
              </div>
              
              <div className="text-xl font-semibold">
                {game.status === 'live' && (
                  <div className="flex flex-col items-center">
                    <span className="text-sm text-green-600 font-normal mb-1">
                      LIVE
                      <span className="inline-block w-2 h-2 bg-green-500 rounded-full ml-1 animate-pulse"></span>
                    </span>
                    {game.period && (
                      <span className="text-md font-normal">{formatGamePeriod(game)}</span>
                    )}
                    {game.clock && (
                      <span className="text-md font-normal">{game.clock}</span>
                    )}
                  </div>
                )}
                {game.status === 'final' && (
                  <span>Final</span>
                )}
                {game.status === 'scheduled' && (
                  <span>VS</span>
                )}
              </div>
              
              <div className="text-center w-1/3">
                <div className="font-semibold mb-2">{homeName}</div>
                {game.homeTeamLogo || homeSchool?.logoUrl ? (
                  <img 
                    src={game.homeTeamLogo || homeSchool?.logoUrl} 
                    alt={`${homeName} logo`} 
                    className="h-24 mx-auto object-contain" 
                  />
                ) : (
                  <div 
                    className="h-24 w-24 rounded-full mx-auto flex items-center justify-center" 
                    style={{ 
                      backgroundColor: homeSchool?.primaryColor || '#ddd',
                      color: homeSchool?.secondaryColor || '#333'
                    }}
                  >
                    <span className="text-2xl font-bold">
                      {homeName.charAt(0)}
                    </span>
                  </div>
                )}
                <div className="text-3xl font-bold mt-2">
                  {game.homeTeamScore ?? game.homeScore ?? "–"}
                </div>
              </div>
            </div>
          </div>
          
          {/* Game situation */}
          {game.situation && (
            <div className="p-4 bg-gray-50 rounded-lg mb-4">
              <h3 className="text-sm font-semibold text-muted-foreground mb-1">Last Play</h3>
              <p className="text-base">{game.situation}</p>
            </div>
          )}
          
          {/* Box score link - if game is completed */}
          {game.status === 'final' && game.links?.s_boxscore && (
            <div className="mt-4">
              <a
                href={game.links.s_boxscore}
                target="_blank" 
                rel="noopener noreferrer"
                className="inline-block px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 transition-colors"
              >
                View Official Box Score
              </a>
            </div>
          )}
          
          {/* Game links, only when there is something to open */}
          {gameLinks.length > 0 && (
            <div className="mt-8">
              <h3 className="text-lg font-semibold mb-2">Game Links</h3>
              <div className="flex flex-wrap gap-3">
                {gameLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`px-3 py-1 rounded-full transition-colors ${link.style}`}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
        
        <TabsContent value="stats" className="py-4">
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <h3 className="text-xl font-semibold mb-4">Game Statistics</h3>

            {statsLoading && <Skeleton className="h-40 w-full" />}

            {!statsLoading && gameStats && <GameStatsComparison teams={gameStats} />}

            {!statsLoading && <PlayerStats groups={playerStats} />}

            {!statsLoading && !gameStats && playerStats.length === 0 && (game.status === 'live' ? (
              <>
                <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
                  <p className="text-sm text-gray-700">
                    Live statistics aren't connected to a data source yet. When they are,
                    they'll appear here automatically.
                  </p>
                </div>

                <div className="mt-6 bg-gray-50 p-4 rounded-lg">
                  <h4 className="font-medium text-lg mb-3">Game Summary</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white p-3 rounded border border-gray-100">
                      <h5 className="font-medium text-sm mb-2 text-gray-700">Last Play</h5>
                      <div className="flex items-center mb-2">
                        <span className="inline-block w-2 h-2 bg-green-500 rounded-full animate-pulse mr-2"></span>
                        <span className="font-medium">{formatGamePeriod(game)}</span>
                      </div>
                      {game.situation && (
                        <p className="text-sm text-muted-foreground">{game.situation}</p>
                      )}
                    </div>
                    
                    <div className="bg-white p-3 rounded border border-gray-100">
                      <h5 className="font-medium text-sm mb-2 text-gray-700">Game Info</h5>
                      <div className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Game Time:</span>
                          <span>{new Date(game.startTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Venue:</span>
                          <span>{game.venue || 'N/A'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 px-4 bg-gray-50 rounded-lg">
                <p className="text-center text-muted-foreground mb-4">
                  {game.status === 'scheduled' 
                    ? 'Statistics will be available once the game starts.'
                    : 'Full game statistics will be available after the game.'}
                </p>
                
                {game.period && (
                  <div className="mt-4 bg-white p-3 rounded border border-gray-100 max-w-md mx-auto">
                    <h5 className="font-medium text-sm mb-2 text-gray-700">Game Info</h5>
                    <div className="space-y-1">
                      {game.period && (
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Status:</span>
                          <span className="font-medium">{formatGamePeriod(game)}</span>
                        </div>
                      )}
                      {game.situation && (
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Situation:</span>
                          <span>{game.situation}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Venue:</span>
                        <span>{game.venue || 'N/A'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </TabsContent>
        

      </Tabs>
    </div>
  );
};

const STAT_LABELS: Record<string, string> = {
  'fieldGoalsMade-fieldGoalsAttempted': 'Field Goals',
  fieldGoalPct: 'Field Goal %',
  'threePointFieldGoalsMade-threePointFieldGoalsAttempted': '3-Pointers',
  threePointFieldGoalPct: '3-Point %',
  'freeThrowsMade-freeThrowsAttempted': 'Free Throws',
  freeThrowPct: 'Free Throw %',
  totalRebounds: 'Rebounds',
  offensiveRebounds: 'Off. Rebounds',
  defensiveRebounds: 'Def. Rebounds',
  assists: 'Assists',
  steals: 'Steals',
  blocks: 'Blocks',
  turnovers: 'Turnovers',
  fouls: 'Fouls',
  pointsInPaint: 'Points in Paint',
  fastBreakPoints: 'Fast Break Points',
  totalYards: 'Total Yards',
  passingYards: 'Passing Yards',
  rushingYards: 'Rushing Yards',
  firstDowns: 'First Downs',
  thirdDownEff: 'Third Down',
  fourthDownEff: 'Fourth Down',
  penalties: 'Penalties',
  possessionTime: 'Possession Time',
};

function statLabel(name: string): string {
  if (STAT_LABELS[name]) return STAT_LABELS[name];
  return name
    .replace(/-/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Side-by-side team stats for one game.
const GameStatsComparison: React.FC<{ teams: TeamGameStats[] }> = ({ teams }) => {
  const home = teams.find((team) => team.homeAway === 'home') ?? teams[0];
  const away = teams.find((team) => team.homeAway === 'away') ?? teams[1];
  if (!home || !away) return null;

  const awayValues = new Map(away.stats.map((stat) => [stat.name, stat.value]));
  const skip = new Set([
    'teamTurnovers',
    'totalTurnovers',
    'technicalFouls',
    'totalTechnicalFouls',
    'largestLead',
    'leadChanges',
    'leadPercentage',
  ]);
  const rows = home.stats
    .filter((stat) => awayValues.has(stat.name) && !skip.has(stat.name))
    .slice(0, 14);

  if (rows.length === 0) return null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200">
            <th className="py-2 text-left font-medium text-muted-foreground">Stat</th>
            <th className="py-2 text-center font-semibold">{away.name}</th>
            <th className="py-2 text-center font-semibold">{home.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((stat) => (
            <tr key={stat.name} className="border-b border-gray-100">
              <td className="py-1.5 pr-2 text-muted-foreground">{statLabel(stat.name)}</td>
              <td className="py-1.5 text-center">{awayValues.get(stat.name)}</td>
              <td className="py-1.5 text-center font-medium">{stat.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// One table per team and per stat type: the values and labels come from ESPN.
const PlayerStats: React.FC<{ groups: PlayerStatGroup[] }> = ({ groups }) => {
  if (groups.length === 0) return null;

  return (
    <div className="mt-8 space-y-6">
      <h3 className="text-xl font-semibold">Player Statistics</h3>
      {groups.map((group, groupIndex) => (
        <div
          key={`${group.teamName}-${group.title ?? ''}-${groupIndex}`}
          className="rounded-lg border border-gray-200 overflow-hidden"
        >
          <div className="px-3 py-2 bg-gray-50 text-sm font-medium">
            {group.teamName}
            {group.title ? ` — ${group.title}` : ''}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="py-2 pl-3 pr-2 text-left font-medium text-muted-foreground">Player</th>
                  {group.labels.map((label, index) => (
                    <th
                      key={`${label}-${index}`}
                      className="py-2 px-2 text-center font-medium text-muted-foreground whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group.players.map((player) => (
                  <tr key={player.name} className="border-b border-gray-100 last:border-0">
                    <td className="py-1.5 pl-3 pr-2 whitespace-nowrap">
                      {player.jersey && <span className="text-gray-400 mr-1">{player.jersey}</span>}
                      {player.name}
                      {player.position && (
                        <span className="text-gray-400 ml-1 text-xs">{player.position}</span>
                      )}
                    </td>
                    {player.values.map((value, index) => (
                      <td key={index} className="py-1.5 px-2 text-center whitespace-nowrap">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
};

// Helper component to display game status
const GameStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  let color = '';
  let label = '';
  
  switch (status) {
    case 'scheduled':
      color = 'bg-blue-100 text-blue-800';
      label = 'Upcoming';
      break;
    case 'live':
      color = 'bg-green-100 text-green-800';
      label = 'Live';
      break;
    case 'final':
      color = 'bg-gray-100 text-gray-800';
      label = 'Final';
      break;
    case 'postponed':
      color = 'bg-yellow-100 text-yellow-800';
      label = 'Postponed';
      break;
    case 'cancelled':
      color = 'bg-red-100 text-red-800';
      label = 'Cancelled';
      break;
    default:
      color = 'bg-gray-100 text-gray-800';
      label = status;
  }
  
  return (
    <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium ${color}`}>
      {label}
    </span>
  );
};

export default GameDetails;