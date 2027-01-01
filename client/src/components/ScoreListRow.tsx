import { Game } from "@shared/schema";
import LogoPlate from "@/components/LogoPlate";
import { Link } from "wouter";
import { format } from "date-fns";
import { ChevronRight, Star } from "lucide-react";
import { macSchools, nonMacSchools, ncaaLogoUrl } from "../data/macSchools";
import { sportIcon } from "../data/sportIcons";
import { resolveExactTeamLogo, resolveEspnTeamLogo } from "../utils/teamLogo";
import { handleImageError } from "../utils/imageOptimizer";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import { formatGamePeriod } from "../utils/gamePeriod";
import { getPossessionSide } from "../utils/footballPossession";
import PossessionFootball from "./PossessionFootball";
import { gameStatusLabel, isAbnormalStatus } from "../lib/liveMoments";
import { involvesFavorite } from "../lib/favoritePriority";
import { followLiveEligibility } from "../lib/liveActivities";
import FollowLiveButton from "./FollowLiveButton";
import { cn } from "@/lib/utils";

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
  "iu wesleyan": "Indiana Wesleyan",
};

function tidySchoolName(value: string): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return SCHOOL_NAME_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

const allSchools = [...macSchools, ...nonMacSchools];

interface TeamInfo {
  name: string;
  logo: string;
  /** Set instead of a logo when the entry is an event, not a school. */
  icon?: string;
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
  // A school record can hold the generic NCAA image as a placeholder. Do not
  // stop there: try the local logo library and the ESPN list for a real logo.
  const knownLogo =
    knownSchool?.logoUrl && knownSchool.logoUrl !== ncaaLogoUrl
      ? knownSchool.logoUrl
      : undefined;
  const logo =
    providerLogo ||
    knownLogo ||
    resolveExactTeamLogo(name) ||
    resolveExactTeamLogo(rawName) ||
    resolveEspnTeamLogo(name) ||
    resolveEspnTeamLogo(rawName);

  // A tournament or meet name has no school logo. Show the sport icon instead
  // of the generic NCAA image, so an event does not look like a missing logo.
  if (!logo) {
    return {
      name,
      logo: "",
      icon: sportIcon((game.sportId || game.sport || "").toLowerCase()),
    };
  }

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
  const liveDelayed = isLive && Boolean(game.stale);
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
  const statusLabel = isLive
    ? liveDelayed
      ? "Delayed score"
      : `Live ${liveDetail}`
    : nonLiveStatus;
  const metaLabel = isLive
    ? [liveDelayed ? "Delayed" : "Live", dateLabel].filter(Boolean).join(META_SEPARATOR)
    : [dateLabel, nonLiveStatus].filter(Boolean).join(META_SEPARATOR);

  const scoreClass = (score: number | undefined, isLoser: boolean) =>
    cn(
      "gd-score-num",
      isLive && !liveDelayed && "is-live",
      (score === undefined || (isFinal && isLoser)) && "is-loser",
    );

  const scoreSummary = showScores
    ? `, ${away.name} ${awayScore ?? "score unavailable"}, ${home.name} ${homeScore ?? "score unavailable"}`
    : "";
  const ariaLabel = `${isFavoriteGame ? "Your team. " : ""}${sportName}: ${away.name} at ${home.name}${scoreSummary}. ${statusLabel}${
    liveDelayed ? ", delayed score" : ""
  }${possessionTeam ? `, ${possessionTeam} has possession` : ""}. Game details`;
  const canFollowLive = followLiveEligibility(game).eligible;

  return (
    <div className={cn(canFollowLive && "relative mb-2")}>
    <Link
      href={`/games/${game.id}`}
      aria-label={ariaLabel}
      className={cn("gd-score-row", isFavoriteGame && "is-favorite")}
      style={canFollowLive ? { marginBottom: 0, paddingBottom: 34 } : undefined}
    >
      <div className="gd-score-meta">
        {isLive && !liveDelayed ? (
          <span className="gd-score-meta-live">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-macgreen" aria-hidden="true" />
            Live
            <span className="truncate font-semibold normal-case not-italic tracking-normal text-gray-500">
              {META_SEPARATOR}{liveDetail}
            </span>
          </span>
        ) : liveDelayed ? (
          <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-amber-800">
            Delayed
            <span className="truncate font-medium normal-case text-gray-500">
              {META_SEPARATOR}Score may be out of date
            </span>
          </span>
        ) : (
          <span className="truncate font-medium">{metaLabel}</span>
        )}
        <span className="flex shrink-0 items-center gap-1.5">
          <ChevronRight size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
        </span>
      </div>

      <div className="min-w-0">
        <div className="gd-score-sportline">
          <span className="gd-score-sport">{sportName}</span>
          {isFavoriteGame && (
            <span className="gd-score-yourteam">
              <Star size={9} fill="currentColor" aria-hidden="true" />
              Your team
            </span>
          )}
        </div>

        <div>
          <div className="gd-score-team">
            <span className="gd-score-team-left">
              <span className="gd-score-at" aria-hidden="true" />
              <LogoPlate
                size="xs"
                src={away.logo}
                icon={away.icon}
                teamName={away.name}
                loading="lazy"
              />
              <span
                className={cn(
                  "gd-score-team-name",
                  awayWon && "is-winner",
                  homeWon && "is-loser",
                )}
              >
                {away.name}
                {awayHasPossession && (
                  <PossessionFootball className="gd-score-poss inline-block h-4 w-4" />
                )}
              </span>
            </span>
            {showScores && (
              <span className={scoreClass(awayScore, homeWon)}>{awayScore ?? "–"}</span>
            )}
          </div>
          <div className="gd-score-team">
            <span className="gd-score-team-left">
              <span className="gd-score-at" aria-hidden="true">at</span>
              <LogoPlate
                size="xs"
                src={home.logo}
                icon={home.icon}
                teamName={home.name}
                loading="lazy"
              />
              <span
                className={cn(
                  "gd-score-team-name",
                  homeWon && "is-winner",
                  awayWon && "is-loser",
                )}
              >
                {home.name}
                {homeHasPossession && (
                  <PossessionFootball className="gd-score-poss inline-block h-4 w-4" />
                )}
              </span>
            </span>
            {showScores && (
              <span className={scoreClass(homeScore, awayWon)}>{homeScore ?? "–"}</span>
            )}
          </div>
        </div>
      </div>
    </Link>
    {canFollowLive && (
      <div className="absolute bottom-1.5 right-2 z-10">
        <FollowLiveButton game={game} variant="compact" />
      </div>
    )}
    </div>
  );
}
