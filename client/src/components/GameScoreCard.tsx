import { MAC_NAVY } from "../theme/brand";
import { Game } from "@shared/schema";
import { Link } from "wouter";
import { findSchoolByName } from "../utils/findSchoolByName";
import { Badge } from "./ui/badge";
import { format } from "date-fns";
import { CalendarIcon, ChevronRight, Clock, Play } from "lucide-react";
import { getOptimizedImagePath, handleImageError } from "../utils/imageOptimizer";
import { formatGamePeriod } from "../utils/gamePeriod";

interface GameScoreCardProps {
  game: Game;
  isLive?: boolean;
  showType?: "list" | "card";
}

export default function GameScoreCard({ game, isLive = false, showType = "card" }: GameScoreCardProps) {
  // The calendar importer sets homeTeamName/awayTeamName; the ESPN path sets
  // homeTeam/awayTeam. Accept either so score cards stop rendering blank sides.
  const awayTeamLabel = game.awayTeamName ?? game.awayTeam;
  const homeTeamLabel = game.homeTeamName ?? game.homeTeam;

  // Handle special cases before calling findSchoolByName
  let adjustedHomeName = homeTeamLabel;
  let adjustedAwayName = awayTeamLabel;
  
  // Special case handling for known problematic schools
  if (game.awayTeam && (
      game.awayTeam.includes("Valparaiso") || 
      game.awayTeam.toLowerCase().includes("valpo") ||
      game.awayTeam.includes("Beacons")
  )) {
    adjustedAwayName = "Valparaiso";
  }
  
  if (game.awayTeam && (
      game.awayTeam.includes("Northern Kentucky") || 
      game.awayTeam.includes("NKU") ||
      game.awayTeam.includes("Norse")
  )) {
    adjustedAwayName = "Northern Kentucky";
  }
  
  if (game.homeTeam && (
      game.homeTeam.includes("Valparaiso") || 
      game.homeTeam.toLowerCase().includes("valpo") ||
      game.homeTeam.includes("Beacons")
  )) {
    adjustedHomeName = "Valparaiso";
  }
  
  if (game.homeTeam && (
      game.homeTeam.includes("Northern Kentucky") || 
      game.homeTeam.includes("NKU") ||
      game.homeTeam.includes("Norse")
  )) {
    adjustedHomeName = "Northern Kentucky";
  }
  
  // Find team data using the improved findSchoolByName function with adjusted names
  const homeTeam = findSchoolByName(adjustedHomeName);
  const awayTeam = findSchoolByName(adjustedAwayName);
  
  // Determine if the game is a rivalry based on both teams having logoUrls
  // and both being in the MAC conference
  const isRivalry = game.isRivalry;
  
  // Set default background color to MAC Navy
  const defaultBgColor = MAC_NAVY;
  
  // Determine background gradient based on team primary colors
  const homePrimaryColor = homeTeam?.primaryColor || defaultBgColor;
  const awayPrimaryColor = awayTeam?.primaryColor || defaultBgColor;
  
  // Generate a gradient background
  const gradientStyle = {
    background: `linear-gradient(125deg, ${homePrimaryColor} 0%, ${awayPrimaryColor} 100%)`,
  };
  
  // Badge styling by data source. The old code did `sourceColor.replace('bg-', '')`
  // and put "blue-500" into a style attribute, which is not a colour, so the badge
  // rendered with no background at all.
  const sourceStyles: Record<string, { className: string; label: string }> = {
    sidearm: { className: "bg-green-500", label: "Official School Stats" },
    espn: { className: "bg-purple-500", label: "ESPN Data" },
    ncaa: { className: "bg-blue-600", label: "NCAA Data" },
  };
  const sourceBadge =
    sourceStyles[game.dataSource ?? ""] ?? {
      className: "bg-blue-500",
      label: "Smart Data Sourcing",
    };
  
  // Format date and time safely
  let formattedDate = "TBD";
  let formattedTime = "TBD";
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
  
  // The live period in the words the sport uses ("3rd Quarter", "2nd Half",
  // "Top 7th"), then the clock when the sport is timed.
  const periodLabel = game.status === "live" ? formatGamePeriod(game) : "";
  const clockLabel =
    game.status === "live" && game.clock && game.clock !== "0:00" ? game.clock : "";
  const gameSituation = [periodLabel, clockLabel].filter(Boolean).join(" · ");
  
  return (
    <Link href={`/games/${game.id}`}>
      <div className={`relative mb-4 overflow-hidden text-white rounded-xl cursor-pointer transition-transform duration-200 hover:scale-102 ${
        isRivalry ? "ring-2 ring-yellow-400" : ""
      } ${showType === "card" ? "min-h-56" : "min-h-28"}`}>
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
        
        {/* Data source badge */}
        <div className={`absolute top-0 right-0 z-10 px-2 py-1 text-xs font-medium text-white rounded-bl-md ${sourceBadge.className}`}>
          {sourceBadge.label}
        </div>
        
        {/* Content container */}
        <div className="relative z-10 flex flex-col h-full p-3">
          {/* Game header */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2 text-xs text-white/80">
            {game.status === "live" ? (
              <>
                <Badge variant="destructive" className="bg-red-600 animate-pulse">LIVE</Badge>
                <div className="flex items-center min-w-0">
                  <Play size={12} className="mr-1 shrink-0" />
                  <span className="truncate">{gameSituation || "In progress"}</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center">
                  <CalendarIcon size={12} className="mr-1" />
                  {formattedDate}
                </div>
                <div className="flex items-center">
                  <Clock size={12} className="mr-1" />
                  {formattedTime}
                </div>
              </>
            )}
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
                      getOptimizedImagePath(awayTeamLabel || "", false)
                    } 
                    alt={awayTeamLabel ?? "Away team"} 
                    className="object-contain w-full h-full p-1"
                    onError={handleImageError}
                    loading="lazy"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xl font-bold truncate">{awayTeam?.name ?? awayTeamLabel}</div>
                </div>
              </div>
              <div className="text-3xl font-bold mr-2 shrink-0">
                {game.awayScore ?? game.awayTeamScore ?? "–"}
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
                      getOptimizedImagePath(homeTeamLabel || "", false)
                    } 
                    alt={homeTeamLabel ?? "Home team"} 
                    className="object-contain w-full h-full p-1"
                    onError={handleImageError}
                    loading="lazy"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xl font-bold truncate">{homeTeam?.name ?? homeTeamLabel}</div>
                </div>
              </div>
              <div className="text-3xl font-bold mr-2 shrink-0">
                {game.homeScore ?? game.homeTeamScore ?? "–"}
              </div>
            </div>
          </div>
          
          {/* View details chevron */}
          <div className="flex justify-end mt-2">
            <ChevronRight className="text-white/70" />
          </div>
        </div>
      </div>
    </Link>
  );
}

