import React, { useMemo, useState } from 'react';
import SafeImage from "@/components/SafeImage";
import { Rivalry, School } from '@shared/schema';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { useSchool } from '@/hooks/useSchool';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import { getOptimizedImagePath, handleImageError } from '../utils/imageOptimizer';
import RivalryDetailsDialog from './RivalryDetailsDialog';
import { macRivalryHistory } from '../data/macRivalryHistory';

interface RivalryCardProps {
  rivalry: Rivalry;
}

const RivalryCard = ({ rivalry }: RivalryCardProps) => {
  const { data: team1 } = useSchool(rivalry.team1Id);
  const { data: team2 } = useSchool(rivalry.team2Id);
  const { data: team3 } = rivalry.team3Id ? useSchool(rivalry.team3Id) : { data: null };
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Series results are counted from the game archives, so the card can never
  // show a stale win-loss record. The published numbers are the fallback for a
  // rivalry with no archived meetings.
  const record = useMemo(() => {
    const games = macRivalryHistory[rivalry.id] ?? [];
    const wins: Record<string, number> = {};
    let ties = 0;
    for (const game of games) {
      if (game.homeScore === undefined || game.awayScore === undefined) continue;
      if (game.homeScore === game.awayScore) {
        ties += 1;
        continue;
      }
      const winner = game.homeScore > game.awayScore ? game.homeTeamId : game.awayTeamId;
      wins[winner] = (wins[winner] ?? 0) + 1;
    }
    return { games, wins, ties };
  }, [rivalry.id]);

  if (!team1 || !team2) return null;
  const isThreeWayRivalry = rivalry.team3Id && team3;

  // Determine the series leader for the accent color
  const archived = record.games.length > 0;
  const t1Wins = archived ? record.wins[team1.id] ?? 0 : rivalry.series.team1Wins;
  const t2Wins = archived ? record.wins[team2.id] ?? 0 : rivalry.series.team2Wins;
  const leaderColor = isThreeWayRivalry
    ? undefined
    : t1Wins > t2Wins
    ? team1.primaryColor
    : t2Wins > t1Wins
    ? team2.primaryColor
    : undefined;

  const getSeriesSummary = () => {
    const archived = record.games.length > 0;
    const team1Wins = archived ? record.wins[team1.id] ?? 0 : rivalry.series.team1Wins;
    const team2Wins = archived ? record.wins[team2.id] ?? 0 : rivalry.series.team2Wins;
    const team3Wins = archived ? record.wins[team3?.id ?? ""] ?? 0 : rivalry.series.team3Wins ?? 0;
    const ties = archived ? record.ties : rivalry.series.ties;

    if (isThreeWayRivalry) {
      return `${team1.name} (${team1Wins}), ${team2.name} (${team2Wins}), ${team3!.name} (${team3Wins})`;
    } else {
      if (team1Wins > team2Wins) {
        return `${team1.name} leads ${team1Wins}-${team2Wins}${ties > 0 ? `-${ties}` : ''}`;
      } else if (team2Wins > team1Wins) {
        return `${team2.name} leads ${team2Wins}-${team1Wins}${ties > 0 ? `-${ties}` : ''}`;
      } else {
        return `Series tied ${team1Wins}-${team2Wins}${ties > 0 ? `-${ties}` : ''}`;
      }
    }
  };

  const renderTeamLogo = (team: School, logoClassName: string = "rivalry-card-logo") => (
    <div className="flex min-w-0 w-full flex-col items-center text-center">
      {team.logoUrl ? (
        <div className={`${logoClassName} mb-2 flex shrink-0 items-center justify-center`}>
          <SafeImage
            src={team.logoUrl}
            teamName={team.name}
            alt={`${team.name} logo`}
            className="max-h-full max-w-full object-contain"
            loading="lazy"
          />
        </div>
      ) : (
        <div 
          className={`${logoClassName} rounded-full mb-2 shrink-0`}
          style={{ 
            backgroundColor: team.primaryColor,
            border: `2px solid ${team.secondaryColor}`,
          }}
        ></div>
      )}
      <span
        className="rivalry-card-team-name w-full truncate px-1 font-semibold text-macnavy"
        title={team.name}
      >
        {team.name}
      </span>
      <span
        className="rivalry-card-team-mascot text-muted-foreground w-full truncate px-1"
        title={team.mascot ?? undefined}
      >
        {team.mascot}
      </span>
    </div>
  );

  return (
    <Card className="rivalry-card overflow-hidden rounded-xl border border-gray-200 bg-white shadow-none transition-colors duration-200 h-full flex flex-col hover:border-gray-300" style={leaderColor ? { borderTop: `3px solid ${leaderColor}` } : {}}>
      <CardHeader className="border-b border-gray-200 bg-white px-4 pb-3 pt-4">
        <CardTitle className="rivalry-card-title min-w-0 font-semibold text-macnavy">
          {rivalry.name}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4 flex-1 flex flex-col justify-center">
        {isThreeWayRivalry ? (
          // Three-way rivalry layout
          <div className="grid grid-cols-3 gap-1 sm:gap-2 mb-4">
            {renderTeamLogo(team1)}
            {renderTeamLogo(team2)}
            {renderTeamLogo(team3!)}
          </div>
        ) : (
          // Two-way rivalry layout
          <div className="flex justify-between items-start gap-1 mb-4">
            <div className="flex-1 min-w-0">
              {renderTeamLogo(team1)}
            </div>

            <div className="rivalry-card-vs shrink-0 self-center px-1 font-bold text-gray-400">
              VS
            </div>

            <div className="flex-1 min-w-0">
              {renderTeamLogo(team2)}
            </div>
          </div>
        )}
        
        <div className="rivalry-card-series text-center font-semibold mb-2 text-balance text-macnavy">
          {getSeriesSummary()}
        </div>
        
        {(record.games.length > 0 || rivalry.firstGame) && (
          <div className="rivalry-card-meta text-center text-gray-500 text-pretty">
            First played: {record.games.length > 0
              ? record.games[record.games.length - 1].season
              : String(rivalry.firstGame).slice(0, 4)}
            {record.games.length > 0 && record.games[0].season
              ? ` · Last played: ${record.games[0].season}`
              : rivalry.lastPlayed
                ? ` · Last played: ${rivalry.lastPlayed}`
                : ""}
          </div>
        )}
      </CardContent>
      <CardFooter className="mt-auto border-t border-gray-200 bg-white px-4 pb-2 pt-1">
                  <Button
          variant="ghost"
          className="rivalry-card-cta w-full flex items-center justify-between gap-2 h-auto px-0 py-2.5 whitespace-normal text-left font-semibold text-macnavy hover:bg-transparent hover:text-macgreenDark"
          onClick={() => setDetailsOpen(true)}
        >
          <span>View Rivalry Details</span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Button>
      </CardFooter>

      <RivalryDetailsDialog
        rivalry={rivalry}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
      />
    </Card>
  );
};

export default RivalryCard;