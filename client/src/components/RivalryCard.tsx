import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import type { Rivalry, School } from "@shared/schema";
import LogoPlate from "@/components/LogoPlate";
import { useSchool } from "@/hooks/useSchool";
import { useFavoriteSchoolId } from "@/lib/favoriteSchool";
import { macRivalryHistory } from "../data/macRivalryHistory";
import { darken, lighten, luminance, normalizeHex, readableOn } from "../lib/teamTheme";
import {
  leadingFirst,
  leaderFirstThreeWay,
  orderSidesForFavorite,
  seriesScore,
} from "../lib/rivalrySeriesPresentation";
import {
  RIVALRY_CATEGORY_LABELS,
  RIVALRY_SPORT_LABELS,
  RIVALRY_STATUS_LABELS,
  getRivalryExternalOpponent,
  getRivalryRecordStatus,
  getRivalrySchool,
  getRivalryScope,
  getRivalrySportId,
} from "../lib/rivalries";
import RivalryDetailsDialog from "./RivalryDetailsDialog";

interface RivalryCardProps {
  rivalry: Rivalry;
  /** Show this school's side on the left. Defaults to the saved favorite. */
  favoriteSchoolId?: string | null;
}

function sideStyle(school: School, highlight: string): CSSProperties {
  const primary = normalizeHex(school.primaryColor, "#0b213e");
  const top = luminance(primary) > 0.2 ? darken(primary, 0.16) : lighten(primary, 0.12);
  const bottom = darken(primary, 0.44);
  const ink = readableOn(top) === "#ffffff" ? readableOn(bottom) : readableOn(top);
  return {
    "--side-top": top,
    "--side-bot": bottom,
    "--side-ink": ink,
    "--side-hi": highlight,
  } as CSSProperties;
}

function sideHighlight(school: School): string {
  const secondary = normalizeHex(school.secondaryColor, "#ffffff");
  return luminance(secondary) >= 0.32 ? secondary : "#ffffff";
}

