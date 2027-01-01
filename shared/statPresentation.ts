/**
 * Sport-specific statistics presentation rules shared by team and player
 * screens and the presentation checks.
 *
 * - Categories are chosen per sport. Football gets offense and defense, baseball
 *   gets batting, pitching and fielding, and so on. A category with no reported
 *   numbers is never shown, so baseball never gets a Yardage tab.
 * - A missing value is never shown as zero. Entries with no finite number are
 *   left out; the caller shows "not reported" when a whole section is empty.
 * - Labels avoid guessing: unknown keys fall back to readable words.
 */

export interface StatEntry {
  key: string;
  label: string;
  value: number;
  formatted: string;
}

export interface StatGroup {
  id: string;
  label: string;
  entries: StatEntry[];
}

const COMMON_LABELS: Record<string, string> = {
  // Record keys
  conferenceWins: "Conference Wins",
  conferenceLosses: "Conference Losses",
  conferenceTies: "Conference Ties",
  wins: "Wins",
  losses: "Losses",
  ties: "Ties",
  winPercentage: "Win Percentage",
  winLossPercentage: "Win Percentage",
  pointsFor: "Points For",
  pointsAgainst: "Points Against",

  // Football
  scoringOffense: "Scoring Offense",
  scoringDefense: "Scoring Defense",
  scoringMargin: "Scoring Margin",
  totalOffense: "Total Offense",
  totalDefense: "Total Defense",
  rushingOffense: "Rushing Offense",
  rushingDefense: "Rushing Defense",
  passingOffense: "Passing Offense",
  passingDefense: "Passing Defense",
  turnoverMargin: "Turnover Margin",
  sacks: "Sacks",
  tacklesForLoss: "Tackles For Loss",
  thirdDownPercentage: "Third Down Conversion %",
  redZonePercentage: "Red Zone Scoring %",
  netPunting: "Net Punting",

  // Basketball
  fieldGoalPercentage: "Field Goal %",
  fieldGoalPercentageDefense: "Field Goal % Defense",
  threePointPercentage: "3-Point %",
  threePointPercentageDefense: "3-Point % Defense",
  freeThrowPercentage: "Free Throw %",
  reboundsPerGame: "Rebounds Per Game",
  reboundMargin: "Rebound Margin",
  assistsPerGame: "Assists Per Game",
  turnoversPerGame: "Turnovers Per Game",
  stealsPerGame: "Steals Per Game",
  blocksPerGame: "Blocks Per Game",
  assistTurnoverRatio: "Assist / Turnover Ratio",

  // Baseball and softball
  battingAverage: "Batting Average",
  earnedRunAverage: "Earned Run Average",
  fieldingPercentage: "Fielding %",
  runsPerGame: "Runs Per Game",
  homeRuns: "Home Runs",
  hits: "Hits",
  runsBattedIn: "Runs Batted In",
  stolenBases: "Stolen Bases",
  onBasePercentage: "On-Base %",
  sluggingPercentage: "Slugging %",
  strikeoutsPerNine: "Strikeouts Per 9 Innings",
  whip: "WHIP",
  strikeouts: "Strikeouts",

  // Soccer
  goalsPerGame: "Goals Per Game",
  goalsAgainstAverage: "Goals Against Average",
  goalsAgainstPerGame: "Goals Against Per Game",
  pointsPerGame: "Points Per Game",
  shotsPerGame: "Shots Per Game",
  shotsOnGoalPerGame: "Shots On Goal Per Game",
  goalDifferential: "Goal Differential",
  cornerKicksPerGame: "Corner Kicks Per Game",
  foulsPerGame: "Fouls Per Game",
  savePercentage: "Save %",
  savesPercentage: "Save %",
  shutoutPercentage: "Shutout %",
  savesPerGame: "Saves Per Game",
  gameWinningGoals: "Game-Winning Goals",

  // Volleyball
  hittingPercentage: "Hitting %",
  killsPerSet: "Kills Per Set",
  assistsPerSet: "Assists Per Set",
  acesPerSet: "Aces Per Set",
  blocksPerSet: "Blocks Per Set",
  digsPerSet: "Digs Per Set",
  opponentHittingPercentage: "Opponent Hitting %",
  pointsPerSet: "Points Per Set",

  // Field hockey and lacrosse
  penaltyCornersPerGame: "Penalty Corners Per Game",
  shutoutsPerGame: "Shutouts Per Game",
  defensiveSaves: "Defensive Saves",
  drawControlsPerGame: "Draw Controls Per Game",
  causedTurnoversPerGame: "Caused Turnovers Per Game",
  groundBallsPerGame: "Ground Balls Per Game",
  clearingPercentage: "Clearing %",
  freePositionPercentage: "Free Position %",
  freePositionGoalsPerGame: "Free Position Goals Per Game",

  // Player statistics
  passingYardsPerGame: "Passing Yards Per Game",
  rushingYardsPerGame: "Rushing Yards Per Game",
  receivingYardsPerGame: "Receiving Yards Per Game",
  totalTackles: "Total Tackles",
  interceptionsPerGame: "Interceptions Per Game",
  minutesPerGame: "Minutes Per Game",
  fieldGoalsPercentage: "Field Goal %",
  freeThrowsPercentage: "Free Throw %",
  threePointFieldGoalsPercentage: "3-Point %",
  shotsOnGoalPercentage: "Shots On Goal %",
  shotPercentage: "Shot %",
  receptionPercentage: "Reception %",
  gamesPlayed: "Games Played",
  gamesStarted: "Games Started",
  atBats: "At Bats",
  totalPlateAppearances: "Plate Appearances",
  ops: "OPS",
  doubles: "Doubles",
  triples: "Triples",
  walks: "Walks",
  runs: "Runs",
  rbi: "Runs Batted In",
  inningsPitched: "Innings Pitched",
  goals: "Goals",
  assists: "Assists",
  points: "Points",
  rebounds: "Rebounds",
  steals: "Steals",
  blocks: "Blocks",
  turnovers: "Turnovers",
  personalFouls: "Personal Fouls",
  fouls: "Fouls",
  kills: "Kills",
  digs: "Digs",
  aces: "Aces",
  saves: "Saves",
  groundBalls: "Ground Balls",
  drawControls: "Draw Controls",
  causedTurnovers: "Caused Turnovers",
  shots: "Shots",
  shotsOnGoal: "Shots On Goal",
  appearances: "Appearances",
  setsPlayed: "Sets Played",
  minutesPlayed: "Minutes Played",
  matchesPlayed: "Matches Played",

  // School cumulative stat page keys
  puntreturnAverage: "Punt Return Average",
  puntreturnYards: "Punt Return Yards",
  puntreturnTouchdowns: "Punt Return Touchdowns",
  puntreturnLongest: "Longest Punt Return",
  kickreturnAverage: "Kick Return Average",
  kickreturnYards: "Kick Return Yards",
  kickreturnTouchdowns: "Kick Return Touchdowns",
  kickreturnLongest: "Longest Kick Return",
  fieldgoalPercentage: "Field Goal %",
  fieldgoalAttempts: "Field Goal Attempts",
  fieldgoalLongestFieldGoal: "Longest Field Goal",
  fieldgoalBlocked: "Blocked Field Goals",
  passingAttempts: "Passing Attempts",
  passingCompletions: "Completions",
  passingYards: "Passing Yards",
  passingTouchdowns: "Passing Touchdowns",
  passingInterceptions: "Interceptions Thrown",
  passingEfficiency: "Passing Efficiency",
  passingLong: "Longest Pass",
  rushingAttempts: "Rushing Attempts",
  rushingGain: "Rushing Gain",
  rushingLoss: "Rushing Loss",
  rushingNet: "Rushing Net Yards",
  rushingAverage: "Rushing Average",
  rushingTouchdowns: "Rushing Touchdowns",
  rushingLong: "Longest Rush",
  receivingReceptions: "Receptions",
  receivingYards: "Receiving Yards",
  receivingAverage: "Receiving Average",
  receivingTouchdowns: "Receiving Touchdowns",
  receivingLong: "Longest Reception",
  defensiveSolo: "Solo Tackles",
  defensiveAssists: "Assisted Tackles",
  defensiveTotal: "Total Tackles",
  defensiveTacklesForLoss: "Tackles For Loss",
  defensiveSacks: "Sacks",
  defensiveInterceptions: "Interceptions",
  defensivePassesDefended: "Passes Defended",
  defensiveFumblesRecovered: "Fumbles Recovered",
  defensiveForcedFumbles: "Forced Fumbles",
  defensiveTouchdowns: "Defensive Touchdowns",
  puntingAttempts: "Punts",
  puntingYards: "Punt Yards",
  puntingAverage: "Punt Average",
  puntingLong: "Longest Punt",
  puntingInside20: "Punts Inside 20",
  fieldGoalAttempts: "Field Goal Attempts",
  fieldGoalMade: "Field Goals Made",
  fieldGoalLong: "Longest Field Goal",
  fieldGoalsMade: "Field Goals Made",
  kickoffAttempts: "Kickoffs",
  kickoffYards: "Kickoff Yards",
  kickoffAverage: "Kickoff Average",
  kickoffTouchbacks: "Touchbacks",
  puntReturns: "Punt Returns",
  puntReturnYards: "Punt Return Yards",
  puntReturnAverage: "Punt Return Average",
  puntReturnTouchdowns: "Punt Return Touchdowns",
  kickReturns: "Kick Returns",
  kickReturnYards: "Kick Return Yards",
  kickReturnAverage: "Kick Return Average",
  kickReturnTouchdowns: "Kick Return Touchdowns",
  scoringPoints: "Points",
  scoringTouchdowns: "Touchdowns",

  offensiveRebounds: "Offensive Rebounds",
  defensiveRebounds: "Defensive Rebounds",
  fieldGoals: "Field Goals",
  fieldGoalsAttempted: "Field Goal Attempts",
  threePointFieldGoals: "3-Point Field Goals",
  threePointFieldGoalsAttempted: "3-Point Attempts",
  freeThrows: "Free Throws",
  freeThrowsAttempted: "Free Throw Attempts",
  disqualifications: "Disqualifications",
  assistOverTurnovers: "Assist / Turnover Ratio",

  totalBases: "Total Bases",
  caughtStealing: "Caught Stealing",
  hitByPitch: "Hit By Pitch",
  sacrificeFlies: "Sacrifice Flies",
  sacrificeHits: "Sacrifice Hits",
  groundedIntoDoublePlay: "Grounded Into Double Play",
  pickedOff: "Picked Off",
  hitsAllowed: "Hits Allowed",
  runsAllowed: "Runs Allowed",
  earnedRuns: "Earned Runs",
  walksAllowed: "Walks Allowed",
  homeRunsAllowed: "Home Runs Allowed",
  wildPitches: "Wild Pitches",
  balks: "Balks",
  battersFaced: "Batters Faced",
  completeGames: "Complete Games",
  putouts: "Putouts",
  errors: "Errors",
  chances: "Chances",
  doublePlays: "Double Plays",
  passedBalls: "Passed Balls",
  pitchingStrikeouts: "Pitching Strikeouts",
  hittingStrikeouts: "Batting Strikeouts",
  fieldingStrikeouts: "Fielding Strikeouts",
  pitchingPickedOff: "Pitcher Picked Off",
  fieldingPickedOff: "Fielder Picked Off",

  penaltyKicks: "Penalty Kicks",
  penaltyGoals: "Penalty Goals",
  penaltyCorners: "Penalty Corners",
  freePositionGoals: "Free Position Goals",
  freePositionShots: "Free Position Shots",
  manUpGoals: "Man-Up Goals",
  goalsAgainst: "Goals Against",
  shotsFaced: "Shots Faced",
  shutouts: "Shutouts",
  faceoffsWon: "Faceoffs Won",

  attackAttempts: "Attack Attempts",
  attackErrors: "Attack Errors",
  serviceAces: "Service Aces",
  serviceErrors: "Service Errors",
  receptionErrors: "Reception Errors",
  blockSolos: "Solo Blocks",
  blockAssists: "Block Assists",
  gameWinningShots: "Game-Winning Shots",
  gameTyingGoals: "Game-Tying Goals",

  // Wrestling (school stats PDFs)
  wrestlingOverallWins: "Overall Wins",
  wrestlingOverallLosses: "Overall Losses",
  wrestlingWinPercentage: "Win Percentage",
  wrestlingDualWins: "Dual Wins",
  wrestlingDualLosses: "Dual Losses",
  wrestlingConferenceWins: "MAC Wins",
  wrestlingConferenceLosses: "MAC Losses",
  wrestlingTournamentWins: "Tournament Wins",
  wrestlingTournamentLosses: "Tournament Losses",
  wrestlingCareerWins: "Career Wins",
  wrestlingCareerLosses: "Career Losses",
  wrestlingBonusWins: "Bonus-Point Wins",
  wrestlingFalls: "Falls",
  wrestlingTechnicalFalls: "Technical Falls",
  wrestlingMajorDecisions: "Major Decisions",
  wrestlingSuddenVictoryWins: "Sudden Victory Wins",
  wrestlingTakedowns: "Takedowns",
  wrestlingNearFall2: "Near Fall (2)",
  wrestlingNearFall3: "Near Fall (3)",
  wrestlingNearFall4: "Near Fall (4)",
  wrestlingReversals: "Reversals",
  wrestlingEscapes: "Escapes",
  wrestlingRidingTime: "Riding Time",
  wrestlingDualMeets: "Dual Meets",
  wrestlingTournaments: "Tournaments",
  wrestlingTournamentPlacements: "Tournament Placements",
  wrestlingBestTournamentFinish: "Best Tournament Finish",

  // Tennis (school cumulative pages)
  singlesOverallWins: "Singles Overall Wins",
  singlesOverallLosses: "Singles Overall Losses",
  singlesWinPercentage: "Singles Win %",
  singlesDualWins: "Singles Dual Wins",
  singlesDualLosses: "Singles Dual Losses",
  singlesConferenceWins: "Singles Conference Wins",
  singlesConferenceLosses: "Singles Conference Losses",
  singlesTournamentWins: "Singles Tournament Wins",
  singlesTournamentLosses: "Singles Tournament Losses",
  doublesOverallWins: "Doubles Overall Wins",
  doublesOverallLosses: "Doubles Overall Losses",
  doublesWinPercentage: "Doubles Win %",
  doublesDualWins: "Doubles Dual Wins",
  doublesDualLosses: "Doubles Dual Losses",
  doublesConferenceWins: "Doubles Conference Wins",
  doublesConferenceLosses: "Doubles Conference Losses",
  doublesTournamentWins: "Doubles Tournament Wins",
  doublesTournamentLosses: "Doubles Tournament Losses",
  // Swimming & diving (SwimCloud)
  swim50FreeSeconds: "50 Free",
  swim100FreeSeconds: "100 Free",
  swim200FreeSeconds: "200 Free",
  swim500FreeSeconds: "500 Free",
  swim1000FreeSeconds: "1000 Free",
  swim1650FreeSeconds: "1650 Free",
  swim50BackSeconds: "50 Back",
  swim100BackSeconds: "100 Back",
  swim200BackSeconds: "200 Back",
  swim50BreastSeconds: "50 Breast",
  swim100BreastSeconds: "100 Breast",
  swim200BreastSeconds: "200 Breast",
  swim50FlySeconds: "50 Fly",
  swim100FlySeconds: "100 Fly",
  swim200FlySeconds: "200 Fly",
  swim100IMSeconds: "100 IM",
  swim200IMSeconds: "200 IM",
  swim400IMSeconds: "400 IM",
  swim1MeterDivingPoints: "1-Meter Diving",
  swim3MeterDivingPoints: "3-Meter Diving",
  swim200FreeRelaySeconds: "200 Free Relay",
  swim400FreeRelaySeconds: "400 Free Relay",
  swim800FreeRelaySeconds: "800 Free Relay",
  swim200MedleyRelaySeconds: "200 Medley Relay",
  swim400MedleyRelaySeconds: "400 Medley Relay",

  // Track & field (TFRRS)
  track60mSeconds: "60 Meters",
  track60mHurdlesSeconds: "60m Hurdles",
  track100mSeconds: "100 Meters",
  track200mSeconds: "200 Meters",
  track400mSeconds: "400 Meters",
  track800mSeconds: "800 Meters",
  track1000mSeconds: "1000 Meters",
  track1500mSeconds: "1500 Meters",
  trackMileSeconds: "Mile",
  track3000mSeconds: "3000 Meters",
  track3000mSteeplechaseSeconds: "3000m Steeplechase",
  track5000mSeconds: "5000 Meters",
  track10000mSeconds: "10000 Meters",
  trackHighJumpMeters: "High Jump",
  trackPoleVaultMeters: "Pole Vault",
  trackLongJumpMeters: "Long Jump",
  trackTripleJumpMeters: "Triple Jump",
  trackShotPutMeters: "Shot Put",
  trackWeightThrowMeters: "Weight Throw",
  trackDiscusThrowMeters: "Discus",
  trackHammerThrowMeters: "Hammer Throw",
  trackJavelinThrowMeters: "Javelin",
  trackHeptathlonPoints: "Heptathlon",
  trackPentathlonPoints: "Pentathlon",
  trackDecathlonPoints: "Decathlon",
  trackIndoorMeets: "Indoor Meets",
  trackOutdoorMeets: "Outdoor Meets",

  // Cross country (TFRRS)
  xc6kSeconds: "6K Time",
  xc6kPlace: "6K Finish",
  xc6kScore: "6K Team Score",
  xc8kSeconds: "8K Time",
  xc8kPlace: "8K Finish",
  xc8kScore: "8K Team Score",
  xcWomen6kTeamPlace: "Women's Team Finish",
  xcWomen6kTeamScore: "Women's Team Score",
  xcWomen6kTeamTotalTimeSeconds: "Women's Total Time",
  xcWomen6kTeamAvgTimeSeconds: "Women's Average Time",
  xcMen8kTeamPlace: "Men's Team Finish",
  xcMen8kTeamScore: "Men's Team Score",
  xcMen8kTeamTotalTimeSeconds: "Men's Total Time",
  xcMen8kTeamAvgTimeSeconds: "Men's Average Time",

  // Golf
  golfEvents: "Tournaments",
  golfBestFinish: "Best Team Finish",
  golfWins: "Team Wins",
  golfTopFiveFinishes: "Top-Five Finishes",
  golfRoundsPlayed: "Rounds Played",
  golfScoringAverage: "Scoring Average",
  golfLowRound: "Low Round",
  golfEventsPlayed: "Events Played",

  // Rowing (official school schedule/regatta pages, team results only)
  rowingBoatResults: "Boat Results",
  rowingBoatWins: "Boat Wins",
  rowingPodiumFinishes: "Podium Finishes",
  rowingBestFinish: "Best Boat Finish",

  // Gymnastics
  gymTeamAverage: "Team Average",
  gymTeamHigh: "Team High",
  gymTeamRank: "Team Rank",
  gymVaultRank: "Vault Rank",
  gymBarsRank: "Bars Rank",
  gymBeamRank: "Beam Rank",
  gymFloorRank: "Floor Rank",
  gymMeets: "Meets Scored",
  gymVaultAverage: "Vault Average",
  gymVaultHigh: "Vault High",
  gymBarsAverage: "Bars Average",
  gymBarsHigh: "Bars High",
  gymBeamAverage: "Beam Average",
  gymBeamHigh: "Beam High",
  gymFloorAverage: "Floor Average",
  gymFloorHigh: "Floor High",
  gymAllAroundAverage: "All-Around Average",
  gymAllAroundHigh: "All-Around High",

};

