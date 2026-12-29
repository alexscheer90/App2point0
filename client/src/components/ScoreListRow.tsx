import { Game } from "@shared/schema";
import SafeImage from "@/components/SafeImage";
import { Link } from "wouter";
import { format } from "date-fns";
import { ChevronRight, Star } from "lucide-react";
import { macSchools, nonMacSchools } from "../data/macSchools";
import { resolveExactTeamLogo, resolveEspnTeamLogo } from "../utils/teamLogo";
import { handleImageError } from "../utils/imageOptimizer";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { formatGamePeriod } from "../utils/gamePeriod";
import { getPossessionSide } from "../utils/footballPossession";
import PossessionFootball from "./PossessionFootball";
import { gameStatusLabel, isAbnormalStatus } from "../lib/liveMoments";
import { involvesFavorite } from "../lib/favoritePriority";

const SPORT_NAMES: Record<string, string> = {
  baseball: "Baseball",
  basketball: "Basketball",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  xc: "Cross Country",
  "cross-country": "Cross Country",
  crosscountry: "Cross Country",
  fhockey: "Field Hockey",
  "field-hockey": "Field Hockey",
  football: "Football",
  mgolf: "Men's Golf",
  wgolf: "Women's Golf",
  golf: "Golf",
  gym: "Gymnastics",
  gymnastics: "Gymnastics",
  wlax: "Lacrosse",
  mlax: "Men's Lacrosse",
  lacrosse: "Lacrosse",
  msoc: "Men's Soccer",
  msoccer: "Men's Soccer",
  wsoc: "Soccer",
  wsoccer: "Soccer",
  soccer: "Soccer",
  softball: "Softball",
  mswim: "Men's Swimming & Diving",
  wswim: "Women's Swimming & Diving",
  swimming: "Swimming & Diving",
  mten: "Men's Tennis",
  wten: "Women's Tennis",
  mtennis: "Men's Tennis",
  wtennis: "Women's Tennis",
  tennis: "Tennis",
  track: "Track & Field",
  wvball: "Volleyball",
  volleyball: "Volleyball",
  wrestling: "Wrestling",
};

