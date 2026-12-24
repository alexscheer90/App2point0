import { MAC_NAVY, MAC_GREEN, MAC_GRAY } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import { readableText } from "../lib/colorContrast";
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
      <div className="bg-white rounded-lg shadow-md overflow-hidden border border-gray-200 p-4 animate-pulse">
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
    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
    
    return (
      <tr 
        key={entry.schoolId} 
        className="hover:bg-gray-50 hover-lift cursor-pointer"
        onClick={() => openTeam(entry.schoolId)}
        title={`Open ${school.name}`}
        style={
          isFavorite
            ? { backgroundColor: `${MAC_GREEN}18`, borderLeft: `4px solid ${MAC_GREEN}` }
            : { borderLeft: `3px solid ${school.primaryColor}` }
        }
      >
        <td className="px-2 py-3">
          <div className="flex items-center">
            <span className="w-5 text-xs font-bold text-gray-400 mr-1 tabular-nums">{medal || rank}</span>
            {school.logoUrl ? (
              <div className="w-6 h-6 mr-2 flex-shrink-0 flex items-center justify-center">
                <SafeImage
                  src={school.logoUrl}
                  teamName={school.name}
                  alt={`${school.name} logo`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div 
                className="w-6 h-6 mr-2 flex-shrink-0 rounded-full flex items-center justify-center" 
                style={{ backgroundColor: school.primaryColor }}
              >
                <span
                  className="text-xs font-bold"
                  style={{ color: readableText(school.primaryColor, school.secondaryColor) }}
                >
                  {school.shortName.charAt(0)}
                </span>
              </div>
            )}
            <div className="flex min-w-0 flex-col">
              <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-gray-900">
                <span className="truncate">{school.name}</span>
                {isFavorite && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-green-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-macgreenDark">
                    <Star size={9} fill="currentColor" aria-hidden="true" />
                    Your team
                  </span>
                )}
              </span>
              {school.affiliate && (
                <span className="text-xs text-gray-500 italic">Affiliate Member</span>
              )}
            </div>
          </div>
        </td>
        {/* Conference Record */}
        <td className="px-1 py-3 text-center text-sm">
          {entry.conference.wins}
        </td>
        <td className="px-1 py-3 text-center text-sm">
          {entry.conference.losses}
        </td>
        {showTies && (
          <td className="px-1 py-3 text-center text-sm">
            {entry.conference.ties || 0}
          </td>
        )}
        <td className="px-1 py-3 text-center text-sm">
          {entry.conference.winningPercentage.toFixed(3).replace(/^0+/, '')}
        </td>
        {/* Overall Record */}
        <td className="px-1 py-3 text-center text-sm">
          {entry.overall.wins}
        </td>
        <td className="px-1 py-3 text-center text-sm">
          {entry.overall.losses}
        </td>
        {showTies && (
          <td className="px-1 py-3 text-center text-sm">
            {entry.overall.ties || 0}
          </td>
        )}
        <td className="px-1 py-3 text-center text-sm">
          {entry.overall.winningPercentage.toFixed(3).replace(/^0+/, '')}
        </td>
      </tr>
    );
  };
  
  // Render division header
  const renderDivisionHeader = (divisionName: string) => (
    <tr className="bg-gray-100">
      <td
        colSpan={totalColSpan}
        className="px-3 py-2 text-sm font-medium text-gray-700"
      >
        {divisionName} DIVISION
      </td>
    </tr>
  );
  
  return (
    <div className="bg-white rounded-lg shadow-md overflow-hidden border border-gray-200">
      <div className="w-full">
        <table className="w-full divide-y divide-gray-200">
          <thead>
            <tr style={{ backgroundColor: MAC_NAVY }}>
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
            <tr style={{ backgroundColor: MAC_NAVY }}>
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
          <tbody className="bg-white divide-y divide-gray-200">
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