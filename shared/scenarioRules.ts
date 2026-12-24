/**
 * Official MAC rules used by #MSCnarios.
 *
 * Each rule set is tied to one season. When the effective window ends, the
 * scenarios page stops applying these rules until the next season's official
 * rules are added. This keeps old rules from being presented as current.
 *
 * Sources:
 * - Football tiebreaker: https://getsomemaction.com/sports/2025/11/12/FB_1112255434.aspx
 * - Football berth-by-berth clarification (2025 worked example):
 *   https://getsomemaction.com/news/2025/11/24/2025-mac-football-championship-game-tiebreakers.aspx
 * - Basketball tiebreakers: https://getsomemaction.com/sports/2023/2/24/BSK_0224232059.aspx
 * - 2027 basketball format: https://getsomemaction.com/news/2026/8/13/mac-announces-revised-format-for-2027-mens-womens-basketball-tournaments.aspx
 */

export type ScenarioSportId = "football" | "mbball" | "wbball";
export type ScenarioFormat = "football-championship" | "basketball-tournament-8";

export type ScenarioSource = {
  id: string;
  title: string;
  url: string;
  note: string;
};

export type ScenarioRules = {
  sportId: ScenarioSportId;
  /** Season shown in the app, e.g. "2026" or "2026-27". */
  seasonLabel: string;
  format: ScenarioFormat;
  qualifiers: number;
  /** Window in which these rules may be applied as the current rules. */
  effectiveFrom: string;
  effectiveTo: string;
  rulesSource: ScenarioSource;
  formatSource: ScenarioSource;
  scheduleSource: ScenarioSource;
  /** Optional conference clarification of how the rules are applied. */
  clarificationSource?: ScenarioSource;
  tiebreakerSteps: string[];
  unresolvedNote: string;
  calculationNotes: string[];
};

const FOOTBALL_RULES_SOURCE: ScenarioSource = {
  id: "mac-football-tiebreaker",
  title: "MAC Football Championship Tiebreaker",
  url: "https://getsomemaction.com/sports/2025/11/12/FB_1112255434.aspx",
  note: "Official conference page linked from the 2026 MAC Football Championship page.",
};

const FOOTBALL_FORMAT_SOURCE: ScenarioSource = {
  id: "mac-football-championship-2026",
  title: "2026 MAC Football Championship",
  url: "https://getsomemaction.com/feature/26-FB-Championship?path=football",
  note: "The top two teams in conference winning percentage play in the MAC Championship Game.",
};

const FOOTBALL_CLARIFICATION_SOURCE: ScenarioSource = {
  id: "mac-football-tiebreaker-clarification-2025",
  title: "MAC Football Championship Game Tiebreakers (Nov. 24, 2025)",
  url: "https://getsomemaction.com/news/2025/11/24/2025-mac-football-championship-game-tiebreakers.aspx",
  note: "Conference worked example of awarding one berth at a time: Miami clinched a berth at tiebreaker Step #3. After each berth, the process restarts at Step I for the remaining eligible teams.",
};

const BASKETBALL_RULES_SOURCE: ScenarioSource = {
  id: "mac-basketball-tiebreakers",
  title: "MAC Basketball Tiebreakers",
  url: "https://getsomemaction.com/sports/2023/2/24/BSK_0224232059.aspx",
  note: "Official conference tiebreaker procedure for men's and women's basketball seeding.",
};

const BASKETBALL_FORMAT_SOURCE: ScenarioSource = {
  id: "mac-basketball-format-2027",
  title: "2027 MAC Men's & Women's Basketball Tournament Format",
  url: "https://getsomemaction.com/news/2026/8/13/mac-announces-revised-format-for-2027-mens-womens-basketball-tournaments.aspx",
  note: "Top eight teams qualify. Seeds 1 and 2 get semifinal byes; seeds 3 and 4 get quarterfinal byes.",
};

const MBB_SCHEDULE_SOURCE: ScenarioSource = {
  id: "mac-mbball-schedule-2027",
  title: "2026-27 MAC Men's Basketball Conference Schedule",
  url: "https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-mens-basketball-conference-schedule.aspx",
  note: "Teams play 22 conference games. The regular season ends March 5, 2027.",
};

const WBB_SCHEDULE_SOURCE: ScenarioSource = {
  id: "mac-wbball-schedule-2027",
  title: "2026-27 MAC Women's Basketball Conference Schedule",
  url: "https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-womens-basketball-conference-schedule.aspx",
  note: "Teams play 18 conference games. The regular season ends March 6, 2027.",
};

const BASKETBALL_STEPS = [
  "Two teams: A. Head-to-head competition.",
  "Two teams: B. Winning percentage against ranked conference teams, top to bottom, against common opponents regardless of the number of times played.",
  "Two teams: C. Coin flip.",
  "Three or more teams: E. Total won-lost record (winning percentage) of games played among the tied teams.",
  "Three or more teams: F. The two-team tiebreaker goes into effect once the tie is reduced to two teams.",
];

