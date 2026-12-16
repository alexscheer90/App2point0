import { Game } from "@shared/schema";
import { Link } from "wouter";
import { findSchoolByName } from "../utils/findSchoolByName";
import { MAC_NAVY } from "../theme/brand";
import { Badge } from "./ui/badge";
import { format } from "date-fns";
import { CalendarIcon, ChevronRight, Clock, Headphones, Tv2 } from "lucide-react";
import { getOptimizedImagePath, handleImageError } from "../utils/imageOptimizer";

// Type definition for team information
interface TeamInfo {
  name: string;
  mascot?: string;
}

// Helper function to convert team IDs to proper display names with mascots
function getTeamNameFromId(teamId: string | undefined, fallbackName?: string): TeamInfo {
  if (!teamId) return { name: fallbackName || "Unknown Team" };
  
  // Remove the "unknown-" prefix if it exists
  const cleanedTeamId = teamId.replace(/^unknown-/, '');
  
  // Convert teamId to proper team name and mascot
  const teamMap: Record<string, TeamInfo> = {
    // MAC Schools
    "akron": { name: "Akron", mascot: "Zips" },
    "ballstate": { name: "Ball State", mascot: "Cardinals" },
    "bowlinggreen": { name: "Bowling Green", mascot: "Falcons" },
    "buffalo": { name: "Buffalo", mascot: "Bulls" },
    "centralmichigan": { name: "Central Michigan", mascot: "Chippewas" },
    "easternmichigan": { name: "Eastern Michigan", mascot: "Eagles" },
    "kentstate": { name: "Kent State", mascot: "Golden Flashes" },
    "miami": { name: "Miami", mascot: "RedHawks" },
    "miamioh": { name: "Miami", mascot: "RedHawks" },
    "ohio": { name: "Ohio", mascot: "Bobcats" },
    "toledo": { name: "Toledo", mascot: "Rockets" },
    "westernmichigan": { name: "Western Michigan", mascot: "Broncos" },
    "sacramentostate": { name: "Sacramento State", mascot: "Hornets" },
    
    // Non-MAC schools
    "umass": { name: "Massachusetts", mascot: "Minutemen" },
    "massachusetts": { name: "Massachusetts", mascot: "Minutemen" },
    "bellarmine": { name: "Bellarmine", mascot: "Knights" },
    "notredame": { name: "Notre Dame", mascot: "Fighting Irish" },
    "michiganstate": { name: "Michigan State", mascot: "Spartans" },
    "michigan": { name: "Michigan", mascot: "Wolverines" },
    "ohiostate": { name: "Ohio State", mascot: "Buckeyes" },
    "ohio-state": { name: "Ohio State", mascot: "Buckeyes" },
    "valparaiso-beacons": { name: "Valparaiso", mascot: "Beacons" },
    "valparaiso": { name: "Valparaiso", mascot: "Beacons" },
    "northern-kentucky-university": { name: "Northern Kentucky", mascot: "Norse" },
    "northern-kentucky": { name: "Northern Kentucky", mascot: "Norse" },
    "mid-american-conference": { name: "MAC Championship", mascot: "Conference" },
    "notre-dame": { name: "Notre Dame", mascot: "Fighting Irish" },
  };
  
  // Try to find the team in our map
  if (teamMap[cleanedTeamId.toLowerCase()]) {
    return teamMap[cleanedTeamId.toLowerCase()];
  }
  
  // ESPN games can carry a made-up id for a non-MAC opponent. Use the name we
  // already have instead of rebuilding it from the id ("evansvillepurpleaces").
  if (fallbackName) {
    return { name: fallbackName };
  }

  // If not found, create a proper name from the ID
  const formattedName = cleanedTeamId
    .replace(/-/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());
  
  return { name: formattedName };
}

interface CompletedGameCardProps {
  game: Game;
  showType?: "list" | "card";
}