const ACRONYMS: Record<string, string> = {
  era: "ERA",
  whip: "WHIP",
  ops: "OPS",
  rbi: "RBI",
  fg: "FG",
  fg3: "3FG",
  ft: "FT",
  pct: "%",
  ppg: "PPG",
  rpg: "RPG",
  apg: "APG",
  spg: "SPG",
  bpg: "BPG",
  pat: "PAT",
  fg2: "2FG",
  fg3a: "3FGA",
  yards: "Yards",

};

/** Readable label for a stat key. Known keys keep sport wording; others become words. */
export function statLabel(key: string): string {
  if (COMMON_LABELS[key]) return COMMON_LABELS[key];
  const words = String(key)
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ACRONYMS[word] ?? word.charAt(0).toUpperCase() + word.slice(1));
  return words.join(" ");
}

/** Format one finite number for its stat key. Returns null when there is no number. */
function formatRaceTime(seconds: number, minuteDigits = false): string {
  const safe = Math.max(0, seconds);
  if (safe >= 60) {
    const minutes = Math.floor(safe / 60);
    const rest = safe - minutes * 60;
    return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
  }
  return minuteDigits ? `0:${safe.toFixed(2).padStart(5, "0")}` : safe.toFixed(2);
}

/** Format one finite number for its stat key. Returns null when there is no number. */
export function formatStatValue(key: string, value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const lower = key.toLowerCase();
  if (lower.startsWith("swim")) {
    if (lower.endsWith("seconds")) return formatRaceTime(value);
    if (lower.endsWith("points")) return value.toFixed(2);
  }
  if (lower.startsWith("track")) {
    if (lower.endsWith("seconds")) return formatRaceTime(value);
    if (lower.endsWith("meters")) return `${value.toFixed(2)} m`;
    if (lower.endsWith("points")) return `${Math.round(value)} pts`;
  }
  if (lower.startsWith("xc")) {
    if (lower.endsWith("seconds")) return formatRaceTime(value, true);
    if (lower.endsWith("place") || lower.endsWith("score")) return String(Math.round(value));
  }
  if (lower.startsWith("gym")) {
    if (lower.endsWith("average") || lower.endsWith("high")) return value.toFixed(3);
    if (lower.endsWith("rank") || lower === "gymmeets") return String(Math.round(value));
  }
  if (lower === "golfscoringaverage") return value.toFixed(2);
  if (lower.startsWith("golf")) return String(Math.round(value));
  if (lower.includes("percentage") || lower.includes("pct")) {
    return `${value.toFixed(1)}%`;
  }
  if (lower === "battingaverage" || lower === "opponentsbattingaverage") {
    return value.toFixed(3).replace(/^0\./, ".");
  }
  if (lower === "ops") {
    return value.toFixed(3).replace(/^0\./, ".");
  }
  if (lower === "earnedrunaverage" || lower === "whip" || lower === "goalsagainstaverage") {
    return value.toFixed(2);
  }
  if (lower === "assistturnoverratio" || lower === "assistoverturnovers" || lower === "passingefficiency") {
    return value.toFixed(2);
  }
  if (
    /per(game|set|nine|attempt)$/.test(lower) ||
    /(scoringoffense|scoringdefense|totaloffense|totaldefense|rushingoffense|rushingdefense|passingoffense|passingdefense|netpunting)$/.test(
      lower,
    )
  ) {
    return value.toFixed(1);
  }
  if (
    /(scoringmargin|goalDifferential|reboundmargin|turnovermargin)$/i.test(key) ||
    /(average|averages)$/.test(lower)
  ) {
    return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(1);
  }
  return Number.isInteger(value)
    ? value.toLocaleString("en-US")
    : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Build display rows for the stats that are actually present. Missing keys and
 * non-finite values are skipped, never turned into zero.
 */
export function buildStatEntries(
  stats: Record<string, number | undefined | null> | undefined | null,
  keys?: string[],
): StatEntry[] {
  if (!stats) return [];
  const sourceKeys = keys ?? Object.keys(stats);
  const entries: StatEntry[] = [];
  for (const key of sourceKeys) {
    if (!(key in stats)) continue;
    const value = stats[key];
    const formatted = formatStatValue(key, value);
    if (formatted === null) continue;
    entries.push({ key, label: statLabel(key), value: value as number, formatted });
  }
  return entries;
}

interface SportCategoryConfig {
  groups: Array<{ id: string; label: string; keys: string[] }>;
}

const RECORD_KEYS = [
  "wins",
  "losses",
  "ties",
  "conferenceWins",
  "conferenceLosses",
  "conferenceTies",
  "winPercentage",
  "pointsFor",
  "pointsAgainst",
];

const FOOTBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "offense",
    label: "Offense",
    keys: [
      "scoringOffense",
      "totalOffense",
      "passingOffense",
      "rushingOffense",
      "thirdDownPercentage",
      "redZonePercentage",
    ],
  },
  {
    id: "defense",
    label: "Defense",
    keys: [
      "scoringDefense",
      "totalDefense",
      "passingDefense",
      "rushingDefense",
      "sacks",
      "tacklesForLoss",
      "turnoverMargin",
    ],
  },
  { id: "special-teams", label: "Special Teams", keys: ["netPunting"] },
];

const BASKETBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "offense",
    label: "Offense",
    keys: [
      "scoringOffense",
      "fieldGoalPercentage",
      "threePointPercentage",
      "freeThrowPercentage",
      "assistsPerGame",
      "turnoversPerGame",
      "assistTurnoverRatio",
    ],
  },
  {
    id: "defense",
    label: "Defense",
    keys: [
      "scoringDefense",
      "scoringMargin",
      "fieldGoalPercentageDefense",
      "threePointPercentageDefense",
      "stealsPerGame",
      "blocksPerGame",
    ],
  },
  { id: "rebounding", label: "Rebounding", keys: ["reboundsPerGame", "reboundMargin"] },
];

const BASEBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "batting",
    label: "Batting",
    keys: [
      "battingAverage",
      "onBasePercentage",
      "sluggingPercentage",
      "runsPerGame",
      "homeRuns",
      "hits",
      "runsBattedIn",
      "stolenBases",
    ],
  },
  { id: "pitching", label: "Pitching", keys: ["earnedRunAverage", "whip", "strikeoutsPerNine", "strikeouts"] },
  { id: "fielding", label: "Fielding", keys: ["fieldingPercentage"] },
];

const SOCCER_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "attack",
    label: "Attack",
    keys: [
      "goalsPerGame",
      "assistsPerGame",
      "pointsPerGame",
      "shotsPerGame",
      "shotsOnGoalPerGame",
      "cornerKicksPerGame",
    ],
  },
  {
    id: "defense",
    label: "Defense & Goalkeeping",
    keys: [
      "goalsAgainstAverage",
      "savePercentage",
      "shutoutPercentage",
      "goalDifferential",
      "foulsPerGame",
    ],
  },
];

