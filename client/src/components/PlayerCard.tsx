import { MAC_NAVY } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import React from 'react';
import { Player } from '@shared/schema';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ChevronRight, User, MapPin, School, BarChart, Info, History } from 'lucide-react';
import { useSchool } from '@/hooks/useSchool';
import { buildStatEntries, formatDataUpdateTime, formatSeason, getPlayerStatGroups, statLabel } from '@shared/statPresentation';

interface PlayerCardProps {
  player: Player;
  compact?: boolean;
  /** When the roster is sorted by a stat, show that value on the compact card. */
  highlightStatKey?: string;
}

/** Sport-specific stat groups with formatted values; 0 shows as 0, gaps are omitted. */
const PlayerStatGroups: React.FC<{
  sportId: string;
  stats: Record<string, number | undefined | null> | undefined | null;
}> = ({ sportId, stats }) => {
  const groups = getPlayerStatGroups(sportId, stats);
  return (
    <>
      {groups.map((group) => (
        <div key={group.id} className="mt-2 first:mt-0">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {group.entries.map((entry) => (
              <div key={entry.key} className="flex justify-between text-xs">
                <span className="text-muted-foreground">{entry.label}</span>
                <span className="font-medium">{entry.formatted}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
};

const StatsNote: React.FC = () => (
  <p className="mb-2 text-xs text-muted-foreground">
    Only numbers published by the school are shown. A 0 is a real value; a missing statistic is unavailable.
  </p>
);

/**
 * Season-by-season numbers. The first entry is the current season; earlier ones
 * come from the school's own season archive, so every year the player spent
 * there is listed with the numbers they actually put up. A season with no
 * reported numbers says so instead of showing zeros.
 */
const SeasonBreakdown: React.FC<{ player: Player }> = ({ player }) => {
  const seasons = player.seasonStats || [];
  const historical = seasons.filter(season => season.season !== seasons[0]?.season);
  if (seasons.length === 0) return null;

  return (
    <div className="mt-4">
      <h4 className="mb-2 flex items-center gap-1 text-sm font-medium">
        <History className="h-4 w-4" />
        Season by Season
      </h4>
      <div className="space-y-2">
        {seasons.map(season => {
          const groups = getPlayerStatGroups(player.sportId, season.stats);
          return (
            <div key={season.season} className="rounded-md border p-2">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold">
                <span>{season.season} season</span>
                <span className="flex items-center gap-1.5">
                  {season.updatedAt && formatDataUpdateTime(season.updatedAt) && (
                    <span className="text-[10px] font-normal text-muted-foreground">
                      Updated {formatDataUpdateTime(season.updatedAt)}
                    </span>
                  )}
                  {season.season === seasons[0]?.season && (
                    <Badge variant="outline" className="text-[10px]">Current</Badge>
                  )}
                </span>
              </div>
              {groups.length > 0 ? (
                <div className="space-y-2">
                  {groups.map(group => (
                    <div key={group.id}>
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {group.label}
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                        {group.entries.map(entry => (
                          <div key={entry.key} className="flex justify-between text-xs">
                            <span className="text-muted-foreground">{entry.label}</span>
                            <span className="font-medium">{entry.formatted}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Statistics not yet available.</p>
              )}
            </div>
          );
        })}
      </div>
      {historical.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          This player's school has not published earlier seasons for them.
        </p>
      )}
    </div>
  );
};

const PlayerCard: React.FC<PlayerCardProps> = ({ player, compact = false, highlightStatKey }) => {
  const { data: school } = useSchool(player.schoolId);
  
  // Helper function to convert hex color to rgba with opacity
  const getBgColor = (hex: string, opacity: number = 0.15) => {
    if (hex?.startsWith('#')) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    return hex || '#eee';
  };
  
  // Generate the avatar fallback based on player name
  const getNameInitials = (name: string) => {
    return name.split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };
  
  const primaryColor = school?.primaryColor || MAC_NAVY;
  const secondaryColor = school?.secondaryColor || '#ddd';
  const measurables = [player.height, player.weight ? `${player.weight} lbs` : null]
    .filter(Boolean)
    .join(' · ');
  const currentSeason = player.seasonStats?.[0]?.season;
  const highlightEntry = highlightStatKey ? buildStatEntries(player.stats, [highlightStatKey])[0] : null;
  const hasCurrentStats = getPlayerStatGroups(player.sportId, player.stats).length > 0;
  
  // Compact version (for list views)
  if (compact) {
    return (
      <Card className="mb-4 overflow-hidden border-l-4" style={{ borderLeftColor: primaryColor }}>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <SafeImage
                src={player.imageUrl}
                alt={`${player.name} headshot`}
                fallbackLabel={getNameInitials(player.name)}
                fallbackKind="initials"
                className="h-12 w-12 shrink-0 rounded-full object-cover"
                fallbackClassName="rounded-full text-sm"
                fallbackStyle={{ backgroundColor: getBgColor(primaryColor, 0.2), color: primaryColor }}
                loading="lazy"
              />
              <div>
                <div className="flex items-center">
                  {player.number && (
                    <Badge variant="outline" className="mr-2" style={{ borderColor: primaryColor, color: primaryColor }}>
                      #{player.number}
                    </Badge>
                  )}
                  <h3 className="font-semibold">{player.name}</h3>
                </div>
                <div className="flex items-center text-sm text-muted-foreground">
                  {player.position && <span className="mr-2">{player.position}</span>}
                  {player.year && <span>{player.year}</span>}
                </div>
                {measurables && (
                  <div className="text-xs text-muted-foreground">{measurables}</div>
                )}
                {highlightStatKey && (
                  <div className="text-xs text-muted-foreground">
                    {statLabel(highlightStatKey)}:{' '}
                    <span className="font-medium text-foreground">
                      {highlightEntry ? highlightEntry.formatted : 'Not reported'}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto flex min-h-[44px] min-w-[44px] items-center gap-1"
                  aria-label={`Details for ${player.name}`}
                >
                  <Info className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline" aria-hidden="true">Details</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[425px]">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    {player.number && <span>#{player.number}</span>}
                    {player.name}
                  </DialogTitle>
                  <DialogDescription>
                    {player.position && <span className="mr-2">{player.position}</span>}
                    {player.year && <span>{player.year}</span>}
                  </DialogDescription>
                </DialogHeader>
                
                <div className="space-y-4 mt-4">
                  <div className="grid grid-cols-2 gap-4">
                    {player.height && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">Height:</span> {player.height}
                      </div>
                    )}
                    {player.weight && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">Weight:</span> {player.weight} lbs
                      </div>
                    )}
                  </div>
                  
                  {player.hometown && (
                    <div className="flex items-center text-sm gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>{player.hometown}</span>
                    </div>
                  )}
                  
                  {player.previousSchool && (
                    <div className="flex items-center text-sm gap-2">
                      <School className="h-4 w-4 text-muted-foreground" />
                      <span>{player.previousSchool}</span>
                    </div>
                  )}
                  
                  {player.bio && (
                    <div className="text-sm mt-2">
                      <p>{player.bio}</p>
                    </div>
                  )}
                  
                  {hasCurrentStats ? (
                    <div className="mt-4">
                      <h4 className="text-sm font-medium mb-2 flex items-center gap-1">
                        <BarChart className="h-4 w-4" />
                        Statistics{currentSeason ? ` · ${formatSeason(currentSeason)}` : ''}
                      </h4>
                      <StatsNote />
                      <PlayerStatGroups sportId={player.sportId} stats={player.stats} />
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-muted-foreground">
                      Statistics not yet available.
                    </p>
                  )}

                  <SeasonBreakdown player={player} />
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>
    );
  }
  
  // Full version (for detail views)
  return (
    <Card className="mb-6 overflow-hidden">
      <CardHeader className="pb-3" style={{ backgroundColor: getBgColor(primaryColor, 0.1) }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <SafeImage
              src={player.imageUrl}
              alt={`${player.name} headshot`}
              fallbackLabel={getNameInitials(player.name)}
              fallbackKind="initials"
              className="h-14 w-14 shrink-0 rounded-full object-cover"
              fallbackClassName="rounded-full text-base"
              fallbackStyle={{ backgroundColor: getBgColor(primaryColor, 0.2), color: primaryColor }}
              loading="lazy"
            />
            <div>
              <CardTitle className="text-xl flex items-center gap-2">
                {player.number && (
                  <span className="text-lg font-bold px-2 py-1 rounded" style={{ backgroundColor: getBgColor(primaryColor, 0.15), color: primaryColor }}>
                    #{player.number}
                  </span>
                )}
                {player.name}
              </CardTitle>
              <div className="flex items-center text-muted-foreground">
                {player.position && <span className="mr-2">{player.position}</span>}
                {player.year && <Badge variant="outline">{player.year}</Badge>}
              </div>
            </div>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="pt-4">
        <div className="grid grid-cols-2 gap-4 mb-4">
          {player.height && (
            <div>
              <span className="text-sm text-muted-foreground">Height</span>
              <p className="font-medium">{player.height}</p>
            </div>
          )}
          {player.weight && (
            <div>
              <span className="text-sm text-muted-foreground">Weight</span>
              <p className="font-medium">{player.weight} lbs</p>
            </div>
          )}
          {player.hometown && (
            <div className="col-span-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3 w-3" /> Hometown
              </span>
              <p className="font-medium">{player.hometown}</p>
            </div>
          )}
          {player.previousSchool && (
            <div className="col-span-2">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <School className="h-3 w-3" /> Previous School
              </span>
              <p className="font-medium">{player.previousSchool}</p>
            </div>
          )}
        </div>
        
        {player.bio && (
          <div className="mb-4">
            <span className="text-sm text-muted-foreground flex items-center gap-1 mb-1">
              <Info className="h-3 w-3" /> Bio
            </span>
            <p className="text-sm">{player.bio}</p>
          </div>
        )}
        
        <div>
          <div className="mb-2">
            <h3 className="font-semibold flex items-center gap-1">
              <BarChart className="h-4 w-4" />
              Statistics{currentSeason ? ` · ${formatSeason(currentSeason)}` : ''}
            </h3>
          </div>
          {hasCurrentStats ? (
            <>
              <StatsNote />
              <PlayerStatGroups sportId={player.sportId} stats={player.stats} />
            </>
          ) : (
            <p className="mb-2 text-sm text-muted-foreground">
              Statistics not yet available.
              {player.seasonStats?.[0]?.updatedAt && formatDataUpdateTime(player.seasonStats[0].updatedAt) && (
                <span className="ml-1 text-xs">Last updated {formatDataUpdateTime(player.seasonStats[0].updatedAt)}.</span>
              )}
            </p>
          )}
        </div>

        <SeasonBreakdown player={player} />
      </CardContent>
    </Card>
  );
};

export default PlayerCard;