export default function CompletedGameCard({ game, showType = "card" }: CompletedGameCardProps) {
  // Get team names from IDs
  const homeTeamInfo = getTeamNameFromId(game.homeTeamId, game.homeTeamName ?? game.homeTeam);
  const awayTeamInfo = getTeamNameFromId(game.awayTeamId, game.awayTeamName ?? game.awayTeam);
  
  // Handle special cases before calling findSchoolByName
  let adjustedHomeName = homeTeamInfo.name;
  let adjustedAwayName = awayTeamInfo.name;
  
  // Special case handling for known problematic schools
  if (awayTeamInfo.name.includes("Valparaiso") || awayTeamInfo.name.toLowerCase().includes("valpo")) {
    adjustedAwayName = "Valparaiso";
  }
  
  if (awayTeamInfo.name.includes("Northern Kentucky") || awayTeamInfo.name.includes("NKU")) {
    adjustedAwayName = "Northern Kentucky";
  }
  
  // Find team data using the improved findSchoolByName function with adjusted names
  const homeTeam = findSchoolByName(adjustedHomeName);
  const awayTeam = findSchoolByName(adjustedAwayName);
  
  // Determine if the game is a rivalry
  const isRivalry = game.isRivalry;
  
  // Set default background color to MAC Navy
  const defaultBgColor = MAC_NAVY;
  
  // Determine background gradient based on team primary colors
  const homePrimaryColor = homeTeam?.primaryColor || defaultBgColor;
  const awayPrimaryColor = awayTeam?.primaryColor || defaultBgColor;
  
  // Get winner and loser for styling
  let winnerTeam = null;
  let loserTeam = null;
  let homeWinner = false;
  let awayWinner = false;
  
  // Scores can be genuinely unknown (the schedule feed has none), so accept either
  // field name and never invent a 0.
  const homeScore = game.homeScore ?? game.homeTeamScore;
  const awayScore = game.awayScore ?? game.awayTeamScore;

  // Only determine winner/loser if we have scores
  if (homeScore !== undefined && awayScore !== undefined) {
    if (homeScore > awayScore) {
      winnerTeam = homeTeam;
      loserTeam = awayTeam;
      homeWinner = true;
    } else if (awayScore > homeScore) {
      winnerTeam = awayTeam;
      loserTeam = homeTeam;
      awayWinner = true;
    }
  }
  
  // Define the background gradient that emphasizes the winner
  let gradientStyle;
  if (winnerTeam && loserTeam) {
    // If we have a winner, make their color more prominent
    const winnerColor = winnerTeam?.primaryColor || defaultBgColor;
    const loserColor = loserTeam?.primaryColor || defaultBgColor;
    gradientStyle = {
      background: `linear-gradient(125deg, ${homeWinner ? winnerColor : loserColor} 0%, ${awayWinner ? winnerColor : loserColor} 100%)`,
    };
  } else {
    // Otherwise use both team colors equally
    gradientStyle = {
      background: `linear-gradient(125deg, ${homePrimaryColor} 0%, ${awayPrimaryColor} 100%)`,
    };
  }
  
  // Format date safely
  let formattedDate = "TBD";
  let formattedTime = "";
  if (game.date) {
    const gameDate = new Date(game.date);
    formattedDate = format(gameDate, "MMM d, yyyy");
    formattedTime = format(gameDate, "h:mm a");
  } else if (game.startTime) {
    // Fall back to startTime if date is not available
    const gameDate = new Date(game.startTime);
    formattedDate = format(gameDate, "MMM d, yyyy");
    formattedTime = format(gameDate, "h:mm a");
  }
  
  // Format game result text
  let resultText = "Final";
  if (game.periodDetail && game.sport === "baseball") {
    resultText = `Final/${game.periodDetail}`;
  } else if (game.periodDetail) {
    resultText = `Final ${game.periodDetail}`;
  }
  
  // Get sport color based on type
  const getSportBadgeStyle = (): { backgroundColor: string, textColor: string } => {
    // Default to purple if sport is unknown
    if (!game.sport && !game.sportId) {
      return { backgroundColor: "#6E44FF", textColor: "#FFFFFF" };
    }
    
    // Use sportId first, then fall back to sport name
    const sportIdentifier = game.sportId || game.sport || "";
    const normalizedId = sportIdentifier.toLowerCase().trim();
    
    // Football - Amber
    if (normalizedId === 'football' || normalizedId.includes('football')) {
      return { backgroundColor: "#F59E0B", textColor: "#FFFFFF" };
    }
    
    // Men's Basketball - Orange
    if (normalizedId === 'mbball' || normalizedId === 'm-basketball' || 
        (normalizedId.includes('basketball') && normalizedId.includes('men'))) {
      return { backgroundColor: "#EA580C", textColor: "#FFFFFF" };
    }
    
    // Women's Basketball - Hot Pink
    if (normalizedId === 'wbball' || normalizedId === 'w-basketball' || 
        (normalizedId.includes('basketball') && normalizedId.includes('women'))) {
      return { backgroundColor: "#DB2777", textColor: "#FFFFFF" };
    }
    
    // Basketball (no gender specified)
    if (normalizedId === 'basketball' || normalizedId.includes('basketball')) {
      return { backgroundColor: "#BE123C", textColor: "#FFFFFF" };
    }
    
    // Baseball - Forest Green
    if (normalizedId === 'baseball' || normalizedId.includes('baseball')) {
      return { backgroundColor: "#047857", textColor: "#FFFFFF" };
    }
    
    // Softball - Yellow/Gold
    if (normalizedId === 'softball' || normalizedId.includes('softball')) {
      return { backgroundColor: "#EAB308", textColor: "#FFFFFF" };
    }
    
    // Volleyball - Lavender/Purple
    if (normalizedId === 'volleyball' || normalizedId.includes('volleyball')) {
      return { backgroundColor: "#7E22CE", textColor: "#FFFFFF" };
    }
    
    // Men's Soccer - Emerald Green (darker)
    if (normalizedId === 'msoccer' || normalizedId === 'm-soccer' || 
        (normalizedId.includes('soccer') && normalizedId.includes('men'))) {
      return { backgroundColor: "#059669", textColor: "#FFFFFF" };
    }
    
    // Women's Soccer - Teal (lighter)
    if (normalizedId === 'wsoccer' || normalizedId === 'w-soccer' || 
        (normalizedId.includes('soccer') && normalizedId.includes('women')) ||
        normalizedId === 'soccer') { // Default women's soccer in MAC
      return { backgroundColor: "#0D9488", textColor: "#FFFFFF" };
    }
    
    // Hockey/Field Hockey - Blue
    if (normalizedId === 'fhockey' || normalizedId.includes('hockey')) {
      return { backgroundColor: "#2563EB", textColor: "#FFFFFF" };
    }
    
    // Swimming & Diving - Sky Blue
    if (normalizedId === 'swimming' || 
        normalizedId === 'mswim' || 
        normalizedId === 'wswim' || 
        normalizedId.includes('swim')) {
      return { backgroundColor: "#0EA5E9", textColor: "#FFFFFF" };
    }
    
    // Golf - Teal
    if (normalizedId === 'golf' || 
        normalizedId === 'mgolf' || 
        normalizedId === 'wgolf' || 
        normalizedId.includes('golf')) {
      return { backgroundColor: "#14B8A6", textColor: "#FFFFFF" };
    }
    
    // Tennis - Cyan
    if (normalizedId === 'tennis' || 
        normalizedId === 'mtennis' || 
        normalizedId === 'wtennis' || 
        normalizedId.includes('tennis')) {
      return { backgroundColor: "#06B6D4", textColor: "#FFFFFF" };
    }
    
    // Gymnastics - Rose
    if (normalizedId === 'gymnastics' || normalizedId.includes('gymnastics')) {
      return { backgroundColor: "#E11D48", textColor: "#FFFFFF" };
    }
    
    // Women's Lacrosse - Violet
    if (normalizedId === 'wlacrosse' || normalizedId === 'lacrosse' || normalizedId.includes('lacrosse')) {
      return { backgroundColor: "#8B5CF6", textColor: "#FFFFFF" };
    }
    
    // Cross Country / Track & Field - Amber
    if (normalizedId === 'xc' || normalizedId.includes('cross') || 
        normalizedId === 'track' || normalizedId.includes('track')) {
      return { backgroundColor: "#D97706", textColor: "#FFFFFF" };
    }
    
    // Wrestling - Stone
    if (normalizedId === 'wrestling' || normalizedId.includes('wrestling')) {
      return { backgroundColor: "#78716C", textColor: "#FFFFFF" };
    }
    
    // Default purple for unknown sports
    return { backgroundColor: "#6E44FF", textColor: "#FFFFFF" };
  }
  
  // Format sport name with proper capitalization and gender
  const getSportDisplayName = (): string => {
    // Use sportId first for more accurate naming, then fall back to sport name
    const sportIdentifier = game.sportId || game.sport || "";
    const normalizedId = sportIdentifier.toLowerCase().trim();
    
    // Men's Basketball
    if (normalizedId === 'mbball' || (normalizedId.includes('basketball') && normalizedId.includes('men'))) {
      return "Men's Basketball";
    }
    
    // Women's Basketball
    if (normalizedId === 'wbball' || (normalizedId.includes('basketball') && normalizedId.includes('women'))) {
      return "Women's Basketball";
    }
    
    // Soccer (only women's soccer in the MAC, so no gender label)
    if (normalizedId === 'msoccer' || (normalizedId.includes('soccer') && normalizedId.includes('men'))) {
      return "Soccer";
    }
    
    // Soccer (only women's soccer in the MAC, so no gender label)
    if (normalizedId === 'wsoccer' || (normalizedId.includes('soccer') && normalizedId.includes('women')) || normalizedId === 'soccer') {
      return "Soccer";
    }
    
    // Men's Swimming
    if (normalizedId === 'mswim' || (normalizedId.includes('swim') && normalizedId.includes('men'))) {
      return "Men's Swimming";
    }
    
    // Women's Swimming
    if (normalizedId === 'wswim' || (normalizedId.includes('swim') && normalizedId.includes('women'))) {
      return "Women's Swimming";
    }
    
    // Men's Tennis
    if (normalizedId === 'mtennis' || normalizedId === 'mten' || (normalizedId.includes('tennis') && normalizedId.includes('men'))) {
      return "Men's Tennis";
    }
    
    // Women's Tennis
    if (normalizedId === 'wtennis' || normalizedId === 'wten' || (normalizedId.includes('tennis') && normalizedId.includes('women'))) {
      return "Women's Tennis";
    }
    
    // Direct detection of Men's Golf from sportId
    if (normalizedId === 'mgolf') {
      return "Men's Golf";
    }
    
    // Direct detection of Women's Golf from sportId
    if (normalizedId === 'wgolf') {
      return "Women's Golf";
    }
    
    // Fallback detection for Men's Golf from context
    if ((normalizedId.includes('golf') && normalizedId.includes('men')) ||
        (normalizedId.includes('golf') && 
         (game.homeTeamId?.toLowerCase().includes('men') || 
          game.awayTeamId?.toLowerCase().includes('men') ||
          game.homeTeamName?.toLowerCase().includes('men') || 
          game.awayTeamName?.toLowerCase().includes('men')))) {
      return "Men's Golf";
    }
    
    // Fallback detection for Women's Golf from context
    if ((normalizedId.includes('golf') && normalizedId.includes('women')) ||
        (normalizedId.includes('golf') && 
         (game.homeTeamId?.toLowerCase().includes('women') || 
          game.awayTeamId?.toLowerCase().includes('women') ||
          game.homeTeamName?.toLowerCase().includes('women') || 
          game.awayTeamName?.toLowerCase().includes('women')))) {
      return "Women's Golf";
    }
    
    // For generic "golf" sportId with MAC Championship, we need to check other context
    if (normalizedId === 'golf' && 
        (game.homeTeamName?.includes('MAC Championship') || 
         game.awayTeamName?.includes('MAC Championship') ||
         game.homeTeamId?.includes('mid-american-conference') || 
         game.awayTeamId?.includes('mid-american-conference'))) {
         
      // Only use date-based detection as a last resort
      const gameDate = new Date(game.startTime || game.date || "");
      const month = gameDate.getMonth(); // 0-based (April = 3)
      const day = gameDate.getDate();
      
      // This season-specific logic can be adjusted yearly
      // For 2025, assume April 15-22 is women's, April 23-May 5 is men's
      if (month === 3) { // April
        if (day <= 22) {
          return "Women's Golf";
        } else {
          return "Men's Golf";
        }
      } else if (month === 4 && day <= 5) { // May 1-5
        return "Men's Golf";
      }
      
      // If we can't determine by date, just use "Golf" as generic
      return "Golf";
    }
    
    // Lacrosse (only women's in MAC)
    if (normalizedId === 'wlacrosse' || normalizedId === 'lacrosse' || normalizedId.includes('lacrosse')) {
      return "Lacrosse";
    }
    
    // Field Hockey (only women's in MAC)
    if (normalizedId === 'fhockey' || normalizedId.includes('field') && normalizedId.includes('hockey')) {
      return "Field Hockey";
    }
    
    // Wrestling has one version in the MAC, so its id must stay whole.
    // Stripping the leading "w" turned it into "Restling".
    if (normalizedId === 'wrestling') {
      return "Wrestling";
    }

    // For other sports, capitalize the name
    if (game.sport) {
      return game.sport.charAt(0).toUpperCase() + game.sport.slice(1).toLowerCase();
    }
    
    // If we have a sportId but no mapping, try to format it nicely. Only a real
    // gender prefix is removed, so a word that starts with m or w keeps it.
    if (game.sportId) {
      const cleanedId = game.sportId.replace(
        /^[mw]-?(?=(basketball|bball|soccer|soc|tennis|ten|golf|swim|swimming|track|cc|xc|volleyball|vball|lacrosse|lax))/i,
        '',
      );
      return cleanedId.charAt(0).toUpperCase() + cleanedId.slice(1).toLowerCase();
    }
    
    return "Sport";
  }
  
  const sportName = getSportDisplayName();
  const sportStyle = getSportBadgeStyle();

  // Short sport tags for the compact card badge. The full name stays in the
  // tooltip and the screen-reader label.
  const getSportAbbreviation = (): string => {
    const normalizedName = sportName.toLowerCase();

    if (normalizedName.includes("basketball")) {
      if (normalizedName.includes("women")) return "WBB";
      if (normalizedName.includes("men")) return "MBB";
      return "BB";
    }
    if (normalizedName.includes("football")) return "FB";
    if (normalizedName.includes("baseball")) return "BASE";
    if (normalizedName.includes("softball")) return "SB";
    if (normalizedName.includes("volleyball")) return "VB";
    if (normalizedName.includes("field hockey")) return "FH";
    if (normalizedName.includes("wrestling")) return "WREST";
    if (normalizedName.includes("swimming")) return "SWIM";
    if (normalizedName.includes("cross country")) return "XC";
    if (normalizedName.includes("track")) return "TF";
    if (normalizedName.includes("lacrosse")) return "LAX";
    if (normalizedName.includes("gymnastics")) return "GYM";
    if (normalizedName.includes("soccer")) return "SOC";
    if (normalizedName.includes("golf")) return "GOLF";
    if (normalizedName.includes("tennis")) return "TEN";
    return sportName.toUpperCase();
  };
  const sportAbbreviation = getSportAbbreviation();
  
  return (
    <Link href={`/games/${game.id}`}>
      <div className={`relative mb-4 overflow-hidden text-white rounded-xl cursor-pointer transition-transform duration-200 hover:scale-102 ${
        isRivalry ? "ring-2 ring-yellow-400" : ""
      } ${showType === "card" ? "min-h-48" : "min-h-28"}`}>
        {/* Background gradient */}
        <div className="absolute inset-0" style={gradientStyle}></div>
        
        {/* Overlay for better text visibility */}
        <div className="absolute inset-0 bg-black/30"></div>
        
        {/* Rivalry indicator */}
        {isRivalry && (
          <div className="absolute top-0 left-0 z-10 flex items-center px-2 py-1 text-xs font-bold text-black bg-yellow-400 rounded-br-md">
            RIVALRY GAME
          </div>
        )}
        
        {/* Content container */}
        <div className="relative z-10 flex flex-col h-full p-3">
          {/* Game header */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2 text-xs text-white/80">
            <Badge variant="outline" className="border-white/30 text-white">
              {resultText}
            </Badge>
            <div className="flex items-center">
              <CalendarIcon size={12} className="mr-1" />
              {formattedDate}
            </div>
            
            {/* Time badge if available */}
            {formattedTime && (
              <div className="flex items-center ml-1">
                <Clock size={10} className="mr-1" />
                <span className="text-xs">{formattedTime}</span>
              </div>
            )}

            {/* The sport tag sits in the header flow, so it cannot cover the
                date or time when the row is tight. */}
            <span
              className="ml-auto inline-flex shrink-0 items-center rounded-full px-2 py-1 text-[11px] font-semibold tracking-wide shadow-sm"
              style={{ backgroundColor: sportStyle.backgroundColor, color: sportStyle.textColor }}
              title={sportName}
              aria-label={`Sport: ${sportName}`}
            >
              {sportAbbreviation}
            </span>
          </div>
          
          {/* Team display */}
          <div className="flex flex-col flex-grow justify-center">
            {/* Away team */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center min-w-0">
                <div className="w-12 h-12 mr-3 shrink-0 overflow-hidden bg-white rounded-full shadow-md">
                  <img 
                    src={
                      game.awayTeamLogo ||
                      awayTeam?.logoUrl || 
                      getOptimizedImagePath(awayTeamInfo.name, false)
                    } 
                    alt={awayTeamInfo.name} 
                    className={`object-contain w-full h-full p-1 ${awayWinner ? 'ring-2 ring-yellow-400' : ''}`}
                    onError={handleImageError}
                    loading="lazy"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-gray-300 truncate">{awayTeamInfo.mascot || ''}</div>
                  <div className={`text-xl font-bold truncate ${awayWinner ? 'text-yellow-400' : ''}`}>{awayTeamInfo.name}</div>
                </div>
              </div>
              <div className={`text-3xl font-bold mr-2 shrink-0 ${awayWinner ? 'text-yellow-400' : ''}`}>
                {awayScore ?? "–"}
              </div>
            </div>
            
            {/* Home team */}
            <div className="flex items-center justify-between">
              <div className="flex items-center min-w-0">
                <div className="w-12 h-12 mr-3 shrink-0 overflow-hidden bg-white rounded-full shadow-md">
                  <img 
                    src={
                      game.homeTeamLogo ||
                      homeTeam?.logoUrl || 
                      getOptimizedImagePath(homeTeamInfo.name, false)
                    } 
                    alt={homeTeamInfo.name} 
                    className={`object-contain w-full h-full p-1 ${homeWinner ? 'ring-2 ring-yellow-400' : ''}`}
                    onError={handleImageError}
                    loading="lazy"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-gray-300 truncate">{homeTeamInfo.mascot || ''}</div>
                  <div className={`text-xl font-bold truncate ${homeWinner ? 'text-yellow-400' : ''}`}>{homeTeamInfo.name}</div>
                </div>
              </div>
              <div className={`text-3xl font-bold mr-2 shrink-0 ${homeWinner ? 'text-yellow-400' : ''}`}>
                {homeScore ?? "–"}
              </div>
            </div>
          </div>
          
          {/* Opens the full game screen. */}
          <div className="mt-2 flex items-center justify-end gap-1 text-xs font-medium text-white/90">
            <span>Game Details</span>
            <ChevronRight size={16} className="text-white/70" aria-hidden="true" />
          </div>
        </div>
      </div>
    </Link>
  );
}