/** Full sport name for a game, using the same words as the game cards. */
export function getSportDisplayName(game: Game): string {
  const raw = (game.sportId || game.sport || "").toLowerCase().trim();
  if (SPORT_NAMES[raw]) return SPORT_NAMES[raw];

  if (raw.includes("basketball")) {
    if (raw.includes("women") || raw.startsWith("w")) return "Women's Basketball";
    if (raw.includes("men") || raw.startsWith("m")) return "Men's Basketball";
    return "Basketball";
  }
  if (raw.includes("football")) return "Football";
  if (raw.includes("baseball")) return "Baseball";
  if (raw.includes("softball")) return "Softball";
  if (raw.includes("volleyball")) return "Volleyball";
  if (raw.includes("field") && raw.includes("hockey")) return "Field Hockey";
  if (raw.includes("wrestling")) return "Wrestling";
  if (raw.includes("gymnastics")) return "Gymnastics";
  if (raw.includes("lacrosse")) return "Lacrosse";
  if (raw.includes("soccer")) return "Soccer";
  if (raw.includes("swim")) return "Swimming & Diving";
  if (raw.includes("golf")) return "Golf";
  if (raw.includes("tennis")) return "Tennis";
  if (raw.includes("cross") || raw === "xc") return "Cross Country";
  if (raw.includes("track")) return "Track & Field";

  if (!raw) return "Sport";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

// Common short forms that must not appear in the UI. These are full school names,
// not nicknames, so the row never shows an abbreviation such as "UMass" or "USC".
const SCHOOL_NAME_ALIASES: Record<string, string> = {
  "miami (oh)": "Miami",
  "miami oh": "Miami",
  "miami university": "Miami",
  "umass": "Massachusetts",
  "umass amherst": "Massachusetts",
  "umass lowell": "Massachusetts Lowell",
  "iu indianapolis": "Indiana University Indianapolis",
  "iuindy": "Indiana University Indianapolis",
  "usc": "Southern California",
  "byu": "Brigham Young",
  "pitt": "Pittsburgh",
  "uic": "Illinois Chicago",
  "siue": "Southern Illinois Edwardsville",
};

function tidySchoolName(value: string): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return SCHOOL_NAME_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

const allSchools = [...macSchools, ...nonMacSchools];

interface TeamInfo {
  name: string;
  logo: string;
}

export function resolveGameTeam(game: Game, side: "away" | "home"): TeamInfo {
  const rawName = side === "away" ? game.awayTeamName ?? game.awayTeam : game.homeTeamName ?? game.homeTeam;
  const rawId = side === "away" ? game.awayTeamId : game.homeTeamId;
  const providerLogo = side === "away" ? game.awayTeamLogo : game.homeTeamLogo;
  const providerSchool = side === "away" ? game.awayTeamSchoolName : game.homeTeamSchoolName;

  const cleanedId = rawId?.replace(/^unknown-/, "").replace(/-/g, " ").trim();
  const fallbackName = rawName?.trim() || cleanedId || "Team TBD";
  const name = tidySchoolName(providerSchool?.trim() || fallbackName);

  const knownSchool = allSchools.find(
    (school) => school.name.toLowerCase() === name.toLowerCase(),
  );
  const logo =
    providerLogo ||
    knownSchool?.logoUrl ||
    resolveExactTeamLogo(name) ||
    resolveExactTeamLogo(rawName) ||
    resolveEspnTeamLogo(name) ||
    resolveEspnTeamLogo(rawName) ||
    "/ncaa-logo.png";

  return { name, logo };
}

interface ScoreListRowProps {
  game: Game;
  favoriteSchoolId?: string | null;
}

/**
 * One compact game row, styled after a school schedule list.
 * Each team has a small logo beside its full school name, with "at" before
 * the home team. Results show the score for each team on the right; the winner
 * is bold.
 */
export default function ScoreListRow({ game, favoriteSchoolId }: ScoreListRowProps) {
  const isFavoriteGame = involvesFavorite(game, favoriteSchoolId);
  const away = resolveGameTeam(game, "away");
  const home = resolveGameTeam(game, "home");
  const sportName = getSportDisplayName(game);
  const possession = getPossessionSide(game);
  const awayHasPossession = possession === "away";
  const homeHasPossession = possession === "home";
  const possessionTeam = awayHasPossession ? away.name : homeHasPossession ? home.name : "";

  const start = new Date(game.scheduledTime || game.startTime || "");
  const hasStart = Number.isFinite(start.getTime());
  const dateLabel = hasStart ? formatDate(start) : "";
  const timeLabel = hasStart ? format(start, "h:mm a") : "";

  const isLive = game.status === "live";
  const isFinal = game.status === "final";
  const abnormal = isAbnormalStatus(game.status);
  const showScores = isLive || isFinal;
  // A scheduled start time that has passed is not a result. Say so plainly
  // when the provider has not reported a verified status or score.
  const startPassedUnverified =
    game.status === "scheduled" && hasStart && start.getTime() < Date.now() - 30 * 60 * 1000;

  const awayScore = game.awayTeamScore ?? game.awayScore;
  const homeScore = game.homeTeamScore ?? game.homeScore;
  const hasBothScores = typeof awayScore === "number" && typeof homeScore === "number";
  const awayWon = isFinal && hasBothScores && awayScore > homeScore;
  const homeWon = isFinal && hasBothScores && homeScore > awayScore;

  let finalLabel = "Final";
  if (isFinal && game.periodDetail) {
    finalLabel = game.sport === "baseball" ? `Final/${game.periodDetail}` : `Final ${game.periodDetail}`;
  }

  const liveDetail =
    [
      formatGamePeriod(game),
      game.clock && game.clock !== "0:00" ? game.clock : "",
    ]
      .filter(Boolean)
      .join(META_SEPARATOR) || "In progress";

  const nonLiveStatus = abnormal
    ? gameStatusLabel(game.status, game.statusDetail)
    : startPassedUnverified
      ? "Start time passed · status not confirmed"
      : isFinal
        ? finalLabel
        : timeLabel;
  const statusLabel = isLive ? `Live ${liveDetail}` : nonLiveStatus;
  const metaLabel = isLive
    ? ["Live", dateLabel].filter(Boolean).join(META_SEPARATOR)
    : [dateLabel, nonLiveStatus].filter(Boolean).join(META_SEPARATOR);

  const scoreClass = (score: number | undefined, isWinner: boolean, isLoser: boolean) => {
    if (score === undefined) return "font-medium text-gray-300";
    if (isLive) return "font-bold text-macnavy";
    if (isWinner) return "font-bold text-macnavy";
    if (isLoser) return "font-normal text-gray-400";
    return "font-semibold text-gray-700";
  };

  const scoreSummary = showScores
    ? `, ${away.name} ${awayScore ?? "score unavailable"}, ${home.name} ${homeScore ?? "score unavailable"}`
    : "";
  const ariaLabel = `${isFavoriteGame ? "Your team. " : ""}${sportName}: ${away.name} at ${home.name}${scoreSummary}. ${statusLabel}${
    game.stale ? ", stale data" : ""
  }${possessionTeam ? `, ${possessionTeam} has possession` : ""}. Game details`;

  return (
    <Link
      href={`/games/${game.id}`}
      aria-label={ariaLabel}
      className={`block border-b border-gray-200 px-1 py-3.5 transition-colors hover:bg-gray-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macnavy/25 ${
        isFavoriteGame ? "border-l-2 border-l-macgreen pl-3" : ""
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-gray-500">
        {isLive ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
            <span className="shrink-0 font-bold uppercase tracking-wide text-macgreenDark">Live</span>
            <span className="truncate">{META_SEPARATOR}{liveDetail}</span>
          </span>
        ) : (
          <span className="truncate font-medium">{metaLabel}</span>
        )}
        <span className="flex shrink-0 items-center gap-2">
          {game.stale && (
            <span
              className="text-[11px] font-bold uppercase tracking-wide text-amber-700"
              title="The live feed did not answer. This is the last verified data."
            >
              Stale
            </span>
          )}
          <ChevronRight size={18} className="shrink-0 text-gray-400" aria-hidden="true" />
        </span>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-bold leading-5 text-macnavy">{sportName}</span>
          {isFavoriteGame && (
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-macgreenDark">
              <Star size={10} fill="currentColor" aria-hidden="true" />
              Your team
            </span>
          )}
        </div>

        <div className="mt-0.5 space-y-0.5 text-[15px] leading-5">
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 flex-1 items-start gap-1.5">
              <SafeImage
                src={away.logo}
                teamName={away.name}
                alt=""
                className="h-5 w-5 shrink-0 object-contain"
                loading="lazy"
              />
              <span
                className={`min-w-0 flex-1 ${
                  awayWon
                    ? "font-bold text-macnavy"
                    : homeWon
                      ? "font-medium text-gray-600"
                      : isLive
                        ? "font-semibold text-macnavy"
                        : "font-medium text-gray-800"
                }`}
              >
                {away.name}
                {awayHasPossession && (
                  <PossessionFootball className="ml-1 inline-block h-4 w-4 align-[-3px]" />
                )}
              </span>
            </span>
            {showScores && (
              <span className={`shrink-0 text-right text-xl font-bold leading-5 tabular-nums ${scoreClass(awayScore, awayWon, homeWon)}`}>
                {awayScore ?? "–"}
              </span>
            )}
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 flex-1 items-start gap-1.5">
              <span className="shrink-0 font-normal text-gray-400">at</span>
              <SafeImage
                src={home.logo}
                teamName={home.name}
                alt=""
                className="h-5 w-5 shrink-0 object-contain"
                loading="lazy"
              />
              <span
                className={`min-w-0 flex-1 ${
                  homeWon
                    ? "font-bold text-macnavy"
                    : awayWon
                      ? "font-medium text-gray-600"
                      : isLive
                        ? "font-semibold text-macnavy"
                        : "font-medium text-gray-800"
                }`}
              >
                {home.name}
                {homeHasPossession && (
                  <PossessionFootball className="ml-1 inline-block h-4 w-4 align-[-3px]" />
                )}
              </span>
            </span>
            {showScores && (
              <span className={`shrink-0 text-right text-xl font-bold leading-5 tabular-nums ${scoreClass(homeScore, homeWon, awayWon)}`}>
                {homeScore ?? "–"}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
