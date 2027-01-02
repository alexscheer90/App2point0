import { MAC_NAVY, MAC_GRAY } from "../theme/brand";
import { useMemo } from "react";
import { Rivalry } from "@shared/schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, Flame, Trophy } from "lucide-react";
import { macRivalryHistory, RivalryGame } from "../data/macRivalryHistory";
import { useSchool } from "../hooks/useSchool";
import {
  leadingFirst,
  leaderFirstThreeWay,
  seriesScore,
} from "../lib/rivalrySeriesPresentation";
import {
  RIVALRY_RECORD_STATUS_LABELS,
  RIVALRY_SPORT_LABELS,
  getRivalryExternalOpponent,
  getRivalryRecordStatus,
  getRivalrySchool,
  getRivalryScope,
  getRivalrySportId,
} from "../lib/rivalries";

/** Pick readable foreground text (white or navy) for a given background colour. */
function textColorFor(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.45 ? MAC_NAVY : "#ffffff";
}

interface RivalryDetailsDialogProps {
  rivalry: Rivalry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Winner of one meeting, or null for a tie or a game without a score. */
function winnerOf(game: RivalryGame): string | null {
  if (game.winnerTeamId) return game.winnerTeamId;
  if (game.homeScore === undefined || game.awayScore === undefined) return null;
  if (game.homeScore === game.awayScore) return null;
  return game.homeScore > game.awayScore ? game.homeTeamId : game.awayTeamId;
}

function fallbackName(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const RivalryDetailsDialog = ({ rivalry, open, onOpenChange }: RivalryDetailsDialogProps) => {
  const static1 = getRivalrySchool(rivalry.team1Id);
  const static2 = getRivalrySchool(rivalry.team2Id);
  const static3 = getRivalrySchool(rivalry.team3Id);
  const { data: api1 } = useSchool(static1 ? "" : rivalry.team1Id);
  const { data: api2 } = useSchool(static2 ? "" : rivalry.team2Id);
  const { data: api3 } = useSchool(static3 || !rivalry.team3Id ? "" : rivalry.team3Id);
  const isThreeWay = Boolean(rivalry.team3Id);
  const recordStatus = getRivalryRecordStatus(rivalry);
  const scope = getRivalryScope(rivalry);
  const sportId = getRivalrySportId(rivalry);
  const externalOpponent = scope === "non-conference" ? getRivalryExternalOpponent(rivalry) : undefined;

  const teamIds = useMemo(
    () => [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id].filter(Boolean) as string[],
    [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id],
  );

  const resolvedSchools = useMemo(() => {
    const apiSchools = [api1, api2, api3];
    const map: Record<string, ReturnType<typeof getRivalrySchool>> = {};
    for (const id of teamIds) {
      map[id] = getRivalrySchool(id) ?? apiSchools.find((entry) => entry?.id === id);
    }
    return map;
  }, [teamIds, api1, api2, api3]);

  const names = useMemo(() => {
    const map: Record<string, string> = {};
    for (const id of teamIds) map[id] = resolvedSchools[id]?.name ?? fallbackName(id);
    return map;
  }, [teamIds, resolvedSchools]);

  const games = useMemo(() => macRivalryHistory[rivalry.id] ?? [], [rivalry.id]);

  // School colours, used to tint streak/season/result bars by the winner.
  const colors = useMemo(() => {
    const map: Record<string, string> = {};
    // Rivalry-section colour overrides (official school brand colours that
    // read better here than the generic primary colour): Akron's Prezi Gold,
    // Ball State black, Cincinnati black, EMU Green.
    const rivalryColourOverride: Record<string, string> = {
      akron: "#9D9362",
      ballstate: "#000000",
      cincinnati: "#000000",
      easternmichigan: "#046A38",
    };
    for (const id of teamIds) {
      if (rivalryColourOverride[id]) {
        map[id] = rivalryColourOverride[id];
        continue;
      }
      map[id] = resolvedSchools[id]?.primaryColor ?? MAC_NAVY;
    }
    return map;
  }, [teamIds, resolvedSchools]);

  const summary = useMemo(() => {
    const wins: Record<string, number> = {};
    for (const id of teamIds) wins[id] = 0;
    let ties = 0;
    for (const game of games) {
      const winner = winnerOf(game);
      if (!winner || !(winner in wins)) {
        if (game.homeScore !== undefined && game.awayScore !== undefined) ties += 1;
        continue;
      }
      wins[winner] += 1;
    }

    // Current streak: consecutive wins by the same school, newest first.
    let streakTeam: string | null = null;
    let streak = 0;
    let streakFrom = "";
    for (const game of games) {
      const winner = winnerOf(game);
      if (!winner) break;
      if (streakTeam === null) {
        streakTeam = winner;
        streak = 1;
        streakFrom = game.season;
      } else if (winner === streakTeam) {
        streak += 1;
        streakFrom = game.season;
      } else {
        break;
      }
    }

    const latest = games[0];
    const first = games[games.length - 1];

    // Three-way series: the trophy goes to the best head-to-head record each year.
    const seasons: { season: string; games: RivalryGame[]; trophyWinner?: string }[] = [];
    for (const game of games) {
      const last = seasons[seasons.length - 1];
      if (last && last.season === game.season) last.games.push(game);
      else seasons.push({ season: game.season, games: [game] });
    }
    if (isThreeWay) {
      // The Michigan MAC Trophy (est. 2005): the school with the best
      // head-to-head record each season wins it. When the contenders are
      // tied head-to-head, the defending champion retains the trophy.
      let defending: string | undefined;
      // seasons is newest-first; walk oldest -> newest to track the holder.
      for (let i = seasons.length - 1; i >= 0; i--) {
        const season = seasons[i];
        if (Number(season.season) < 2005) {
          season.trophyWinner = undefined;
          continue;
        }
        const record: Record<string, number> = {};
        for (const game of season.games) {
          const winner = winnerOf(game);
          if (winner && teamIds.includes(winner)) record[winner] = (record[winner] ?? 0) + 1;
        }
        const best = Math.max(0, ...Object.values(record));
        const leaders = Object.keys(record).filter((id) => record[id] === best && best > 0);
        const played = season.games.filter((game) => winnerOf(game)).length;
        if (leaders.length === 1 && played >= 2) {
          season.trophyWinner = leaders[0];
          defending = leaders[0];
        } else if (defending && played >= 2) {
          season.trophyWinner = defending;
        } else {
          season.trophyWinner = undefined;
        }
      }
    }

    return { wins, ties, streakTeam, streak, streakFrom, latest, first, seasons };
  }, [games, teamIds, isThreeWay]);

  // Series totals. Existing entries without recordStatus keep the original
  // behavior: use the archive when rows exist, otherwise the published total.
  // New entries with conflicting or incomplete records show no 0-0 placeholder.
  const archived = games.length > 0;
  const series = rivalry.series;
  const legacyMode = rivalry.recordStatus === undefined && Boolean(series);
  const seriesWins: Record<string, number | undefined> = {};
  let seriesTies: number | undefined;
  let hasVerifiedTotal = false;
  let totalsArePartial = false;

  if (legacyMode) {
    if (archived) {
      for (const id of teamIds) seriesWins[id] = summary.wins[id] ?? 0;
      seriesTies = summary.ties;
      hasVerifiedTotal = true;
    } else if (series) {
      seriesWins[rivalry.team1Id] = series.team1Wins;
      seriesWins[rivalry.team2Id] = series.team2Wins;
      if (rivalry.team3Id) seriesWins[rivalry.team3Id] = series.team3Wins ?? 0;
      seriesTies = series.ties;
      hasVerifiedTotal = true;
    }
  } else if (recordStatus === "complete" && series) {
    seriesWins[rivalry.team1Id] = series.team1Wins;
    seriesWins[rivalry.team2Id] = series.team2Wins;
    if (rivalry.team3Id) seriesWins[rivalry.team3Id] = series.team3Wins ?? 0;
    seriesTies = series.ties;
    hasVerifiedTotal = true;
  } else if (recordStatus === "partial" && archived) {
    for (const id of teamIds) seriesWins[id] = summary.wins[id] ?? 0;
    seriesTies = summary.ties;
    totalsArePartial = true;
  } else if (archived && (legacyMode || (recordStatus === "complete" && !series))) {
    for (const id of teamIds) seriesWins[id] = summary.wins[id] ?? 0;
    seriesTies = summary.ties;
    hasVerifiedTotal = true;
  }

  // A scheduled game with no result is kept in the year-by-year archive for
  // transparency, but it is not a played meeting and never inflates a total.
  const playedGames = games.filter(
    (game) => game.homeScore !== undefined && game.awayScore !== undefined,
  ).length;
  const recordedMeetings = hasVerifiedTotal
    ? archived && legacyMode
      ? playedGames
      : teamIds.reduce((total, id) => total + (seriesWins[id] ?? 0), 0) + (seriesTies ?? 0)
    : totalsArePartial
      ? playedGames
      : undefined;
  const firstSeason =
    summary.first?.season ??
    (rivalry.firstGame ? String(rivalry.firstGame).slice(0, 4) : undefined);
  const lastSeason =
    summary.latest?.season ??
    (rivalry.lastPlayed ? String(rivalry.lastPlayed).slice(0, 4) : undefined);

  const seriesText = (() => {
    if (recordStatus === "conflicting") return null;
    if (recordStatus === "unavailable" && !hasVerifiedTotal) return null;
    if (recordedMeetings === undefined) return null;
    if (totalsArePartial) {
      const [a, b] = teamIds;
      const aw = seriesWins[a] ?? 0;
      const bw = seriesWins[b] ?? 0;
      const tail = seriesTies && seriesTies > 0 ? `–${seriesTies}` : "";
      return `Recorded archive only: ${names[a] ?? fallbackName(a)} ${aw}–${bw}${tail} in ${playedGames} recorded games. The all-time total is not verified.`;
    }
    if (isThreeWay) {
      return leaderFirstThreeWay(
        teamIds.map((id) => ({ id, wins: seriesWins[id] ?? 0 })),
      )
        .map((side) => `${names[side.id] ?? fallbackName(side.id)} ${side.wins ?? "—"}`)
        .join(" · ");
    }
    const [a, b] = teamIds;
    const aw = seriesWins[a];
    const bw = seriesWins[b];
    if (aw === undefined || bw === undefined) return null;
    if (aw === bw) return `Series tied ${seriesScore(aw, bw, seriesTies)}`;
    const [leader, trailer] = leadingFirst(
      { name: names[a] ?? fallbackName(a), wins: aw },
      { name: names[b] ?? fallbackName(b), wins: bw },
    );
    return `${leader.name} leads the series ${seriesScore(leader.wins, trailer.wins, seriesTies)}`;
  })();

  const latestScore = summary.latest
    ? `${names[summary.latest.homeTeamId] ?? fallbackName(summary.latest.homeTeamId)} ${summary.latest.homeScore ?? "–"}, ${names[summary.latest.awayTeamId] ?? fallbackName(summary.latest.awayTeamId)} ${summary.latest.awayScore ?? "–"}`
    : null;

  const unverifiedText =
    recordStatus === "conflicting"
      ? "Official all-time records conflict. See the record notes below."
      : "The all-time series record is not verified.";

  const streakText = (() => {
    if (!summary.streakTeam) {
      if (summary.latest) return "The last meeting ended in a tie.";
      return seriesText ?? unverifiedText;
    }
    const team = names[summary.streakTeam] ?? fallbackName(summary.streakTeam);
    const span = summary.streak > 1 ? `${summary.streakFrom}–${summary.latest!.season}` : summary.latest!.season;
    const text = summary.streak > 1
      ? `${team} has won ${summary.streak} straight (${span})`
      : `${team} won the ${span} meeting`;
    return totalsArePartial ? `In the recorded archive: ${text}` : text;
  })();

  const streakColor = summary.streakTeam ? colors[summary.streakTeam] ?? MAC_NAVY : MAC_NAVY;
  const streakTextColour = summary.streakTeam ? textColorFor(streakColor) : "#ffffff";
  const sportLabel = RIVALRY_SPORT_LABELS[sportId] ?? sportId;
  const recordStatusLabel = RIVALRY_RECORD_STATUS_LABELS[recordStatus];
  const meetingText = hasVerifiedTotal
    ? `${recordedMeetings} ${recordedMeetings === 1 ? "meeting" : "meetings"} on record`
    : totalsArePartial
      ? `${recordedMeetings} recorded ${recordedMeetings === 1 ? "meeting" : "meetings"} (partial archive)`
      : "all-time series record unverified";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold uppercase tracking-wide" style={{ color: MAC_NAVY }}>
            {rivalry.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {sportLabel} · {rivalry.trophyName ? `${rivalry.trophyName} · ` : ""}
            {meetingText}
            {firstSeason ? ` since ${firstSeason}` : ""}
          </DialogDescription>
        </DialogHeader>

        {/* Who is on the winning streak right now, or the series total when no game rows exist */}
        <div
          className="rounded-lg p-3"
          style={{ backgroundColor: streakColor, color: streakTextColour }}
        >
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4" style={{ color: streakTextColour, opacity: 0.9 }} />
            <span className="text-sm font-semibold">{streakText}</span>
          </div>
          {latestScore && (
            <p className="mt-1 text-xs" style={{ color: streakTextColour, opacity: 0.8 }}>
              Latest: {summary.latest!.season} — {latestScore}
              {summary.latest!.location ? ` · ${summary.latest!.location}` : ""}
            </p>
          )}
        </div>

        {/* Head-to-head ring (two-way rivalries) */}
        {!isThreeWay && games.length > 0 && hasVerifiedTotal && (() => {
          const [a, b] = teamIds;
          const aw = summary.wins[a] ?? 0;
          const bw = summary.wins[b] ?? 0;
          const total = aw + bw + summary.ties;
          if (total === 0) return null;
          const ringSides = leadingFirst(
            { id: a, name: names[a], wins: aw, color: colors[a] ?? MAC_NAVY },
            { id: b, name: names[b], wins: bw, color: colors[b] ?? MAC_GRAY },
          );
          const r = 36;
          const c = 2 * Math.PI * r;
          const aLen = (aw / total) * c;
          const bLen = (bw / total) * c;
          const tLen = (summary.ties / total) * c;
          return (
            <div className="flex items-center gap-4 rounded-lg border border-gray-200 p-3">
              <svg width="88" height="88" viewBox="0 0 88 88" className="shrink-0">
                <circle cx="44" cy="44" r={r} fill="none" stroke="#e5e7eb" strokeWidth="8" />
                <circle
                  cx="44" cy="44" r={r} fill="none"
                  stroke={colors[a] ?? MAC_NAVY} strokeWidth="8"
                  strokeDasharray={`${aLen} ${c - aLen}`}
                  strokeDashoffset={c / 4}
                  strokeLinecap="butt"
                />
                <circle
                  cx="44" cy="44" r={r} fill="none"
                  stroke={colors[b] ?? MAC_GRAY} strokeWidth="8"
                  strokeDasharray={`${bLen} ${c - bLen}`}
                  strokeDashoffset={c / 4 - aLen}
                  strokeLinecap="butt"
                />
                {summary.ties > 0 && (
                  <circle
                    cx="44" cy="44" r={r} fill="none"
                    stroke="#d1d5db" strokeWidth="8"
                    strokeDasharray={`${tLen} ${c - tLen}`}
                    strokeDashoffset={c / 4 - aLen - bLen}
                    strokeLinecap="butt"
                  />
                )}
                <text x="44" y="48" textAnchor="middle" fontSize="12" fontWeight="bold" fill={MAC_NAVY}>
                  {seriesScore(ringSides[0].wins, ringSides[1].wins)}
                </text>
              </svg>
              <div className="flex-1 text-xs space-y-1">
                {ringSides.map((side) => (
                  <div key={side.id} className="flex items-center gap-2">
                    <span className="inline-block w-3 h-3 rounded-full" style={{ backgroundColor: side.color }} />
                    <span className="font-medium">{side.name}</span>
                    <span className="ml-auto font-bold">{side.wins}</span>
                  </div>
                ))}
                {summary.ties > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-3 h-3 rounded-full bg-gray-300" />
                    <span className="font-medium">Ties</span>
                    <span className="ml-auto font-bold">{summary.ties}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Quick history */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-gray-200 p-2">
            <div className="text-[10px] uppercase tracking-wide text-gray-500">
              {totalsArePartial ? "Recorded" : "Meetings"}
            </div>
            <div className="text-sm font-bold" style={{ color: MAC_NAVY }}>
              {recordedMeetings ?? "—"}
            </div>
          </div>
          <div className="rounded-lg border border-gray-200 p-2">
            <div className="text-[10px] uppercase tracking-wide text-gray-500">First played</div>
            <div className="text-sm font-bold" style={{ color: MAC_NAVY }}>
              {firstSeason ?? "—"}
            </div>
          </div>
          <div className="rounded-lg border border-gray-200 p-2">
            <div className="text-[10px] uppercase tracking-wide text-gray-500">Last played</div>
            <div className="text-sm font-bold" style={{ color: MAC_NAVY }}>{lastSeason ?? "—"}</div>
          </div>
        </div>

        {seriesText && (
          <p className="text-sm font-medium" style={{ color: MAC_NAVY }}>
            {seriesText}
            {isThreeWay && hasVerifiedTotal ? " · head-to-head wins since 2005" : ""}
          </p>
        )}
        {recordStatus === "conflicting" && (
          <p className="text-sm font-medium" style={{ color: "#78350f" }}>
            Official all-time records conflict. No single win total is shown.
          </p>
        )}
        {recordStatus === "unavailable" && !hasVerifiedTotal && (
          <p className="text-sm font-medium" style={{ color: "#78350f" }}>
            The all-time series record is not verified. No win total is shown.
          </p>
        )}

        {rivalry.description && (
          <p className="text-xs leading-relaxed text-gray-600">{rivalry.description}</p>
        )}

        {rivalry.recordNote && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
            <strong>Record note:</strong> {rivalry.recordNote}
          </div>
        )}

        {/* Record status and sources */}
        <div className="rounded-lg border border-gray-200 p-2.5 text-[11px] leading-relaxed text-gray-600">
          <p>
            <strong className="text-gray-800">Record status:</strong> {recordStatusLabel}
            {rivalry.verifiedAt ? ` · Verified ${rivalry.verifiedAt}` : ""}
          </p>
          {externalOpponent && (
            <p className="mt-1">
              <strong className="text-gray-800">Opponent:</strong> {externalOpponent.name} —{" "}
              {externalOpponent.membershipLabel} · {externalOpponent.footballConference}.{" "}
              {externalOpponent.membershipNote}
            </p>
          )}
          {rivalry.sources && rivalry.sources.length > 0 && (
            <div className="mt-2">
              <p className="font-semibold text-gray-800">Sources</p>
              <ul className="mt-1 space-y-1">
                {rivalry.sources.map((source) => (
                  <li key={`${source.url}-${source.title}`}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer external"
                      className="font-medium underline"
                      style={{ color: MAC_NAVY }}
                    >
                      {source.title}
                    </a>{" "}
                    <span className="text-gray-500">
                      ({sourceHost(source.url)} · checked {source.verifiedAt})
                    </span>
                    <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Year by year */}
        <div>
          <h3 className="mb-2 text-base font-bold uppercase tracking-wide" style={{ color: MAC_NAVY }}>
            Year by year
          </h3>
          {summary.seasons.length === 0 ? (
            <p className="rounded-lg border border-gray-200 p-4 text-center text-sm text-gray-500">
              {hasVerifiedTotal
                ? "Game-by-game results are not in the archive. The series total above comes from the official school records listed."
                : "No verified game-by-game results are in the archive for this series."}
            </p>
          ) : (
            <div className="space-y-3">
              {summary.seasons.map((season) => {
                const seasonWinner =
                  season.trophyWinner ??
                  (season.games.length === 1 ? winnerOf(season.games[0]) : null);
                const seasonColor = seasonWinner
                  ? colors[seasonWinner] ?? "#9ca3af"
                  : "#d1d5db";
                return (
                <div
                  key={season.season}
                  className="rounded-lg border border-gray-200 p-2"
                  style={{ borderLeftWidth: 4, borderLeftStyle: "solid", borderLeftColor: seasonColor }}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold" style={{ color: MAC_NAVY }}>{season.season}</span>
                    {season.trophyWinner && (
                      <Badge variant="outline" className="flex items-center gap-1 text-[10px]">
                        <Trophy className="h-3 w-3" />
                        {names[season.trophyWinner] ?? fallbackName(season.trophyWinner)}
                      </Badge>
                    )}
                  </div>
                  {season.games.map((game) => {
                    const winner = winnerOf(game);
                    const home = names[game.homeTeamId] ?? fallbackName(game.homeTeamId);
                    const away = names[game.awayTeamId] ?? fallbackName(game.awayTeamId);
                    const isTie = game.homeScore !== undefined && game.homeScore === game.awayScore;
                    return (
                      <div key={`${game.date}-${game.homeTeamId}`} className="border-t border-gray-100 py-1 first:border-t-0">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <div className="min-w-0">
                            <span
                              className={winner === game.awayTeamId ? "font-bold" : ""}
                              style={winner === game.awayTeamId ? { color: colors[game.awayTeamId] } : undefined}
                            >
                              {away} {game.awayScore ?? "–"}
                            </span>
                            <span className="mx-1.5 text-gray-400">{" at "}</span>
                            <span
                              className={winner === game.homeTeamId ? "font-bold" : ""}
                              style={winner === game.homeTeamId ? { color: colors[game.homeTeamId] } : undefined}
                            >
                              {home} {game.homeScore ?? "–"}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] text-gray-500">
                            {isTie ? "Tie" : winner ? `${names[winner] ?? fallbackName(winner)} won` : "No result"}
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-500">
                          {game.neutral ? "Neutral site" : game.homeTeamId === game.awayTeamId ? "Site unknown" : ""}
                          {game.neutral && game.location ? " · " : ""}
                          {game.location ?? ""}
                        </div>
                        {game.note && <div className="text-[11px] text-gray-500">{game.note}</div>}
                      </div>
                    );
                  })}
                </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-[10px] leading-snug text-gray-400">
          Scores, dates and sites come from each school's official football records and schedule archives. All-time totals without game rows come from the official sources listed above.
        </p>
      </DialogContent>
    </Dialog>
  );
};

export default RivalryDetailsDialog;