const VOLLEYBALL_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  { id: "attack", label: "Attack", keys: ["hittingPercentage", "killsPerSet"] },
  { id: "setting-defense", label: "Setting & Defense", keys: ["assistsPerSet", "digsPerSet", "blocksPerSet", "acesPerSet"] },
  { id: "opponent", label: "Opponent", keys: ["opponentHittingPercentage"] },
];

const FIELD_HOCKEY_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "scoring",
    label: "Scoring",
    keys: ["goalsPerGame", "assistsPerGame", "pointsPerGame", "scoringMargin"],
  },
  {
    id: "defense",
    label: "Goalkeeping & Defense",
    keys: [
      "goalsAgainstAverage",
      "savesPerGame",
      "savePercentage",
      "penaltyCornersPerGame",
      "shutoutsPerGame",
    ],
  },
];

const LACROSSE_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "attack",
    label: "Attack",
    keys: ["goalsPerGame", "assistsPerGame", "pointsPerGame", "shotsPerGame", "freePositionPercentage"],
  },
  {
    id: "defense",
    label: "Defense & Possession",
    keys: [
      "goalsAgainstPerGame",
      "scoringMargin",
      "savePercentage",
      "causedTurnoversPerGame",
      "groundBallsPerGame",
      "drawControlsPerGame",
      "clearingPercentage",
    ],
  },
];

