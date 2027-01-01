import LogoPlate from "@/components/LogoPlate";
import { useLocation } from "wouter";
import { Star } from "lucide-react";
import { StandingsEntry } from "@shared/schema";
import { isMacMemberForSport, standingsMembershipDate } from "@shared/conferenceMembership";
import { rankStandings } from "@shared/standingsDisplay";
import { resolveEspnTeamLogo, resolveExactTeamLogo } from "../utils/teamLogo";
import { useMacSchools } from "../hooks/useSchool";

interface StandingsTableProps {
  sport: string;
  entries: StandingsEntry[];
  favoriteSchoolId?: string | null;
}

// Former members can still appear in the last official season table published
// before they left the conference (for example Northern Illinois in 2026).
const FORMER_SCHOOL_NAMES: Record<string, string> = {
  northernillinois: "Northern Illinois",
};

const StandingsTable = ({ sport, entries, favoriteSchoolId }: StandingsTableProps) => {
  const { data: schools } = useMacSchools();
  const [, navigate] = useLocation();

  // A tap on a team opens its page with this sport selected.
  const openTeam = (schoolId: string) =>
    navigate(`/schools/${schoolId}?sport=${encodeURIComponent(sport)}`);

  // Handle loading state
  if (!schools) {
    return (
      <div className="gd-plain-card p-4 animate-pulse">
        <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
        <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
        <div className="h-4 bg-gray-200 rounded w-full"></div>
      </div>
    );
  }

  // Only schools that were MAC members in this sport for the season shown
  // belong in its table. Affiliates stay in their own sports, and a former
  // member remains visible in the historical season table where it played.
  const memberEntries = entries.filter((entry) =>
    isMacMemberForSport(
      entry.schoolId,
      sport,
      standingsMembershipDate(sport, entry.season),
    ),
  );

  const showTies = sport === 'soccer' || sport === 'wsoc' || sport === 'msoc';

  // Calculate column span for table headers
  const conferenceColSpan = showTies ? 4 : 3;
  const overallColSpan = showTies ? 4 : 3;

  // The MAC site publishes one conference table for every sport here; it does
  // not split wrestling or women's tennis into East/West divisions. Keep the
  // official order for teams with equal winning percentage and show shared
  // ranks (T1) for ties. Before conference play, no leader is shown.
  const processedEntries = rankStandings(memberEntries);

  if (processedEntries.length > 0 && processedEntries[0].rank === 0) {
    return (
      <div className="gd-plain-card p-4 text-sm text-muted-foreground">
        Conference play has not started yet. Standings will appear after the first conference contest.
      </div>
    );
  }

  const renderTeamRow = (entry: StandingsEntry) => {
    const school = schools.find(s => s.id === entry.schoolId) ?? (() => {
      const formerName = FORMER_SCHOOL_NAMES[entry.schoolId];
      if (!formerName) return undefined;
      return {
        id: entry.schoolId,
        name: formerName,
        shortName: formerName,
        mascot: "",
        primaryColor: "",
        secondaryColor: "",
        logoUrl:
          resolveExactTeamLogo(formerName) ?? resolveEspnTeamLogo(formerName) ?? undefined,
        affiliate: false,
      };
    })();
    if (!school) return null;

    const isFavorite = favoriteSchoolId === school.id;
    const rankLabel = (entry as ReturnType<typeof rankStandings>[number]).rankLabel ?? "";

    return (
      <tr
        key={entry.schoolId}
        className={isFavorite ? "is-favorite" : undefined}
        onClick={() => openTeam(entry.schoolId)}
        title={`Open ${school.name}`}
      >
        <td className="py-2 pl-1.5 pr-1">
          <div className="gd-team-cell">
            <span className="gd-rank">{rankLabel}</span>
            <LogoPlate
              size="xs"
              src={school.logoUrl}
              teamName={school.name}
              alt={`${school.name} logo`}
            />
            <div className="min-w-0">
              <span className="flex flex-wrap items-center gap-1">
                <span className="gd-team-name">{school.name}</span>
                {isFavorite && (
                  <span className="gd-team-tag">
                    <Star size={8} fill="currentColor" aria-hidden="true" />
                    Your team
                  </span>
                )}
              </span>
              {school.affiliate && <span className="gd-affiliate">Affiliate Member</span>}
            </div>
          </div>
        </td>
        {/* Conference Record */}
        <td className="num">
          {entry.conference.wins}
        </td>
        <td className="num">
          {entry.conference.losses}
        </td>
        {showTies && (
          <td className="num">
            {entry.conference.ties ?? 0}
          </td>
        )}
        <td className="num">
          {entry.conference.winningPercentage.toFixed(3).replace(/^0+/, '')}
        </td>
        {/* Overall Record */}
        <td className="num">
          {entry.overall.wins}
        </td>
        <td className="num">
          {entry.overall.losses}
        </td>
        {showTies && (
          <td className="num">
            {entry.overall.ties ?? 0}
          </td>
        )}
        <td className="num">
          {entry.overall.winningPercentage.toFixed(3).replace(/^0+/, '')}
        </td>
      </tr>
    );
  };

  return (
    <div className="gd-table-wrap">
      <div className="gd-table-scroll">
        <table className="gd-standings-table">
          <thead>
            <tr className="gd-head-row">
              <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-white">
                Team
              </th>
              <th colSpan={conferenceColSpan} className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">
                Conference
              </th>
              <th colSpan={overallColSpan} className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">
                Overall
              </th>
            </tr>
            <tr className="gd-head-row">
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-white"></th>
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">W</th>
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">L</th>
              {showTies && (
                <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">T</th>
              )}
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">PCT</th>
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">W</th>
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">L</th>
              {showTies && (
                <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">T</th>
              )}
              <th className="px-1 py-2 text-center text-xs font-medium uppercase tracking-wider text-white">PCT</th>
            </tr>
          </thead>
          <tbody>
            {processedEntries.map(entry => renderTeamRow(entry))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StandingsTable;
