import LogoPlate from "@/components/LogoPlate";
import { useLocation } from "wouter";
import { Star } from "lucide-react";
import { StandingsEntry } from "@shared/schema";
import { isMacMemberForSport } from "@shared/conferenceMembership";
import { useMacSchools } from "../hooks/useSchool";

// MAC colors

interface StandingsTableProps {
  sport: string;
  entries: StandingsEntry[];
  favoriteSchoolId?: string | null;
}

// Extend StandingsEntry to include division information for wrestling
interface ExtendedStandingsEntry extends StandingsEntry {
  division?: 'East' | 'West';
}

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
  
  // Only schools that are MAC members in this sport belong in its table. This
  // keeps an affiliate out of sports it does not compete in.
  const memberEntries = entries.filter((entry) => isMacMemberForSport(entry.schoolId, sport));
  
  // Check if this sport shows ties (soccer)
  const showTies = sport === 'soccer' || sport === 'wsoc' || sport === 'msoc';
  
  // Check if this is a sport with East/West divisions
  const hasEastWestDivision = sport === 'wrestling' || sport === 'wten';

  // Calculate column span for table headers
  const conferenceColSpan = showTies ? 4 : 3;
  const overallColSpan = showTies ? 4 : 3;
  const totalColSpan = 1 + conferenceColSpan + overallColSpan;
  
  // Process entries based on sport
  let processedEntries: ExtendedStandingsEntry[] = [...memberEntries] as ExtendedStandingsEntry[];
  
  if (hasEastWestDivision) {
    // Define division schools based on sport
    let eastSchools: string[] = [];
    let westSchools: string[] = [];
    
    if (sport === 'wrestling') {
      // Wrestling division schools
      eastSchools = ['lockhaven', 'georgemason', 'rider', 'edinboro', 'clevelandstate', 'clarion', 'bloomsburg'];
      westSchools = ['centralmichigan', 'ohio', 'siuedwardsville', 'buffalo', 'kentstate'];
    } else if (sport === 'wten') {
      // Women's Tennis division schools
      eastSchools = ['buffalo', 'ballstate', 'toledo', 'miamioh'];
      westSchools = ['westernmichigan', 'bowlinggreen', 'easternmichigan'];
    }
    
    // First check if division information is already in the entries
    const hasDivisionData = processedEntries.some(entry => entry.division !== undefined);
    
    if (!hasDivisionData) {
      // If division data is not available in the entries, set it based on school lists
      processedEntries = processedEntries.map(entry => {
        if (eastSchools.includes(entry.schoolId)) {
          return { ...entry, division: 'East' as const };
        } else if (westSchools.includes(entry.schoolId)) {
          return { ...entry, division: 'West' as const };
        }
        return entry;
      });
    }
    
    // Sort entries within each division by winning percentage
    const eastEntries = processedEntries
      .filter(entry => entry.division === 'East')
      .sort((a, b) => b.conference.winningPercentage - a.conference.winningPercentage);
    
    const westEntries = processedEntries
      .filter(entry => entry.division === 'West')
      .sort((a, b) => b.conference.winningPercentage - a.conference.winningPercentage);
    
    // Other entries that don't have a division
    const otherEntries = processedEntries
      .filter(entry => !entry.division)
      .sort((a, b) => b.conference.winningPercentage - a.conference.winningPercentage);
    
    // Combine entries in division order
    processedEntries = [...eastEntries, ...westEntries, ...otherEntries];
  } else {
    // For other sports, just sort by winning percentage
    processedEntries.sort((a, b) => b.conference.winningPercentage - a.conference.winningPercentage);
  }
  
  // Render team row
  const renderTeamRow = (entry: ExtendedStandingsEntry) => {
    const school = schools.find(s => s.id === entry.schoolId);
    if (!school) return null;
    
    const isFavorite = favoriteSchoolId === school.id;
    const rank = processedEntries.indexOf(entry) + 1;

    return (
      <tr
        key={entry.schoolId}
        className={isFavorite ? "is-favorite" : undefined}
        onClick={() => openTeam(entry.schoolId)}
        title={`Open ${school.name}`}
      >
        <td className="py-2 pl-1.5 pr-1">
          <div className="gd-team-cell">
            <span className="gd-rank">{rank}</span>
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
            {entry.conference.ties || 0}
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
            {entry.overall.ties || 0}
          </td>
        )}
        <td className="num">
          {entry.overall.winningPercentage.toFixed(3).replace(/^0+/, '')}
        </td>
      </tr>
    );
  };
  
  // Render division header
  const renderDivisionHeader = (divisionName: string) => (
    <tr className="gd-division-row">
      <td colSpan={totalColSpan}>{divisionName} Division</td>
    </tr>
  );
  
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
            {hasEastWestDivision ? (
              <>
                {/* East Division */}
                {renderDivisionHeader('EAST')}
                {processedEntries
                  .filter(entry => entry.division === 'East')
                  .map(entry => renderTeamRow(entry))}
                
                {/* West Division */}
                {renderDivisionHeader('WEST')}
                {processedEntries
                  .filter(entry => entry.division === 'West')
                  .map(entry => renderTeamRow(entry))}
                
                {/* Other entries (if any) */}
                {processedEntries
                  .filter(entry => !entry.division)
                  .length > 0 && (
                    <>
                      {renderDivisionHeader('OTHER')}
                      {processedEntries
                        .filter(entry => !entry.division)
                        .map(entry => renderTeamRow(entry))}
                    </>
                  )}
              </>
            ) : (
              // Regular standings without divisions
              processedEntries.map(entry => renderTeamRow(entry))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StandingsTable;