const RECORD_ONLY_GROUPS = [{ id: "record", label: "Record", keys: RECORD_KEYS }];

const WSWIM_TEAM_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "relays",
    label: "Relays",
    keys: [
      "swim200FreeRelaySeconds",
      "swim400FreeRelaySeconds",
      "swim800FreeRelaySeconds",
      "swim200MedleyRelaySeconds",
      "swim400MedleyRelaySeconds",
    ],
  },
];

const GYM_TEAM_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  {
    id: "totals",
    label: "Season Totals",
    keys: ["gymTeamAverage", "gymTeamHigh", "gymMeets"],
  },
  {
    id: "rankings",
    label: "Rankings",
    keys: ["gymTeamRank", "gymVaultRank", "gymBarsRank", "gymBeamRank", "gymFloorRank"],
  },
];

const GOLF_TEAM_GROUPS = [
  { id: "results", label: "Tournament Results", keys: ["golfEvents", "golfBestFinish", "golfWins", "golfTopFiveFinishes"] },
];

const ROWING_TEAM_GROUPS = [
  {
    id: "results",
    label: "Regatta Results",
    keys: ["rowingBoatResults", "rowingBoatWins", "rowingPodiumFinishes", "rowingBestFinish"],
  },
];

const WRESTLING_TEAM_GROUPS = [
  { id: "duals", label: "Dual Meets", keys: ["wrestlingDualWins", "wrestlingDualLosses", "wrestlingDualMeets"] },
  {
    id: "tournaments",
    label: "Tournaments",
    keys: ["wrestlingTournaments", "wrestlingTournamentPlacements", "wrestlingBestTournamentFinish"],
  },
];

const XC_TEAM_GROUPS = [
  {
    id: "xc",
    label: "Championship Results",
    keys: [
      "xcWomen6kTeamPlace",
      "xcWomen6kTeamScore",
      "xcWomen6kTeamTotalTimeSeconds",
      "xcWomen6kTeamAvgTimeSeconds",
      "xcMen8kTeamPlace",
      "xcMen8kTeamScore",
      "xcMen8kTeamTotalTimeSeconds",
      "xcMen8kTeamAvgTimeSeconds",
    ],
  },
];

const RECORD_WITH_STATS_GROUPS = [
  { id: "record", label: "Record", keys: RECORD_KEYS },
  { id: "statistics", label: "Statistics", keys: [] },
];

const SPORT_CATEGORIES: Record<string, SportCategoryConfig> = {
  football: { groups: FOOTBALL_GROUPS },
  mbball: { groups: BASKETBALL_GROUPS },
  wbball: { groups: BASKETBALL_GROUPS },
  baseball: { groups: BASEBALL_GROUPS },
  softball: { groups: BASEBALL_GROUPS },
  wsoc: { groups: SOCCER_GROUPS },
  msoccer: { groups: SOCCER_GROUPS },
  wvball: { groups: VOLLEYBALL_GROUPS },
  fhockey: { groups: FIELD_HOCKEY_GROUPS },
  wlax: { groups: LACROSSE_GROUPS },
  wrestling: { groups: WRESTLING_TEAM_GROUPS },
  gym: { groups: GYM_TEAM_GROUPS },
  mten: { groups: RECORD_WITH_STATS_GROUPS },
  wten: { groups: RECORD_WITH_STATS_GROUPS },
  wswim: { groups: WSWIM_TEAM_GROUPS },
  mgolf: { groups: GOLF_TEAM_GROUPS },
  wgolf: { groups: GOLF_TEAM_GROUPS },
  xc: { groups: XC_TEAM_GROUPS },
  rowing: { groups: ROWING_TEAM_GROUPS },
  mswim: { groups: RECORD_ONLY_GROUPS },
};

/**
 * Group one team's statistics under sport-specific categories. Only categories
 * with at least one reported number are returned. Any unexpected stat key is
 * added under "Other" so it is not lost.
 */
export function getTeamStatGroups(
  sportId: string,
  stats: Record<string, number | undefined | null> | undefined | null,
): StatGroup[] {
  if (!stats) return [];
  const config = SPORT_CATEGORIES[sportId] ?? { groups: RECORD_ONLY_GROUPS };
  const used = new Set<string>();
  const groups: StatGroup[] = [];

  for (const group of config.groups) {
    const entries = buildStatEntries(stats, group.keys);
    for (const entry of entries) used.add(entry.key);
    if (entries.length > 0) groups.push({ id: group.id, label: group.label, entries });
  }

  const extraKeys = Object.keys(stats).filter((key) => !used.has(key));
  const extraEntries = buildStatEntries(stats, extraKeys);
  if (extraEntries.length > 0) {
    groups.push({ id: "other", label: "Other", entries: extraEntries });
  }

  return groups;
}

interface PlayerGroupConfig {
  id: string;
  label: string;
  keys?: string[];
  prefixes?: string[];
}

const WRESTLING_PLAYER_GROUPS: PlayerGroupConfig[] = [
  {
    id: "record",
    label: "Record",
    keys: [
      "wrestlingOverallWins",
      "wrestlingOverallLosses",
      "wrestlingWinPercentage",
      "wrestlingDualWins",
      "wrestlingDualLosses",
      "wrestlingConferenceWins",
      "wrestlingConferenceLosses",
      "wrestlingTournamentWins",
      "wrestlingTournamentLosses",
      "wrestlingCareerWins",
      "wrestlingCareerLosses",
    ],
    prefixes: ["wrestlingoverall", "wrestlingdual", "wrestlingconference", "wrestlingtournament", "wrestlingcareer", "wrestlingwinpercentage"],
  },
  {
    id: "wins-by-type",
    label: "Wins by Type",
    keys: [
      "wrestlingBonusWins",
      "wrestlingFalls",
      "wrestlingTechnicalFalls",
      "wrestlingMajorDecisions",
      "wrestlingSuddenVictoryWins",
    ],
    prefixes: ["wrestlingbonuswins", "wrestlingfalls", "wrestlingtechnicalfalls", "wrestlingmajordecisions", "wrestlingsuddenvictory"],
  },
  {
    id: "match-stats",
    label: "Match Stats",
    prefixes: ["wrestlingtakedowns", "wrestlingnearfall", "wrestlingreversals", "wrestlingescapes", "wrestlingridingtime"],
  },
];

