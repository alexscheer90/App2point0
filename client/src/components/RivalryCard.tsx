import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import type { Rivalry, School } from "@shared/schema";
import LogoPlate from "@/components/LogoPlate";
import { useSchool } from "@/hooks/useSchool";
import { useFavoriteSchoolId } from "@/lib/favoriteSchool";
import { macSchools } from "../data/macSchools";
import { macRivalryHistory } from "../data/macRivalryHistory";
import { darken, lighten, luminance, normalizeHex, readableOn } from "../lib/teamTheme";
import RivalryDetailsDialog from "./RivalryDetailsDialog";

interface RivalryCardProps {
  rivalry: Rivalry;
  /** Show this school's side on the left. Defaults to the saved favorite. */
  favoriteSchoolId?: string | null;
}

const staticById = new Map(macSchools.map((school) => [school.id, school]));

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

  const { data: api1 } = useSchool(rivalry.team1Id);
  const { data: api2 } = useSchool(rivalry.team2Id);
  const { data: api3 } = useSchool(rivalry.team3Id ?? "");
  const [detailsOpen, setDetailsOpen] = useState(false);

  const team1 = (staticById.get(rivalry.team1Id) ?? api1 ?? null) as School | null;
  const team2 = (staticById.get(rivalry.team2Id) ?? api2 ?? null) as School | null;
  const team3 = rivalry.team3Id
    ? ((staticById.get(rivalry.team3Id) ?? api3 ?? null) as School | null)
    : null;

  // Series results are counted from the game archives, so the card can never
  // show a stale win-loss record. The published numbers are the fallback for a
  // rivalry with no archived meetings.
  const record = useMemo(() => {
    const games = macRivalryHistory[rivalry.id] ?? [];
    const wins: Record<string, number> = {};
    let ties = 0;
    for (const game of games) {
      if (game.homeScore === undefined || game.awayScore === undefined) continue;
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

  const isThreeWayRivalry = Boolean(rivalry.team3Id && team3);
  const archived = record.games.length > 0;
  const ties = archived ? record.ties : rivalry.series.ties;
  const winsFor = (school: School | null, fallback: number | undefined) =>
    archived ? record.wins[school?.id ?? ""] ?? 0 : fallback ?? 0;

  const sides = [
    { team: team1, wins: winsFor(team1, rivalry.series.team1Wins) },
    { team: team2, wins: winsFor(team2, rivalry.series.team2Wins) },
    ...(isThreeWayRivalry && team3
      ? [{ team: team3, wins: winsFor(team3, rivalry.series.team3Wins) }]
      : []),
  ];
  const maxWins = Math.max(...sides.map((side) => side.wins));
  const hasSeriesData = archived || sides.some((side) => side.wins > 0) || ties > 0;

  // Favorite side goes on the left, so the reader's team leads the card.
  let ordered = sides;
  if (favoriteSchoolId) {
    const index = ordered.findIndex((side) => side.team.id === favoriteSchoolId);
    if (index > 0) {
      ordered = [ordered[index], ...ordered.filter((_, i) => i !== index)];
    }
  }

  let seriesLead = "";
  let seriesTail = "";
  if (isThreeWayRivalry) {
    seriesLead = "Three-way trophy series";
    seriesTail = sides.map((side) => `${side.team.shortName} ${side.wins}`).join(" · ");
  } else if (hasSeriesData) {
    const [a, b] = sides;
    seriesTail = `${a.wins}–${b.wins}${ties > 0 ? `–${ties}` : ""}`;
    if (a.wins === b.wins) {
      seriesLead = "Series tied";
    } else {
      seriesLead = `${a.wins > b.wins ? a.team.name : b.team.name} leads`;
    }
  } else {
    seriesLead = "Series record";
    seriesTail = "in the archives";
  }

  const firstYear = archived
    ? String(record.games[record.games.length - 1].season)
    : rivalry.firstGame
      ? String(rivalry.firstGame).slice(0, 4)
      : "";
  const lastYear = archived
    ? record.games[0]?.season
      ? String(record.games[0].season)
      : ""
    : rivalry.lastPlayed ?? "";

  return (
    <article className="gd-rivalry">
      <div className={`gd-rivalry-split${isThreeWayRivalry ? " gd-rivalry-split--three" : ""}`}>
        {ordered.map((side) => (
          <div
            key={side.team.id}
            className={`gd-rivalry-side${hasSeriesData && side.wins === maxWins && !isThreeWayRivalry ? " is-winner" : ""}`}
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
            <span className="gd-rivalry-wins">{side.wins}</span>
            <span className="gd-rivalry-wins-label">{isThreeWayRivalry ? "Series wins" : "Series wins"}</span>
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
          {rivalry.trophyName ?? "Rivalry"}
          {firstYear ? ` · Since ${firstYear}` : ""}
        </span>
        <h3 className="gd-rivalry-title">{rivalry.name}</h3>
        <p className="gd-rivalry-series">
          <strong>{seriesLead}</strong> {seriesTail}
        </p>
        <div className="gd-rivalry-foot">
          <span className="gd-rivalry-meta">
            {rivalry.trophyName ? `${rivalry.trophyName} trophy` : "Trophy series"}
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
