import { MAC_NAVY } from "../theme/brand";
import React from "react";
import { TeamStat } from "@shared/schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart as ChartIcon } from "lucide-react";
import { useSchool } from "@/hooks/useSchool";
import {
  formatDataUpdateTime,
  formatSeason,
  getTeamStatGroups,
  type StatEntry,
} from "@shared/statPresentation";

interface TeamStatsCardProps {
  stats: TeamStat;
}

const StatRows: React.FC<{ entries: StatEntry[] }> = ({ entries }) => (
  <div className="space-y-1">
    {entries.map((entry) => (
      <div
        key={entry.key}
        className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted/50"
      >
        <span className="text-sm text-muted-foreground">{entry.label}</span>
        <span className="text-sm font-semibold tabular-nums">{entry.formatted}</span>
      </div>
    ))}
  </div>
);

const TeamStatsCard: React.FC<TeamStatsCardProps> = ({ stats }) => {
  const { data: school } = useSchool(stats.schoolId);

  // Helper function to convert hex color to rgba with opacity
  const getBgColor = (hex: string, opacity: number = 0.15) => {
    if (hex?.startsWith("#")) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    return hex || "#eee";
  };

  // Only categories and values this sport actually reports are shown.
  const groups = getTeamStatGroups(stats.sportId, stats.stats);
  const seasonLabel = formatSeason(stats.season);
  const updatedLabel = formatDataUpdateTime(stats.lastUpdated);
  const primaryColor = school?.primaryColor || MAC_NAVY;

  return (
    <Card className="overflow-hidden mb-6">
      <CardHeader className="pb-3" style={{ backgroundColor: getBgColor(primaryColor, 0.1) }}>
        <CardTitle className="text-lg font-semibold">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ChartIcon className="h-5 w-5" />
              <span>Team Statistics</span>
            </div>
            <div className="text-sm font-normal text-muted-foreground">
              {seasonLabel || "Season not listed"}
            </div>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        {groups.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            No statistics have been reported for this season yet.
          </p>
        ) : groups.length === 1 ? (
          <StatRows entries={groups[0].entries} />
        ) : (
          <Tabs key={stats.id} defaultValue={groups[0].id} className="w-full mb-4">
            <TabsList className="no-scrollbar mb-4 flex h-auto w-full justify-start gap-1 overflow-x-auto p-1">
              {groups.map((group) => (
                <TabsTrigger key={group.id} value={group.id} className="shrink-0 px-3 text-xs">
                  {group.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {groups.map((group) => (
              <TabsContent key={group.id} value={group.id}>
                <StatRows entries={group.entries} />
              </TabsContent>
            ))}
          </Tabs>
        )}

        <div className="mt-4 space-y-0.5 text-right text-xs text-muted-foreground">
          {seasonLabel && <div>Season: {seasonLabel}</div>}
          <div>
            {updatedLabel
              ? `Last successful data update: ${updatedLabel}`
              : "Last successful data update: not recorded"}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default TeamStatsCard;