const TENNIS_PLAYER_GROUPS: PlayerGroupConfig[] = [
  {
    id: "singles",
    label: "Singles",
    keys: [
      "singlesOverallWins",
      "singlesOverallLosses",
      "singlesWinPercentage",
      "singlesDualWins",
      "singlesDualLosses",
      "singlesConferenceWins",
      "singlesConferenceLosses",
      "singlesTournamentWins",
      "singlesTournamentLosses",
    ],
    prefixes: ["singles"],
  },
  {
    id: "doubles",
    label: "Doubles",
    keys: [
      "doublesOverallWins",
      "doublesOverallLosses",
      "doublesWinPercentage",
      "doublesDualWins",
      "doublesDualLosses",
      "doublesConferenceWins",
      "doublesConferenceLosses",
      "doublesTournamentWins",
      "doublesTournamentLosses",
    ],
    prefixes: ["doubles"],
  },
];

const SWIM_PLAYER_GROUPS: PlayerGroupConfig[] = [
  {
    id: "freestyle",
    label: "Freestyle",
    keys: [
      "swim50FreeSeconds",
      "swim100FreeSeconds",
      "swim200FreeSeconds",
      "swim500FreeSeconds",
      "swim1000FreeSeconds",
      "swim1650FreeSeconds",
    ],
  },
  {
    id: "backstroke",
    label: "Backstroke",
    keys: ["swim50BackSeconds", "swim100BackSeconds", "swim200BackSeconds"],
  },
  {
    id: "breaststroke",
    label: "Breaststroke",
    keys: ["swim50BreastSeconds", "swim100BreastSeconds", "swim200BreastSeconds"],
  },
  {
    id: "butterfly-im",
    label: "Butterfly & IM",
    keys: [
      "swim50FlySeconds",
      "swim100FlySeconds",
      "swim200FlySeconds",
      "swim100IMSeconds",
      "swim200IMSeconds",
      "swim400IMSeconds",
    ],
  },
  {
    id: "diving",
    label: "Diving",
    keys: ["swim1MeterDivingPoints", "swim3MeterDivingPoints"],
  },
];

const TRACK_PLAYER_GROUPS: PlayerGroupConfig[] = [
  {
    id: "track-events",
    label: "Track Events",
    keys: [
      "track60mSeconds",
      "track60mHurdlesSeconds",
      "track100mSeconds",
      "track200mSeconds",
      "track400mSeconds",
      "track800mSeconds",
      "track1000mSeconds",
      "track1500mSeconds",
      "trackMileSeconds",
      "track3000mSeconds",
      "track3000mSteeplechaseSeconds",
      "track5000mSeconds",
      "track10000mSeconds",
    ],
  },
  {
    id: "field-events",
    label: "Field Events",
    keys: [
      "trackHighJumpMeters",
      "trackPoleVaultMeters",
      "trackLongJumpMeters",
      "trackTripleJumpMeters",
      "trackShotPutMeters",
      "trackWeightThrowMeters",
      "trackDiscusThrowMeters",
      "trackHammerThrowMeters",
      "trackJavelinThrowMeters",
    ],
  },
  {
    id: "combined-events",
    label: "Combined Events",
    keys: ["trackHeptathlonPoints", "trackPentathlonPoints", "trackDecathlonPoints"],
  },
  {
    id: "competition",
    label: "Season Activity",
    keys: ["trackIndoorMeets", "trackOutdoorMeets"],
  },
];

const XC_PLAYER_GROUPS: PlayerGroupConfig[] = [
  { id: "xc6k", label: "6K", prefixes: ["xc6k"] },
  { id: "xc8k", label: "8K", prefixes: ["xc8k"] },
];

const GOLF_PLAYER_GROUPS: PlayerGroupConfig[] = [
  {
    id: "scoring",
    label: "Scoring",
    keys: [
      "golfScoringAverage",
      "golfRoundsPlayed",
      "golfLowRound",
      "golfBestFinish",
      "golfEventsPlayed",
    ],
  },
];

const GYM_PLAYER_GROUPS: PlayerGroupConfig[] = [
  { id: "vault", label: "Vault", keys: ["gymVaultAverage", "gymVaultHigh"], prefixes: ["gymvault"] },
  { id: "bars", label: "Uneven Bars", keys: ["gymBarsAverage", "gymBarsHigh"], prefixes: ["gymbars"] },
  { id: "beam", label: "Balance Beam", keys: ["gymBeamAverage", "gymBeamHigh"], prefixes: ["gymbeam"] },
  { id: "floor", label: "Floor Exercise", keys: ["gymFloorAverage", "gymFloorHigh"], prefixes: ["gymfloor"] },
  { id: "all-around", label: "All-Around", keys: ["gymAllAroundAverage", "gymAllAroundHigh"], prefixes: ["gymallaround"] },
  { id: "meets", label: "Meets", keys: ["gymMeets"] },
];

