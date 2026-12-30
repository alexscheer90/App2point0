/**
 * Checks for #MSCnarios tiebreakers and scenario sharing.
 *
 * The football Championship Game has two berths. The conference clarification
 * says a team that earns a berth is removed and the process restarts at Step I
 * for every remaining eligible team. These checks cover three-, four- and
 * five-team ties, unresolved Step V cases, the seed 2-3 tie, basketball
 * regression cases and shared-link pick round trips.
 *
 * Run with `npx tsx scripts/verify-scenarios.ts`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as scenarioEngine from "../shared/scenarioEngine";
import * as scenarioRules from "../shared/scenarioRules";

type SportId = "football" | "mbball" | "wbball";
type TestTeam = { schoolId: string; name: string; conference: { wins: number; losses: number } };

function rulesFor(sportId: SportId) {
  const rules = scenarioRules.getScenarioRulesForSport(sportId);
  assert.ok(rules, `${sportId} rules exist`);
  return rules;
}

const testTeams = (records: Record<string, [number, number]>): TestTeam[] =>
  Object.entries(records).map(([schoolId, [wins, losses]]) => ({
    schoolId,
    name: schoolId,
    conference: { wins, losses },
  }));

const finalGame = (
  id: string,
  homeTeamId: string,
  awayTeamId: string,
  winnerId: string,
): scenarioEngine.ScenarioGame => ({
  id,
  date: "2026-12-01T00:00:00.000Z",
  homeTeamId,
  awayTeamId,
  status: "final",
  winnerId,
});

const scheduledGame = (
  id: string,
  homeTeamId: string,
  awayTeamId: string,
): scenarioEngine.ScenarioGame => ({
  id,
  date: "2027-01-02T00:00:00.000Z",
  homeTeamId,
  awayTeamId,
  status: "scheduled",
});

const evaluate = (
  sportId: SportId,
  records: Record<string, [number, number]>,
  games: scenarioEngine.ScenarioGame[],
  picks: scenarioEngine.ScenarioPickMap = {},
): scenarioEngine.ScenarioEvaluation =>
  scenarioEngine.evaluateScenario({
    rules: rulesFor(sportId),
    teams: testTeams(records),
    games,
    picks,
  });

const rowOf = (evaluation: scenarioEngine.ScenarioEvaluation, schoolId: string) => {
  const row = evaluation.rows.find((candidate) => candidate.schoolId === schoolId);
  assert.ok(row, `row for ${schoolId} exists`);
  return row;
};

const seedOrder = (evaluation: scenarioEngine.ScenarioEvaluation) =>
  evaluation.rows.map((row) => row.schoolId);

// ---------------------------------------------------------------------------
// 1. Rules cite the berth-by-berth procedure and the conference clarification.
// ---------------------------------------------------------------------------
const footballRules = rulesFor("football");
assert.equal(
  footballRules.rulesSource.url,
  "https://getsomemaction.com/sports/2025/11/12/FB_1112255434.aspx",
);
assert.equal(
  footballRules.clarificationSource?.url,
  "https://getsomemaction.com/news/2025/11/24/2025-mac-football-championship-game-tiebreakers.aspx",
  "the football rules cite the conference clarification",
);
const footballText = footballRules.tiebreakerSteps.join(" ");
assert.match(footballText, /berths are awarded one at a time/i);
assert.match(footballText, /restarts at Step I for all remaining eligible teams/i);
assert.match(footballRules.calculationNotes.join(" "), /Only the top two places/i);
console.log("ok - football rules cite the berth-by-berth clarification");

// ---------------------------------------------------------------------------
// 2. Football two-team tie: Step I head-to-head gives the two berths.
// ---------------------------------------------------------------------------
let fb = evaluate(
  "football",
  { alpha: [1, 0], beta: [1, 0] },
  [finalGame("f1", "alpha", "beta", "alpha")],
);
assert.deepEqual(seedOrder(fb), ["alpha", "beta"]);
assert.equal(rowOf(fb, "alpha").tieNote, "Tiebreaker: Step I — Head-to-head");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "beta").qualificationLabel, "MAC Championship Game (No. 2)");

// ---------------------------------------------------------------------------
// 3. Three-team tie: Step IV orders alpha > gamma > beta, but after alpha
//    earns berth 1 the process restarts at Step I for beta and gamma. Beta
//    beat gamma, so beta earns berth 2 instead of carrying the Step IV order.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [2, 1], beta: [2, 1], gamma: [2, 1], x: [2, 2], z: [1, 3], y: [0, 4] },
  [
    finalGame("t3-1", "alpha", "beta", "alpha"),
    finalGame("t3-2", "beta", "gamma", "beta"),
    finalGame("t3-3", "gamma", "alpha", "gamma"),
    finalGame("t3-4", "alpha", "x", "alpha"),
    finalGame("t3-5", "beta", "y", "beta"),
    finalGame("t3-6", "gamma", "z", "gamma"),
  ],
);
assert.deepEqual(seedOrder(fb), ["alpha", "beta", "gamma", "x", "z", "y"]);
assert.equal(rowOf(fb, "alpha").seedLabel, "1");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "alpha").tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
assert.equal(rowOf(fb, "beta").seedLabel, "2");
assert.equal(rowOf(fb, "beta").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "beta").tieNote, "Tiebreaker: Step I — Head-to-head");
assert.equal(rowOf(fb, "gamma").seedLabel, "3");
assert.equal(rowOf(fb, "gamma").qualifies, false);
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.equal(fb.tieGroups[0].resolved, true);
assert.match(fb.tieGroups[0].explanation, /restarts at Step I/i);
assert.equal(fb.championship?.high.label, "No. 1 alpha");
assert.equal(fb.championship?.low.label, "No. 2 beta");
console.log("ok - three-team tie awards berth 1 at Step IV and restarts at Step I for berth 2");

// ---------------------------------------------------------------------------
// 4. Three-team tie where Step I does not apply: Step II sweeper takes berth 1,
//    then the restarted process resolves berth 2 at Step IV.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [2, 1], beta: [2, 1], gamma: [2, 1], epsilon: [1, 2], zeta: [0, 3] },
  [
    finalGame("t4-1", "alpha", "beta", "alpha"),
    finalGame("t4-2", "alpha", "gamma", "alpha"),
    finalGame("t4-3", "beta", "epsilon", "beta"),
    finalGame("t4-4", "gamma", "zeta", "gamma"),
  ],
);
assert.deepEqual(seedOrder(fb).slice(0, 3), ["alpha", "beta", "gamma"]);
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "alpha").tieNote, "Tiebreaker: Step II — Defeated all other tied teams");
assert.equal(rowOf(fb, "beta").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "beta").tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.match(fb.tieGroups[0].explanation, /Step II/);
assert.match(fb.tieGroups[0].explanation, /Step IV/);
console.log("ok - three-team Step II sweeper advances and the remaining two restart for berth 2");

// ---------------------------------------------------------------------------
// 5. Three-team tie with Step III elimination: gamma lost to both tied teams
//    and is eliminated. Alpha wins the Step IV comparison for berth 1; beta is
//    the only eligible team left for berth 2; gamma finishes below both.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [1, 1], beta: [1, 1], gamma: [1, 1], x: [1, 2], y: [0, 3] },
  [
    finalGame("t5-1", "alpha", "gamma", "alpha"),
    finalGame("t5-2", "beta", "gamma", "beta"),
    finalGame("t5-3", "alpha", "x", "alpha"),
    finalGame("t5-4", "beta", "y", "beta"),
  ],
);
assert.deepEqual(seedOrder(fb), ["alpha", "beta", "gamma", "x", "y"]);
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "alpha").tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
assert.equal(rowOf(fb, "beta").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "gamma").seedLabel, "3");
assert.equal(rowOf(fb, "gamma").qualifies, false);
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.equal(rowOf(fb, "gamma").tieNote, "Tiebreaker: Step III — Eliminated (lost to all tied teams)");
assert.match(fb.tieGroups[0].explanation, /Step III/);
assert.match(fb.tieGroups[0].explanation, /only team left/i);
console.log("ok - three-team Step III elimination restarts the tie and does not reward the eliminated team");

// ---------------------------------------------------------------------------
// 6. Three-team round robin: all 1-1, equal opponent records, Step V needed.
//    The projection must not invent a winner or a seed order.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [1, 1], beta: [1, 1], gamma: [1, 1] },
  [
    finalGame("t6-1", "alpha", "beta", "alpha"),
    finalGame("t6-2", "beta", "gamma", "beta"),
    finalGame("t6-3", "gamma", "alpha", "gamma"),
  ],
);
assert.equal(fb.tieGroups.length, 1);
assert.equal(fb.tieGroups[0].resolved, false);
assert.match(fb.tieGroups[0].step, /SportSource/);
assert.match(fb.tieGroups[0].explanation, /Step V/);
for (const row of fb.rows) {
  assert.equal(row.seedStart, 1);
  assert.equal(row.seedEnd, 3);
  assert.equal(row.seedLabel, "T1");
  assert.equal(row.unresolvedTie, true);
  assert.equal(row.qualifies, null, "no team is marked as qualified when the berths are unresolved");
  assert.equal(row.qualificationLabel, "Tie for No. 2 — unresolved");
}
assert.equal(fb.championship?.high.tbd, true);
assert.equal(fb.championship?.low.tbd, true);
assert.deepEqual(fb.championship?.high.teamIds, ["alpha", "beta", "gamma"]);
assert.equal(fb.championship?.high.unresolvedSeed, true);
console.log("ok - three-team tie at Step V stays unresolved for the berths");

// ---------------------------------------------------------------------------
// 7. Tie for seed 2 only (seeds 2-4): one berth is available. Alpha wins it at
//    Step IV; beta beat gamma, so the restart gives beta seed 3 over gamma.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { delta: [3, 0], alpha: [2, 1], beta: [2, 1], gamma: [2, 1], x: [2, 2], z: [1, 3], y: [0, 4] },
  [
    finalGame("t7-1", "alpha", "beta", "alpha"),
    finalGame("t7-2", "beta", "gamma", "beta"),
    finalGame("t7-3", "gamma", "alpha", "gamma"),
    finalGame("t7-4", "alpha", "x", "alpha"),
    finalGame("t7-5", "beta", "y", "beta"),
    finalGame("t7-6", "gamma", "z", "gamma"),
  ],
);
assert.deepEqual(seedOrder(fb).slice(0, 4), ["delta", "alpha", "beta", "gamma"]);
assert.equal(rowOf(fb, "delta").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "alpha").seedLabel, "2");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "beta").qualificationLabel, "Outside top 2");
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.equal(fb.tieGroups[0].seedStart, 2);
assert.equal(fb.tieGroups[0].seedEnd, 4);
assert.equal(fb.tieGroups[0].resolved, true);
console.log("ok - tie for seed 2 awards one berth, then restarts for the remaining places");

// ---------------------------------------------------------------------------
// 8. Tie for seed 2 only, unresolved: all three tied teams are marked tied for
//    No. 2, none is shown as qualified, and delta keeps the No. 1 berth.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { delta: [2, 0], alpha: [1, 1], beta: [1, 1], gamma: [1, 1] },
  [
    finalGame("t8-1", "alpha", "beta", "alpha"),
    finalGame("t8-2", "beta", "gamma", "beta"),
    finalGame("t8-3", "gamma", "alpha", "gamma"),
  ],
);
assert.equal(rowOf(fb, "delta").seedLabel, "1");
assert.equal(rowOf(fb, "delta").qualificationLabel, "MAC Championship Game (No. 1)");
for (const id of ["alpha", "beta", "gamma"]) {
  const row = rowOf(fb, id);
  assert.equal(row.seedLabel, "T2");
  assert.equal(row.seedStart, 2);
  assert.equal(row.seedEnd, 4);
  assert.equal(row.qualifies, null);
  assert.equal(row.qualificationLabel, "Tie for No. 2 — unresolved");
}
assert.equal(fb.championship?.high.label, "No. 1 delta");
assert.equal(fb.championship?.low.label, "No. 2 — tie unresolved");
assert.deepEqual(fb.championship?.low.teamIds, ["alpha", "beta", "gamma"]);
console.log("ok - unresolved tie for seed 2 does not assign the second berth");

// ---------------------------------------------------------------------------
// 9. Four-team tie: Step IV ranks alpha > delta > gamma > beta. Alpha earns
//    berth 1 and delta earns berth 2 at Step IV. After delta is removed, beta
//    and gamma restart at Step I and beta beats gamma, so beta takes seed 3.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  {
    alpha: [1, 1],
    beta: [1, 1],
    gamma: [1, 1],
    delta: [1, 1],
    xa: [2, 3],
    xb: [0, 3],
    xc: [1, 3],
    xd: [1, 2],
  },
  [
    finalGame("t9-1", "alpha", "beta", "alpha"),
    finalGame("t9-2", "beta", "gamma", "beta"),
    finalGame("t9-3", "gamma", "delta", "gamma"),
    finalGame("t9-4", "delta", "alpha", "delta"),
    finalGame("t9-5", "alpha", "xa", "alpha"),
    finalGame("t9-6", "beta", "xb", "beta"),
    finalGame("t9-7", "gamma", "xc", "gamma"),
    finalGame("t9-8", "delta", "xd", "delta"),
  ],
);
assert.deepEqual(seedOrder(fb).slice(0, 4), ["alpha", "delta", "beta", "gamma"]);
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "delta").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "delta").tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
assert.equal(rowOf(fb, "beta").seedLabel, "3");
assert.equal(rowOf(fb, "beta").qualificationLabel, "Outside top 2");
assert.equal(rowOf(fb, "beta").tieNote, "Tiebreaker: Step I — Head-to-head");
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.equal(fb.tieGroups[0].resolved, true);
assert.match(fb.tieGroups[0].explanation, /restarts at Step I/i);
console.log("ok - four-team tie awards two berths and restarts for seeds 3 and 4");

// ---------------------------------------------------------------------------
// 10. Four-team tie where berth 1 resolves at Step II and berth 2 is a
//     three-team tie that needs Step V. None of the remaining three gets a
//     berth label.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [1, 1], beta: [1, 1], gamma: [1, 1], delta: [1, 1] },
  [
    finalGame("t10-1", "alpha", "beta", "alpha"),
    finalGame("t10-2", "alpha", "gamma", "alpha"),
    finalGame("t10-3", "alpha", "delta", "alpha"),
    finalGame("t10-4", "beta", "gamma", "beta"),
    finalGame("t10-5", "gamma", "delta", "gamma"),
  ],
);
assert.equal(rowOf(fb, "alpha").seedLabel, "1");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(fb.tieGroups[0].resolved, false);
assert.match(fb.tieGroups[0].step, /SportSource/);
for (const id of ["beta", "gamma", "delta"]) {
  const row = rowOf(fb, id);
  assert.equal(row.seedLabel, "T2");
  assert.equal(row.qualifies, null);
  assert.equal(row.qualificationLabel, "Tie for No. 2 — unresolved");
}
assert.match(fb.tieGroups[0].explanation, /Step II/);
assert.match(fb.tieGroups[0].explanation, /Step V/);
console.log("ok - four-team tie resolves berth 1 and flags the restarted three-team tie for No. 2");

// ---------------------------------------------------------------------------
// 11. Five-team tie, full round robin (every team 2-2 inside the group) with a
//     different outside opponent for each team. Step IV ranks
//     alpha > delta > epsilon > gamma > beta. Alpha earns berth 1. After the
//     restart at Step I, beta wins berth 2, gamma takes seed 3, delta seed 4
//     and epsilon seed 5. Seeds 3-5 are outside the top 2.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  {
    alpha: [3, 2],
    beta: [3, 2],
    gamma: [3, 2],
    delta: [3, 2],
    epsilon: [3, 2],
    x0: [2, 2],
    x1: [2, 3],
    x2: [1, 3],
    x3: [1, 4],
    x4: [0, 4],
  },
  [
    // Cyclic round robin: each team beats the next two in the list.
    finalGame("t11-1", "alpha", "beta", "alpha"),
    finalGame("t11-2", "alpha", "gamma", "alpha"),
    finalGame("t11-3", "beta", "gamma", "beta"),
    finalGame("t11-4", "beta", "delta", "beta"),
    finalGame("t11-5", "gamma", "delta", "gamma"),
    finalGame("t11-6", "gamma", "epsilon", "gamma"),
    finalGame("t11-7", "delta", "epsilon", "delta"),
    finalGame("t11-8", "delta", "alpha", "delta"),
    finalGame("t11-9", "epsilon", "alpha", "epsilon"),
    finalGame("t11-10", "epsilon", "beta", "epsilon"),
    // One outside win each, against opponents with different records.
    finalGame("t11-11", "alpha", "x0", "alpha"),
    finalGame("t11-12", "delta", "x1", "delta"),
    finalGame("t11-13", "epsilon", "x2", "epsilon"),
    finalGame("t11-14", "gamma", "x3", "gamma"),
    finalGame("t11-15", "beta", "x4", "beta"),
  ],
);
assert.deepEqual(seedOrder(fb).slice(0, 5), ["alpha", "beta", "gamma", "delta", "epsilon"]);
assert.equal(rowOf(fb, "alpha").seedLabel, "1");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(rowOf(fb, "alpha").tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
assert.equal(rowOf(fb, "beta").seedLabel, "2");
assert.equal(rowOf(fb, "beta").qualificationLabel, "MAC Championship Game (No. 2)");
assert.equal(rowOf(fb, "beta").tieNote, "Tiebreaker: Step I — Head-to-head");
assert.equal(rowOf(fb, "gamma").seedLabel, "3");
assert.equal(rowOf(fb, "gamma").qualificationLabel, "Outside top 2");
assert.equal(rowOf(fb, "delta").seedLabel, "4");
assert.equal(rowOf(fb, "delta").qualificationLabel, "Outside top 2");
assert.equal(rowOf(fb, "epsilon").seedLabel, "5");
assert.equal(rowOf(fb, "epsilon").qualificationLabel, "Outside top 2");
assert.equal(fb.tieGroups[0].resolved, true);
assert.match(fb.tieGroups[0].explanation, /Step IV/);
assert.match(fb.tieGroups[0].explanation, /restarts at Step I/i);
assert.equal(fb.championship?.high.label, "No. 1 alpha");
assert.equal(fb.championship?.low.label, "No. 2 beta");
console.log("ok - five-team tie awards both berths by restarting at Step I after each berth");

// ---------------------------------------------------------------------------
// 12. Five-team tie where alpha wins berth 1 at Step II and the remaining four
//     are tied through Step IV (Step V needed). No team gets berth 2.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [2, 1], beta: [2, 1], gamma: [2, 1], delta: [2, 1], epsilon: [2, 1] },
  [
    finalGame("t12-1", "alpha", "beta", "alpha"),
    finalGame("t12-2", "alpha", "gamma", "alpha"),
    finalGame("t12-3", "alpha", "delta", "alpha"),
    finalGame("t12-4", "alpha", "epsilon", "alpha"),
    finalGame("t12-5", "beta", "gamma", "beta"),
    finalGame("t12-6", "gamma", "delta", "gamma"),
    finalGame("t12-7", "delta", "epsilon", "delta"),
    finalGame("t12-8", "epsilon", "beta", "epsilon"),
  ],
);
assert.equal(rowOf(fb, "alpha").seedLabel, "1");
assert.equal(rowOf(fb, "alpha").qualificationLabel, "MAC Championship Game (No. 1)");
assert.equal(fb.tieGroups[0].resolved, false);
assert.match(fb.tieGroups[0].step, /SportSource/);
for (const id of ["beta", "gamma", "delta", "epsilon"]) {
  const row = rowOf(fb, id);
  assert.equal(row.seedLabel, "T2");
  assert.equal(row.seedStart, 2);
  assert.equal(row.seedEnd, 5);
  assert.equal(row.qualifies, null);
  assert.equal(row.qualificationLabel, "Tie for No. 2 — unresolved");
}
assert.match(fb.tieGroups[0].explanation, /Step II/);
assert.match(fb.tieGroups[0].explanation, /Step V/);
console.log("ok - five-team tie resolves one berth and leaves the restarted four-team tie unresolved");

// ---------------------------------------------------------------------------
// 13. Five-team cycle, all 1-1: Step V needed for the berths. All five stay
//     tied, none is marked qualified, and neither berth is assigned.
// ---------------------------------------------------------------------------
fb = evaluate(
  "football",
  { alpha: [1, 1], beta: [1, 1], gamma: [1, 1], delta: [1, 1], epsilon: [1, 1] },
  [
    finalGame("t13-1", "alpha", "beta", "alpha"),
    finalGame("t13-2", "beta", "gamma", "beta"),
    finalGame("t13-3", "gamma", "delta", "gamma"),
    finalGame("t13-4", "delta", "epsilon", "delta"),
    finalGame("t13-5", "epsilon", "alpha", "epsilon"),
  ],
);
assert.equal(fb.tieGroups.length, 1);
assert.equal(fb.tieGroups[0].resolved, false);
assert.match(fb.tieGroups[0].step, /SportSource/);
assert.ok(fb.rows.every((row) => row.seedLabel === "T1"));
assert.ok(fb.rows.every((row) => row.seedStart === 1 && row.seedEnd === 5));
assert.ok(fb.rows.every((row) => row.qualifies === null));
assert.ok(fb.rows.every((row) => row.qualificationLabel === "Tie for No. 2 — unresolved"));
assert.equal(fb.championship?.high.tbd, true);
assert.equal(fb.championship?.low.tbd, true);
assert.ok((fb.championship?.low.teamIds?.length ?? 0) === 5);
console.log("ok - five-team cycle at Step V leaves both berths unresolved");

// ---------------------------------------------------------------------------
// 14. Picks still add wins and losses, and final games are never changed.
// ---------------------------------------------------------------------------
const picked = evaluate(
  "football",
  { alpha: [2, 1], beta: [2, 1], gamma: [2, 1], delta: [2, 1] },
  [
    finalGame("p1", "alpha", "beta", "alpha"),
    scheduledGame("p2", "gamma", "delta"),
  ],
  { p1: "beta", p2: "gamma" },
);
assert.equal(picked.pickedGames, 1);
assert.equal(picked.unpickedGames, 0);
assert.equal(rowOf(picked, "alpha").wins, 2, "a pick on a final game is ignored");
assert.equal(rowOf(picked, "gamma").wins, 3);
assert.equal(rowOf(picked, "delta").losses, 2);

// ---------------------------------------------------------------------------
// 15. Basketball regression: two-team Step A, Step E multi-team order, the
//     2027 top-eight format labels and bracket, and the no-games state.
// ---------------------------------------------------------------------------
let bb = evaluate(
  "mbball",
  { alpha: [2, 0], beta: [2, 0] },
  [finalGame("b1", "alpha", "beta", "alpha")],
);
assert.deepEqual(seedOrder(bb), ["alpha", "beta"]);
assert.equal(rowOf(bb, "alpha").tieNote, "Tiebreaker: Step A — Head-to-head");
assert.equal(rowOf(bb, "alpha").qualificationLabel, "Top 8 · Semifinal bye");

bb = evaluate(
  "wbball",
  { alpha: [2, 1], beta: [2, 1], gamma: [2, 1] },
  [
    finalGame("b2", "alpha", "beta", "alpha"),
    finalGame("b3", "alpha", "gamma", "alpha"),
    finalGame("b4", "beta", "gamma", "beta"),
  ],
);
assert.deepEqual(seedOrder(bb), ["alpha", "beta", "gamma"]);
assert.ok(bb.rows.every((row) => row.tieNote === "Tiebreaker: Step E — Record among tied teams"));
assert.equal(rowOf(bb, "alpha").qualificationLabel, "Top 8 · Semifinal bye");
assert.equal(rowOf(bb, "beta").qualificationLabel, "Top 8 · Semifinal bye");
assert.equal(rowOf(bb, "gamma").qualificationLabel, "Top 8 · Quarterfinal bye");

bb = evaluate(
  "mbball",
  {
    t1: [9, 1],
    t2: [8, 1],
    t3: [7, 1],
    t4: [6, 1],
    t5: [5, 1],
    t6: [4, 1],
    t7: [3, 1],
    t8: [2, 1],
    t9: [1, 1],
    t10: [0, 1],
  },
  [],
);
const seed = (n: number) => bb.rows.find((row) => row.seedStart === n)!;
assert.equal(seed(1).qualificationLabel, "Top 8 · Semifinal bye");
assert.equal(seed(3).qualificationLabel, "Top 8 · Quarterfinal bye");
assert.equal(seed(5).qualificationLabel, "Top 8 · First round");
assert.equal(seed(9).qualificationLabel, "Outside top 8");
assert.equal(bb.bracket?.firstRound[0].high.label, "No. 5 t5");
assert.equal(bb.bracket?.firstRound[0].low.label, "No. 8 t8");
assert.equal(bb.bracket?.firstRound[1].high.label, "No. 6 t6");
assert.equal(bb.bracket?.championship.label, "Game 7 · Winner Game 5 vs Winner Game 6");

const wb = evaluate(
  "wbball",
  { alpha: [0, 0], beta: [0, 0], gamma: [0, 0] },
  [scheduledGame("w1", "alpha", "beta")],
);
assert.equal(wb.noConferenceGames, true);
assert.ok(wb.rows.every((row) => row.seedLabel === "—" && row.qualifies === null));
assert.ok(wb.bracket?.firstRound.every((game) => game.high.tbd && game.low.tbd));
console.log("ok - basketball tiebreakers and 2027 bracket still work");

// ---------------------------------------------------------------------------
// 16. Sharing helpers preserve the sport and picks across platforms, and the
//     scenario page builds the link from siteUrl() instead of the app origin.
// ---------------------------------------------------------------------------
const shareGames = [
  { id: "g1", homeTeamId: "alpha", awayTeamId: "beta" },
  { id: "g2", homeTeamId: "gamma", awayTeamId: "delta" },
];
const serializedPicks = scenarioEngine.serializeScenarioPicks(
  { g1: "alpha", g2: "delta", g3: "unknown" },
  shareGames,
);
assert.equal(serializedPicks, "g1:alpha,g2:delta");
assert.deepEqual(scenarioEngine.parseScenarioPicks(serializedPicks), {
  g1: "alpha",
  g2: "delta",
});
assert.deepEqual(scenarioEngine.parseScenarioPicks("bad,::,g1:"), {});

const shareParams = new URLSearchParams();
shareParams.set("sport", "football");
shareParams.set("picks", serializedPicks);
const reopened = new URLSearchParams(`?${shareParams.toString()}`);
assert.equal(reopened.get("sport"), "football");
assert.deepEqual(scenarioEngine.parseScenarioPicks(reopened.get("picks") ?? ""), {
  g1: "alpha",
  g2: "delta",
});

const pageSource = fs.readFileSync(
  path.resolve(import.meta.dirname, "../client/src/pages/ScenariosPage.tsx"),
  "utf8",
);
assert.ok(
  !pageSource.includes("window.location.origin"),
  "the scenario share link must not use the app's local origin",
);
assert.ok(
  pageSource.includes('siteUrl(`/scenarios?${params.toString()}`)'),
  "the scenario share link uses the public website siteUrl() helper",
);
assert.ok(pageSource.includes('params.set("sport", selectedSport)'));
assert.ok(pageSource.includes('params.set("picks", serialized)'));
assert.ok(pageSource.includes('queryParams.get("sport")'));
assert.ok(pageSource.includes('queryParams.get("picks")'));
assert.ok(
  pageSource.includes("conditional projection, not a guaranteed outcome") &&
    pageSource.includes("Unresolved tiebreakers remain") &&
    pageSource.includes("Standings warning") &&
    pageSource.includes("Data review notes"),
  "copied scenarios include conditional, unresolved-tie, and data-quality warnings",
);
console.log("ok - shared scenario links keep the sport and picks and use the public website address");

console.log("All scenario checks passed.");