export const SCENARIO_RULES: ScenarioRules[] = [
  {
    sportId: "football",
    seasonLabel: "2026",
    format: "football-championship",
    qualifiers: 2,
    effectiveFrom: "2026-07-01T00:00:00.000Z",
    effectiveTo: "2027-06-30T23:59:59.999Z",
    rulesSource: FOOTBALL_RULES_SOURCE,
    formatSource: FOOTBALL_FORMAT_SOURCE,
    clarificationSource: FOOTBALL_CLARIFICATION_SOURCE,
    scheduleSource: {
      id: "mac-football-schedule-2026",
      title: "2026 MAC Football Schedule",
      url: "https://getsomemaction.com/news/2026/3/24/2026-mac-football-schedule-released.aspx",
      note: "Conference games only count toward the MAC standings.",
    },
    tiebreakerSteps: [
      "I. Head-to-head result among tied teams.",
      "II. If not all common opponents, whoever defeated all other tied teams.",
      "III. If not applicable, eliminate any team that lost to all other tied teams.",
      "IV. Combined win percentage of conference opponents.",
      "V. SportSource Analytics Team Rating Score.",
      "VI. Commissioner draw / coin toss.",
      "Berths are awarded one at a time. After a team earns a Championship Game berth, it is removed and the process restarts at Step I for all remaining eligible teams.",
      "As teams are eliminated, cycle back to Step I and work through the tiebreaker for all remaining teams.",
    ],
    unresolvedNote:
      "Step V needs the SportSource Analytics Team Rating Score, which is not in public data feeds. A tie that reaches Step V is flagged unresolved; no berth or place is assigned until the conference applies Step V or VI.",
    calculationNotes: [
      "Step IV uses each tied team's conference opponents and their projected conference winning percentage from the games that are final or picked.",
      "Only the top two places earn MAC Championship Game berths. Each berth is awarded on its own: after a team earns one, the restarted process starts again at Step I for every remaining eligible team, so a later berth or place can differ from carrying a full-step order forward.",
      "Teams left tied at Step V need the SportSource Analytics Team Rating Score or the Commissioner's decision. They stay flagged unresolved instead of picking an arbitrary winner.",
    ],
  },
  {
    sportId: "mbball",
    seasonLabel: "2026-27",
    format: "basketball-tournament-8",
    qualifiers: 8,
    effectiveFrom: "2026-07-01T00:00:00.000Z",
    effectiveTo: "2027-06-30T23:59:59.999Z",
    rulesSource: BASKETBALL_RULES_SOURCE,
    formatSource: BASKETBALL_FORMAT_SOURCE,
    scheduleSource: MBB_SCHEDULE_SOURCE,
    tiebreakerSteps: BASKETBALL_STEPS,
    unresolvedNote:
      "A tie that reaches the coin flip is flagged unresolved. When three or more teams are still tied after Step E, the published page applies the two-team procedure only when two teams remain tied, so the conference coin flip decides.",
    calculationNotes: [
      "Step B compares each tied team's winning percentage against common conference opponents in order of their projected conference finish, top to bottom.",
      "Step B uses winning percentage, not raw record, because teams may play common opponents a different number of times.",
      "Unpicked remaining games are not counted. Pick all games that affect a tie before relying on its projection.",
    ],
  },
  {
    sportId: "wbball",
    seasonLabel: "2026-27",
    format: "basketball-tournament-8",
    qualifiers: 8,
    effectiveFrom: "2026-07-01T00:00:00.000Z",
    effectiveTo: "2027-06-30T23:59:59.999Z",
    rulesSource: BASKETBALL_RULES_SOURCE,
    formatSource: BASKETBALL_FORMAT_SOURCE,
    scheduleSource: WBB_SCHEDULE_SOURCE,
    tiebreakerSteps: BASKETBALL_STEPS,
    unresolvedNote:
      "A tie that reaches the coin flip is flagged unresolved. When three or more teams are still tied after Step E, the published page applies the two-team procedure only when two teams remain tied, so the conference coin flip decides.",
    calculationNotes: [
      "Step B compares each tied team's winning percentage against common conference opponents in order of their projected conference finish, top to bottom.",
      "Step B uses winning percentage, not raw record, because teams may play common opponents a different number of times.",
      "Unpicked remaining games are not counted. Pick all games that affect a tie before relying on its projection.",
    ],
  },
];

/**
 * The rules for a sport in the current season. Returns null when no sourced,
 * season-current rule set exists, so the caller can show standings only.
 */
export function getScenarioRules(
  sportId: string,
  now: Date = new Date(),
): ScenarioRules | null {
  const time = now.getTime();
  return (
    SCENARIO_RULES.find(
      (rules) =>
        rules.sportId === sportId &&
        time >= Date.parse(rules.effectiveFrom) &&
        time <= Date.parse(rules.effectiveTo),
    ) ?? null
  );
}

/** The latest sourced rule set for a sport, even if it is out of season. */
export function getScenarioRulesForSport(sportId: string): ScenarioRules | null {
  return SCENARIO_RULES.find((rules) => rules.sportId === sportId) ?? null;
}