// Player stat categories follow the school cumulative stat pages. Explicit
// keys keep important numbers first; prefixes catch the other keys those pages
// publish. Any remaining key goes under Other so nothing is dropped.
const PLAYER_GROUPS: Record<string, PlayerGroupConfig[]> = {
  football: [
    {
      id: "passing",
      label: "Passing",
      keys: ["passingYardsPerGame", "passingYards", "passingTouchdowns", "passingCompletions", "passingAttempts", "passingInterceptions", "passingEfficiency", "passingLong"],
      prefixes: ["passing"],
    },
    {
      id: "rushing",
      label: "Rushing",
      keys: ["rushingYardsPerGame", "rushingNet", "rushingAttempts", "rushingAverage", "rushingTouchdowns", "rushingGain", "rushingLoss", "rushingLong"],
      prefixes: ["rushing"],
    },
    {
      id: "receiving",
      label: "Receiving",
      keys: ["receivingYardsPerGame", "receivingYards", "receivingReceptions", "receivingAverage", "receivingTouchdowns", "receivingLong"],
      prefixes: ["receiving"],
    },
    {
      id: "defense",
      label: "Defense",
      keys: ["totalTackles", "defensiveTotal", "defensiveSolo", "defensiveAssists", "defensiveTacklesForLoss", "defensiveSacks", "defensiveInterceptions", "interceptionsPerGame", "defensivePassesDefended", "defensiveFumblesRecovered", "defensiveForcedFumbles"],
      prefixes: ["defensive", "tackle"],
    },
    {
      id: "special-teams",
      label: "Special Teams & Scoring",
      keys: ["scoringPoints", "scoringTouchdowns", "fieldGoalsMade", "fieldGoalMade", "fieldGoalAttempts", "fieldGoalsPercentage", "puntingAverage", "puntingYards", "puntingAttempts", "puntingLong", "puntingInside20", "kickoffAverage", "kickoffYards", "kickoffAttempts", "kickoffTouchbacks", "puntReturnAverage", "puntReturnYards", "puntReturns", "kickReturnAverage", "kickReturnYards", "kickReturns"],
      prefixes: ["punting", "fieldgoal", "kickoff", "puntreturn", "kickreturn", "scoring"],
    },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted"] },
  ],
  mbball: [
    {
      id: "scoring",
      label: "Scoring",
      keys: ["pointsPerGame", "points", "fieldGoalPercentage", "fieldGoalsPercentage", "threePointFieldGoalsPercentage", "freeThrowsPercentage", "fieldGoals", "fieldGoalsAttempted", "threePointFieldGoals", "threePointFieldGoalsAttempted", "freeThrows", "freeThrowsAttempted", "minutesPerGame", "minutesPlayed"],
      prefixes: ["point", "fieldgoal", "threepoint", "freethrow", "shot", "minute", "scoring"],
    },
    { id: "rebounding", label: "Rebounding", keys: ["reboundsPerGame", "rebounds", "offensiveRebounds", "defensiveRebounds"], prefixes: ["rebound"] },
    { id: "playmaking", label: "Playmaking", keys: ["assistsPerGame", "assists", "stealsPerGame", "steals", "turnovers", "assistOverTurnovers", "assistTurnoverRatio"], prefixes: ["assist", "steal", "turnover"] },
    { id: "defense", label: "Defense", keys: ["blocksPerGame", "blocks", "personalFouls", "fouls", "disqualifications"], prefixes: ["block", "foul", "disqualif"] },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted"] },
  ],
  wbball: [
    {
      id: "scoring",
      label: "Scoring",
      keys: ["pointsPerGame", "points", "fieldGoalPercentage", "fieldGoalsPercentage", "threePointFieldGoalsPercentage", "freeThrowsPercentage", "fieldGoals", "fieldGoalsAttempted", "threePointFieldGoals", "threePointFieldGoalsAttempted", "freeThrows", "freeThrowsAttempted", "minutesPerGame", "minutesPlayed"],
      prefixes: ["point", "fieldgoal", "threepoint", "freethrow", "shot", "minute", "scoring"],
    },
    { id: "rebounding", label: "Rebounding", keys: ["reboundsPerGame", "rebounds", "offensiveRebounds", "defensiveRebounds"], prefixes: ["rebound"] },
    { id: "playmaking", label: "Playmaking", keys: ["assistsPerGame", "assists", "stealsPerGame", "steals", "turnovers", "assistOverTurnovers", "assistTurnoverRatio"], prefixes: ["assist", "steal", "turnover"] },
    { id: "defense", label: "Defense", keys: ["blocksPerGame", "blocks", "personalFouls", "fouls", "disqualifications"], prefixes: ["block", "foul", "disqualif"] },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted"] },
  ],
  baseball: [
    {
      id: "batting",
      label: "Batting",
      keys: ["battingAverage", "onBasePercentage", "sluggingPercentage", "ops", "atBats", "totalPlateAppearances", "runs", "hits", "doubles", "triples", "homeRuns", "runsBattedIn", "totalBases", "walks", "strikeouts", "hittingStrikeouts", "stolenBases", "caughtStealing", "hitByPitch", "sacrificeFlies", "sacrificeHits", "groundedIntoDoublePlay", "pickedOff"],
      prefixes: ["batting", "hitting"],
    },
    {
      id: "pitching",
      label: "Pitching",
      keys: ["earnedRunAverage", "whip", "inningsPitched", "wins", "losses", "saves", "appearances", "completeGames", "shutouts", "hitsAllowed", "runsAllowed", "earnedRuns", "walksAllowed", "strikeoutsPerNine", "homeRunsAllowed", "wildPitches", "balks", "battersFaced", "pitchingStrikeouts", "pitchingPickedOff"],
      prefixes: ["pitching", "earnedrun", "whip", "innings", "strikeoutsper"],
    },
    { id: "fielding", label: "Fielding", keys: ["fieldingPercentage", "putouts", "assists", "errors", "chances", "doublePlays", "passedBalls", "fieldingStrikeouts", "fieldingPickedOff"], prefixes: ["fielding"] },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted"] },
  ],
  softball: [
    {
      id: "batting",
      label: "Batting",
      keys: ["battingAverage", "onBasePercentage", "sluggingPercentage", "ops", "atBats", "totalPlateAppearances", "runs", "hits", "doubles", "triples", "homeRuns", "runsBattedIn", "totalBases", "walks", "strikeouts", "hittingStrikeouts", "stolenBases", "caughtStealing", "hitByPitch", "sacrificeFlies", "sacrificeHits", "groundedIntoDoublePlay", "pickedOff"],
      prefixes: ["batting", "hitting"],
    },
    {
      id: "pitching",
      label: "Pitching",
      keys: ["earnedRunAverage", "whip", "inningsPitched", "wins", "losses", "saves", "appearances", "completeGames", "shutouts", "hitsAllowed", "runsAllowed", "earnedRuns", "walksAllowed", "strikeoutsPerNine", "homeRunsAllowed", "wildPitches", "balks", "battersFaced", "pitchingStrikeouts", "pitchingPickedOff"],
      prefixes: ["pitching", "earnedrun", "whip", "innings", "strikeoutsper"],
    },
    { id: "fielding", label: "Fielding", keys: ["fieldingPercentage", "putouts", "assists", "errors", "chances", "doublePlays", "passedBalls", "fieldingStrikeouts", "fieldingPickedOff"], prefixes: ["fielding"] },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted"] },
  ],
  wsoc: [
    {
      id: "goalkeeping",
      label: "Goalkeeping",
      keys: ["goalsAgainstAverage", "savePercentage", "saves", "savesPerGame", "goalsAgainst", "goalsAgainstPerGame", "shutouts", "shutoutPercentage", "shotsFaced"],
      prefixes: ["goalsagainst", "save", "shutout", "goalkeeper"],
    },
    {
      id: "attack",
      label: "Attack",
      keys: ["pointsPerGame", "points", "goals", "goalsPerGame", "assists", "assistsPerGame", "shots", "shotsPerGame", "shotsOnGoal", "shotsOnGoalPerGame", "shotsOnGoalPercentage", "shotPercentage", "gameWinningGoals"],
      prefixes: ["goal", "assist", "point", "shot", "gamewinning"],
    },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted", "minutesPlayed"] },
  ],
  fhockey: [
    {
      id: "goalkeeping",
      label: "Goalkeeping",
      keys: ["goalsAgainstAverage", "savePercentage", "saves", "savesPerGame", "goalsAgainst", "goalsAgainstPerGame", "shutouts", "shutoutPercentage", "defensiveSaves", "shotsFaced"],
      prefixes: ["goalsagainst", "save", "shutout", "goalkeeper", "defensivesave"],
    },
    {
      id: "attack",
      label: "Attack",
      keys: ["pointsPerGame", "points", "goals", "goalsPerGame", "assists", "assistsPerGame", "shots", "shotsPerGame", "shotsOnGoal", "shotsOnGoalPercentage", "shotPercentage", "gameWinningGoals", "penaltyCorners", "penaltyCornersPerGame"],
      prefixes: ["goal", "assist", "point", "shot", "gamewinning", "penaltycorner"],
    },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted", "minutesPlayed"] },
  ],
  wlax: [
    {
      id: "goalkeeping",
      label: "Goalkeeping",
      keys: ["goalsAgainstAverage", "savePercentage", "saves", "goalsAgainst", "goalsAgainstPerGame", "shotsFaced"],
      prefixes: ["goalsagainst", "save", "goalkeeper"],
    },
    {
      id: "attack",
      label: "Attack",
      keys: ["points", "goals", "assists", "shots", "shotsOnGoal", "shotPercentage", "freePositionGoals", "freePositionShots", "freePositionPercentage", "freePositionGoalsPerGame", "manUpGoals", "gameWinningGoals"],
      prefixes: ["goal", "assist", "point", "shot", "freeposition", "gamewinning", "manup"],
    },
    {
      id: "defense-possession",
      label: "Defense & Possession",
      keys: ["groundBalls", "groundBallsPerGame", "drawControls", "drawControlsPerGame", "causedTurnovers", "causedTurnoversPerGame", "turnovers", "clearingPercentage", "faceoffsWon"],
      prefixes: ["groundball", "drawcontrol", "causedturnover", "turnover", "clearing", "faceoff"],
    },
    { id: "games", label: "Games", keys: ["gamesPlayed", "gamesStarted", "minutesPlayed"] },
  ],
  wvball: [
    {
      id: "attack",
      label: "Attack",
      keys: ["pointsPerSet", "points", "killsPerSet", "kills", "hittingPercentage", "attackAttempts", "attackErrors", "attackPercentage"],
      prefixes: ["attack", "kill", "hitting", "point"],
    },
    {
      id: "setting-serving",
      label: "Setting & Serving",
      keys: ["assistsPerSet", "assists", "acesPerSet", "aces", "serviceAces", "serviceErrors"],
      prefixes: ["assist", "ace", "service"],
    },
    {
      id: "defense",
      label: "Defense",
      keys: ["digsPerSet", "digs", "blocksPerSet", "blocks", "blockSolos", "blockAssists", "receptionErrors"],
      prefixes: ["dig", "block", "reception"],
    },
    { id: "games", label: "Matches & Sets", keys: ["gamesPlayed", "matchesPlayed", "setsPlayed"] },
  ],
  wrestling: WRESTLING_PLAYER_GROUPS,
  mten: TENNIS_PLAYER_GROUPS,
  wten: TENNIS_PLAYER_GROUPS,
  wswim: SWIM_PLAYER_GROUPS,
  track: TRACK_PLAYER_GROUPS,
  xc: XC_PLAYER_GROUPS,
  mgolf: GOLF_PLAYER_GROUPS,
  wgolf: GOLF_PLAYER_GROUPS,
  gym: GYM_PLAYER_GROUPS,
};