const RivalryCard = ({ rivalry, favoriteSchoolId: favoriteProp }: RivalryCardProps) => {
  const favoriteHook = useFavoriteSchoolId();
  const favoriteSchoolId = favoriteProp === undefined ? favoriteHook : favoriteProp;

  const static1 = getRivalrySchool(rivalry.team1Id);
  const static2 = getRivalrySchool(rivalry.team2Id);
  const static3 = getRivalrySchool(rivalry.team3Id);
  const { data: api1 } = useSchool(static1 ? "" : rivalry.team1Id);
  const { data: api2 } = useSchool(static2 ? "" : rivalry.team2Id);
  const { data: api3 } = useSchool(static3 || !rivalry.team3Id ? "" : rivalry.team3Id);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const team1 = (static1 ?? api1 ?? null) as School | null;
  const team2 = (static2 ?? api2 ?? null) as School | null;
  const team3 = rivalry.team3Id
    ? ((static3 ?? api3 ?? null) as School | null)
    : null;

  // Existing rivalry entries use the game archive when rows are present. New
  // entries use the verified all-time series total, or show no number at all
  // when the sources conflict or are incomplete. Missing data is never shown
  // as 0 wins.
  const record = useMemo(() => {
    const games = macRivalryHistory[rivalry.id] ?? [];
    const wins: Record<string, number> = {};
    let ties = 0;
    for (const game of games) {
      if (game.homeScore === undefined || game.awayScore === undefined) continue;
      if (game.winnerTeamId) {
        wins[game.winnerTeamId] = (wins[game.winnerTeamId] ?? 0) + 1;
        continue;
      }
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

  const recordStatus = getRivalryRecordStatus(rivalry);
  const scope = getRivalryScope(rivalry);
  const sportId = getRivalrySportId(rivalry);
  const series = rivalry.series;
  const archived = record.games.length > 0;
  const legacyMode = rivalry.recordStatus === undefined && Boolean(series);
  const isThreeWayRivalry = Boolean(rivalry.team3Id && team3);

  let numericSides: { team: School; wins: number | undefined }[];
  let ties: number | undefined = undefined;
  let numericKind: "complete" | "partial" | "none" = "none";

  if (legacyMode) {
    // Existing behavior: archived game rows are complete for these series.
    numericKind = archived || Boolean(series) ? "complete" : "none";
    ties = archived ? record.ties : series?.ties;
    numericSides = [
      { team: team1, wins: archived ? record.wins[team1.id] ?? 0 : series?.team1Wins },
      { team: team2, wins: archived ? record.wins[team2.id] ?? 0 : series?.team2Wins },
      ...(isThreeWayRivalry && team3
        ? [{ team: team3, wins: archived ? record.wins[team3.id] ?? 0 : series?.team3Wins }]
        : []),
    ];
  } else if (recordStatus === "complete" && series) {
    numericKind = "complete";
    ties = series.ties;
    numericSides = [
      { team: team1, wins: series.team1Wins },
      { team: team2, wins: series.team2Wins },
      ...(isThreeWayRivalry && team3 ? [{ team: team3, wins: series.team3Wins }] : []),
    ];
  } else if (recordStatus === "partial" && archived) {
    numericKind = "partial";
    ties = record.ties;
    numericSides = [
      { team: team1, wins: record.wins[team1.id] ?? 0 },
      { team: team2, wins: record.wins[team2.id] ?? 0 },
      ...(isThreeWayRivalry && team3 ? [{ team: team3, wins: record.wins[team3.id] ?? 0 }] : []),
    ];
  } else {
    ties = undefined;
    numericSides = [
      { team: team1, wins: undefined },
      { team: team2, wins: undefined },
      ...(isThreeWayRivalry && team3 ? [{ team: team3, wins: undefined }] : []),
    ];
  }

  const hasNumericData = numericKind !== "none";
  const maxWins = hasNumericData
    ? Math.max(...numericSides.map((side) => side.wins ?? 0))
    : 0;

  // Favorite side goes on the left, so the reader's team leads the card.
  // Win totals stay attached to their school; the summary score is computed
  // leader-first from the original sides, never from this display order.
  const ordered = orderSidesForFavorite(numericSides, favoriteSchoolId);

  let seriesLead = "";
  let seriesTail = "";
  if (isThreeWayRivalry && hasNumericData) {
    seriesLead = "Three-way trophy series";
    seriesTail = leaderFirstThreeWay(numericSides)
      .map((side) => `${side.team.shortName} ${side.wins ?? "—"}`)
      .join(" · ");
  } else if (hasNumericData) {
    const [a, b] = numericSides;
    const aWins = a.wins ?? 0;
    const bWins = b.wins ?? 0;
    if (numericKind === "partial") {
      seriesLead = "Recorded meetings";
      seriesTail = `${seriesScore(aWins, bWins, ties)} (partial archive)`;
    } else if (aWins === bWins) {
      seriesLead = "Series tied";
      seriesTail = seriesScore(aWins, bWins, ties);
    } else {
      const [leader, trailer] = leadingFirst(a, b);
      seriesLead = `${leader.team.name} leads`;
      seriesTail = seriesScore(leader.wins, trailer.wins, ties);
    }
  } else if (recordStatus === "conflicting") {
    seriesLead = "All-time record";
    seriesTail = "official totals conflict";
  } else if (recordStatus === "partial") {
    seriesLead = "Partial archive";
    seriesTail = "all-time total not verified";
  } else {
    seriesLead = "Series record";
    seriesTail = "not verified yet";
  }

  const firstYear = legacyMode && archived
    ? String(record.games[record.games.length - 1].season)
    : rivalry.firstGame
      ? String(rivalry.firstGame).slice(0, 4)
      : archived
        ? String(record.games[record.games.length - 1].season)
        : "";
  const lastYearSource = legacyMode && archived
    ? record.games[0]?.season
    : rivalry.lastPlayed ?? record.games[0]?.season;
  const lastYear = lastYearSource ? String(lastYearSource).slice(0, 4) : "";

  const status = rivalry.status ?? "active";
  const statusLabel = RIVALRY_STATUS_LABELS[status] ?? status;
  const categoryLabel = rivalry.category
    ? RIVALRY_CATEGORY_LABELS[rivalry.category]
    : "Rivalry";
  const topTag = rivalry.trophyName ?? categoryLabel;
  const footLabel = rivalry.trophyName
    ? /trophy$/i.test(rivalry.trophyName.trim())
      ? rivalry.trophyName
      : `${rivalry.trophyName} trophy`
    : legacyMode
      ? "Trophy series"
      : categoryLabel;
  const winsLabel = isThreeWayRivalry
    ? "Series wins"
    : numericKind === "partial"
      ? "Recorded wins"
      : hasNumericData
        ? "Series wins"
        : "Unverified";
  const showRecordBadge =
    recordStatus === "conflicting" || recordStatus === "partial";
  const externalOpponent = scope === "non-conference" ? getRivalryExternalOpponent(rivalry) : undefined;
  const canHighlightWinner = hasNumericData && numericKind === "complete";

  return (
    <article className="gd-rivalry">
      <div className={`gd-rivalry-split${isThreeWayRivalry ? " gd-rivalry-split--three" : ""}`}>
        {ordered.map((side) => (
          <div
            key={side.team.id}
            className={`gd-rivalry-side${canHighlightWinner && side.wins === maxWins && !isThreeWayRivalry ? " is-winner" : ""}`}
            style={sideStyle(side.team, sideHighlight(side.team))}
          >
            <LogoPlate
              src={side.team.logoUrl}
              teamName={side.team.name}
              alt={`${side.team.name} logo`}
              className="gd-rivalry-plate"
            />
            <span className="gd-rivalry-name" title={side.team.name}>
              {side.team.shortName}
            </span>
            <span className="gd-rivalry-wins">{side.wins ?? "—"}</span>
            <span className="gd-rivalry-wins-label">{winsLabel}</span>
          </div>
        ))}
        {!isThreeWayRivalry && (
          <span className="gd-vs" aria-hidden="true">
            VS
          </span>
        )}
      </div>

      <div className="gd-rivalry-info">
        <span className="gd-rivalry-tag">
          {topTag}
          {firstYear ? ` · Since ${firstYear}` : ""}
        </span>
        <div className="gd-rivalry-status-row">
          <span className={`gd-rivalry-status gd-rivalry-status--${status}`}>{statusLabel}</span>
          <span className="gd-rivalry-status">{RIVALRY_SPORT_LABELS[sportId] ?? sportId}</span>
          {showRecordBadge && (
            <span className={`gd-rivalry-status gd-rivalry-status--${recordStatus}`}>
              {recordStatus === "conflicting" ? "Records conflict" : "Partial archive"}
            </span>
          )}
        </div>
        <h3 className="gd-rivalry-title">{rivalry.name}</h3>
        <p className="gd-rivalry-series">
          <strong>{seriesLead}</strong> {seriesTail}
        </p>
        {externalOpponent && (
          <p className="gd-rivalry-opponent">
            {externalOpponent.name}: {externalOpponent.membershipLabel}
          </p>
        )}
        <div className="gd-rivalry-foot">
          <span className="gd-rivalry-meta">
            {footLabel}
            {lastYear ? ` · Last ${lastYear}` : ""}
          </span>
          <button type="button" className="gd-rivalry-cta" onClick={() => setDetailsOpen(true)}>
            Series details
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      <RivalryDetailsDialog rivalry={rivalry} open={detailsOpen} onOpenChange={setDetailsOpen} />
    </article>
  );
};

export default RivalryCard;