/** True when a stat key belongs to one player group config. */
function matchesPlayerGroup(group: PlayerGroupConfig, key: string): boolean {
  if ((group.keys ?? []).includes(key)) return true;
  const lower = key.toLowerCase();
  return (group.prefixes ?? []).some((prefix) => lower.startsWith(prefix.toLowerCase()));
}

/**
 * Group one player's statistics under sport-specific categories. Every finite
 * number is placed exactly once; keys that no category claims go under Other.
 */
export function getPlayerStatGroups(
  sportId: string,
  stats: Record<string, number | undefined | null> | undefined | null,
): StatGroup[] {
  const entries = buildStatEntries(stats);
  if (entries.length === 0) return [];
  const config = PLAYER_GROUPS[sportId];
  if (!config) return [{ id: "statistics", label: "Statistics", entries }];
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const used = new Set<string>();
  const groups: StatGroup[] = [];
  for (const group of config) {
    const groupEntries = entries.filter(
      (entry) => !used.has(entry.key) && matchesPlayerGroup(group, entry.key),
    );
    for (const entry of groupEntries) used.add(entry.key);
    if (groupEntries.length > 0) {
      groups.push({ id: group.id, label: group.label, entries: groupEntries });
    }
  }
  const rest = entries.filter((entry) => !used.has(entry.key));
  if (rest.length > 0) groups.push({ id: "other", label: "Other", entries: rest });
  return groups;
}

/** Sortable current-season stat keys for one sport, in display group order. */
export function getPlayerStatSortKeys(
  sportId: string,
  players: Array<{ stats?: Record<string, number | undefined | null> | null }>,
): Array<{ key: string; label: string }> {
  const present = new Set<string>();
  for (const player of players ?? []) {
    for (const [key, value] of Object.entries(player.stats ?? {})) {
      if (typeof value === "number" && Number.isFinite(value)) present.add(key);
    }
  }
  if (present.size === 0) return [];
  const ordered: string[] = [];
  const seen = new Set<string>();
  const config = PLAYER_GROUPS[sportId];
  for (const group of config ?? []) {
    for (const key of Array.from(present)) {
      if (seen.has(key)) continue;
      if (matchesPlayerGroup(group, key)) {
        ordered.push(key);
        seen.add(key);
      }
    }
  }
  const remaining = Array.from(present).filter((key) => !seen.has(key));
  remaining.sort((a, b) => statLabel(a).localeCompare(statLabel(b)));
  return [...ordered, ...remaining].map((key) => ({ key, label: statLabel(key) }));
}

/**
 * Sort players by one current-season stat. Athletes with a reported number
 * come first, high to low (or low to high); athletes without a number keep
 * their order at the end and are never treated as zero.
 */
export function sortPlayersByStat<T extends { stats?: Record<string, number | undefined | null> | null }>(
  players: T[],
  statKey: string,
  direction: "asc" | "desc" = "desc",
): T[] {
  const factor = direction === "asc" ? 1 : -1;
  return players
    .map((player, index) => {
      const raw = player.stats?.[statKey];
      const value = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
      return { player, index, value };
    })
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      const diff = (a.value - b.value) * factor;
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map((item) => item.player);
}

/** Season wording for headers: "2026-27 season" or "2026 season". */
export function formatSeason(season: string | undefined | null): string {
  const text = String(season ?? "").trim();
  return text ? `${text} season` : "";
}

/** Full date and time for "Last successful data update", or "" when invalid. */
export function formatDataUpdateTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The newest valid update time, or null when none is recorded. */
export function latestUpdateTime(values: Array<string | null | undefined>): string | null {
  let latest: { raw: string; time: number } | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    if (!latest || time > latest.time) latest = { raw: value, time };
  }
  return latest?.raw ?? null;
}
