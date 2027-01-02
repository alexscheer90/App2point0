/**
 * Offline regression checks for the football rivalry expansion.
 *
 * Verifies scope (12 full MAC members + Sacramento State, football only),
 * existing MAC rivalry data, external opponent separation and colors/logos,
 * source and verification metadata, no missing records shown as 0-0, sport
 * and school filters, favorite priority, and the sport-aware history importer.
 * No external network is used.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { macRivalries } from "../client/src/data/macRivalries";
import { macRivalryHistory, rivalryHistoryMeta } from "../client/src/data/macRivalryHistory";
import { espnTeamLogos } from "../client/src/data/espnTeamLogos";
import { rivalryOpponents, rivalryOpponentsById } from "../client/src/data/rivalryOpponents";
import { MAC_FULL_MEMBER_IDS } from "../shared/conferenceMembership";
import { rivalrySchema } from "../shared/schema";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string): string => readFileSync(path.join(root, relative), "utf8");
let checks = 0;
const check = (condition: unknown, message: string): void => {
  assert.ok(condition, message);
  checks += 1;
};
const includes = (label: string, source: string, needles: string[]): void => {
  for (const needle of needles) check(source.includes(needle), `${label} should include: ${needle}`);
};

const fullMemberIds = new Set<string>(MAC_FULL_MEMBER_IDS);
const featureIds = new Set<string>([...MAC_FULL_MEMBER_IDS, "sacramentostate"]);
const SCOPE_IDS = new Set(["active", "intermittent", "dormant", "historical"]);
const CATEGORY_IDS = new Set(["trophy", "regional", "historical", "former-conference"]);
const RECORD_IDS = new Set(["complete", "partial", "conflicting", "unavailable"]);

// 1. The 8 existing MAC football rivalries keep their exact published data.
const existingMac: Record<
  string,
  {
    name: string;
    team1Id: string;
    team2Id: string;
    team3Id?: string;
    wins: [number, number, number?, number?];
    trophyName?: string;
    firstGame: string;
    lastPlayed?: string;
    lastGameId?: string;
  }
> = {
  "anniversary-award": {
    name: "Anniversary Award",
    team1Id: "bowlinggreen",
    team2Id: "kentstate",
    wins: [63, 25, undefined, 6],
    trophyName: "Anniversary Award",
    firstGame: "1920-11-06",
  },
  "battle-of-i75": {
    name: "Battle of I-75",
    team1Id: "toledo",
    team2Id: "bowlinggreen",
    wins: [44, 43, undefined, 4],
    trophyName: "I-75 Trophy",
    firstGame: "1919-10-03",
    lastGameId: "game1",
  },
  "battle-of-the-bricks": {
    name: "Battle of the Bricks",
    team1Id: "miamioh",
    team2Id: "ohio",
    wins: [55, 41, undefined, 2],
    firstGame: "1908-11-28",
  },
  "flagship-cup": {
    name: "Flagship Cup",
    team1Id: "buffalo",
    team2Id: "massachusetts",
    wins: [11, 6, undefined, 0],
    trophyName: "Flagship Cup",
    firstGame: "1964-10-03",
    lastPlayed: "2026",
  },
  "wagon-wheel": {
    name: "Battle for the Wagon Wheel",
    team1Id: "akron",
    team2Id: "kentstate",
    wins: [15, 12, undefined, 0],
    trophyName: "Wagon Wheel",
    firstGame: "1923-11-09",
  },
  "red-bird-rivalry": {
    name: "Red Bird Rivalry",
    team1Id: "ballstate",
    team2Id: "miamioh",
    wins: [13, 25, undefined, 1],
    firstGame: "1931-10-03",
  },
  "michigan-mac": {
    name: "Michigan MAC Trophy",
    team1Id: "centralmichigan",
    team2Id: "westernmichigan",
    team3Id: "easternmichigan",
    wins: [23, 26, 16, 0],
    trophyName: "Michigan MAC Trophy",
    firstGame: "1907-10-16",
  },
  "victory-cannon": {
    name: "Victory Cannon",
    team1Id: "centralmichigan",
    team2Id: "westernmichigan",
    wins: [40, 55, undefined, 2],
    trophyName: "Victory Cannon",
    firstGame: "1907-10-16",
  },
};

const byId = new Map(macRivalries.map((rivalry) => [rivalry.id, rivalry]));
for (const [id, expected] of Object.entries(existingMac)) {
  const actual = byId.get(id);
  check(Boolean(actual), `existing MAC rivalry ${id} should remain`);
  if (!actual) continue;
  check(actual.name === expected.name, `${id} name changed`);
  check(actual.team1Id === expected.team1Id && actual.team2Id === expected.team2Id, `${id} teams changed`);
  check(actual.team3Id === expected.team3Id, `${id} third team changed`);
  check(actual.series !== undefined, `${id} series should remain`);
  check(actual.series?.team1Wins === expected.wins[0], `${id} team1 wins changed`);
  check(actual.series?.team2Wins === expected.wins[1], `${id} team2 wins changed`);
  check(actual.series?.team3Wins === expected.wins[2], `${id} team3 wins changed`);
  check(actual.series?.ties === expected.wins[3], `${id} ties changed`);
  check(actual.trophyName === expected.trophyName, `${id} trophy changed`);
  check(actual.firstGame === expected.firstGame, `${id} first game changed`);
  check(actual.lastPlayed === expected.lastPlayed, `${id} last played changed`);
  check(actual.lastGameId === expected.lastGameId, `${id} last game id changed`);
  check(actual.recordStatus === undefined, `${id} should keep its original record handling`);
  check(actual.scope === undefined, `${id} should keep its original scope handling`);
  check((macRivalryHistory[id] ?? []).length > 0, `${id} should keep its game archive rows`);
  check(rivalryHistoryMeta[id]?.sportId === "football", `${id} should keep football history metadata`);
  check((rivalryHistoryMeta[id]?.sourceUrls.length ?? 0) > 0, `${id} history metadata should include source URLs`);
}

// 2. Global schema and scope checks.
check(macRivalries.length === 26, "expected 8 MAC and 18 non-conference football rivalries");
check(new Set(macRivalries.map((r) => r.id)).size === macRivalries.length, "rivalry ids must be unique");
let nonConCount = 0;
for (const raw of macRivalries) {
  const parsed = rivalrySchema.safeParse(raw);
  check(parsed.success, `rivalry ${raw.id} should match the extended schema`);
  const rivalry = raw;
  check((rivalry.sportId ?? "football") === "football", `${rivalry.id} should be football only`);
  const bothFull = fullMemberIds.has(rivalry.team1Id) && fullMemberIds.has(rivalry.team2Id);
  const declaredScope = rivalry.scope ?? (bothFull ? "mac" : "non-conference");
  if (declaredScope === "mac") {
    check(bothFull, `${rivalry.id} MAC rivalry must have two full MAC members`);
  } else {
    nonConCount += 1;
    const ids = [rivalry.team1Id, rivalry.team2Id, rivalry.team3Id].filter(Boolean) as string[];
    check(ids.some((id) => featureIds.has(id)), `${rivalry.id} non-conference rivalry needs a full member or Sacramento State`);
    check(ids.some((id) => !featureIds.has(id)), `${rivalry.id} non-conference rivalry needs an outside opponent`);
    check(SCOPE_IDS.has(rivalry.status ?? ""), `${rivalry.id} needs a valid status`);
    check(CATEGORY_IDS.has(rivalry.category ?? ""), `${rivalry.id} needs a valid category`);
    check(rivalry.verifiedAt === "2027-01-02", `${rivalry.id} needs a verification date`);
    check((rivalry.sources?.length ?? 0) > 0, `${rivalry.id} needs source URLs`);
    for (const source of rivalry.sources ?? []) {
      check(source.url.startsWith("https://") || source.url.startsWith("http://"), `${rivalry.id} source URL should be a web URL`);
      check(source.verifiedAt === "2027-01-02", `${rivalry.id} source needs a verification date`);
      check(source.title.length > 3, `${rivalry.id} source needs a title`);
    }
    const recordStatus = rivalry.recordStatus ?? (rivalry.series ? "complete" : "unavailable");
    check(RECORD_IDS.has(recordStatus), `${rivalry.id} needs a valid record status`);
    if (recordStatus === "conflicting" || recordStatus === "unavailable" || recordStatus === "partial") {
      check(rivalry.series === undefined, `${rivalry.id} incomplete/conflicting record must not publish a full series total`);
      check(Boolean(rivalry.recordNote), `${rivalry.id} must explain its record limitation`);
    }
    if (recordStatus === "complete") {
      check(rivalry.series !== undefined, `${rivalry.id} complete record needs verified series numbers`);
      const s = rivalry.series!;
      check(s.team1Wins + s.team2Wins + (s.team3Wins ?? 0) + s.ties > 0, `${rivalry.id} series total should be positive`);
    }
  }
}
check(nonConCount === 18, `expected 18 non-conference rivalry entries, got ${nonConCount}`);
for (const removedId of ["ball-state-butler", "central-michigan-western-illinois", "eastern-michigan-illinois-state"]) {
  check(!byId.has(removedId), `${removedId} should stay removed: it is a former conference series, not a verified rivalry`);
}

// 3. Classification and separation of external opponents.
const membershipById = new Map(rivalryOpponents.map((opponent) => [opponent.id, opponent]));
check(membershipById.get("marshall")?.membership === "former-mac", "Marshall should be classified as a former MAC member");
check(membershipById.get("northernillinois")?.membership === "former-mac", "Northern Illinois should be classified as a former MAC member");
check(membershipById.get("youngstownstate")?.membership === "mac-affiliate", "Youngstown State should be classified as a MAC affiliate only");
check(membershipById.get("youngstownstate")?.membershipLabel.includes("lacrosse"), "Youngstown State should be labeled as a women's lacrosse affiliate");
check(membershipById.get("youngstownstate")?.membershipNote.includes("Not a MAC football member"), "Youngstown State football affiliation must be clear");
check(membershipById.get("boston-college")?.membership === "non-mac", "Boston College should be a non-MAC opponent");
check(membershipById.get("connecticut")?.membership === "non-mac", "Connecticut should be a non-MAC opponent, not a former MAC member");
check(membershipById.get("connecticut")?.membershipNote.includes("never been a MAC football member"), "Connecticut classification must state it was never a MAC football member");
const macSchoolsSource = read("client/src/data/macSchools.ts");
for (const opponent of rivalryOpponents) {
  check(/^#[0-9a-f]{6}$/i.test(opponent.primaryColor), `${opponent.id} needs a verified hex primary color`);
  check(/^#[0-9a-f]{6}$/i.test(opponent.secondaryColor), `${opponent.id} needs a verified hex secondary color`);
  check(opponent.membershipNote.length > 10, `${opponent.id} needs a classification note`);
  check(opponent.footballConference.length > 2, `${opponent.id} needs a football conference`);
  const key = opponent.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (opponent.logoUrl.startsWith("/")) {
    check(existsSync(path.join(root, "public", opponent.logoUrl)), `${opponent.id} local logo should exist: ${opponent.logoUrl}`);
  } else {
    check(
      opponent.logoUrl === espnTeamLogos[key],
      `${opponent.id} should use the full-name ESPN logo (${key}), not a shorter school name fallback`,
    );
    check(Boolean(espnTeamLogos[key]), `${opponent.id} should reuse an existing ESPN logo (${key})`);
  }
  if (opponent.id === "youngstownstate") {
    check(/id: "youngstownstate"[\s\S]*?affiliate: true/.test(macSchoolsSource), "Youngstown State must stay an affiliate in macSchools");
  } else {
    check(!macSchoolsSource.includes(`id: "${opponent.id}"`), `${opponent.id} must not appear in macSchools`);
  }
}
for (const id of ["boston-college", "connecticut", "cincinnati", "youngstownstate", "marshall", "indiana-state", "northernillinois", "new-hampshire", "maine", "rhode-island", "holy-cross", "uc-davis", "cal-poly"]) {
  check(rivalryOpponentsById.has(id), `external opponent directory should include ${id}`);
}
for (const id of ["butler", "western-illinois", "illinois-state"]) {
  check(!rivalryOpponentsById.has(id), `unused non-rivalry opponent ${id} should stay out of the directory`);
}
check(rivalryOpponents.length === 13, `expected 13 external opponents, got ${rivalryOpponents.length}`);
check(
  rivalryOpponentsById.get("indiana-state")?.logoUrl === "https://a.espncdn.com/i/teamlogos/ncaa/500/282.png",
  "Indiana State must use the Sycamores logo (ESPN 282), not the Indiana Hoosiers logo",
);
for (const opponent of rivalryOpponents) {
  check(!/\/(indiana|illinois)\.(png|webp|svg)$/i.test(opponent.logoUrl), `${opponent.id} must not use another school's logo`);
}

// 4. Every full member plus Sacramento State has a documented football outcome
//    (Buffalo: no qualified non-conference football rivalry found).
const covered = new Set<string>();
for (const rivalry of macRivalries) {
  if ((rivalry.scope ?? "") !== "non-conference") continue;
  for (const id of [rivalry.team1Id, rivalry.team2Id]) {
    if (featureIds.has(id)) covered.add(id);
  }
}
const noNonConRival = new Set(["buffalo", "centralmichigan", "easternmichigan"]);
for (const id of MAC_FULL_MEMBER_IDS) {
  if (noNonConRival.has(id)) continue;
  check(covered.has(id), `${id} should have at least one verified non-conference football rivalry`);
}
check(covered.has("sacramentostate"), "Sacramento State should have a non-conference football rivalry");
for (const id of noNonConRival) {
  check(!covered.has(id), `${id} should not have an unsupported non-conference rivalry`);
}

// 5. Incomplete or disputed records are identified and explained.
for (const id of ["ball-state-northern-illinois", "ohio-marshall", "umass-rhode-island"]) {
  const rivalry = byId.get(id);
  check(rivalry?.recordStatus === "conflicting", `${id} should be marked conflicting`);
  check(rivalry?.series === undefined, `${id} should not publish an unverified series`);
  check(Boolean(rivalry?.recordNote?.includes("conflict")), `${id} should explain the conflict`);
}
const westernMichiganMarshall = byId.get("western-michigan-marshall");
check(westernMichiganMarshall?.status === "dormant", "western-michigan-marshall should be dormant");
check(Boolean(westernMichiganMarshall?.recordNote?.includes("differ on the first meeting")), "western-michigan-marshall should note its first-meeting discrepancy");
const steelTire = byId.get("akron-youngstown-state");
check(steelTire?.name === "Steel Tire Rivalry", "Akron-Youngstown State should use the Steel Tire Rivalry name");
check(steelTire?.trophyName === "Steel Tire", "Akron-Youngstown State should name the Steel Tire trophy");
check(steelTire?.category === "trophy", "Akron-Youngstown State should be a trophy rivalry");
check((steelTire?.series?.team1Wins ?? 0) + (steelTire?.series?.team2Wins ?? 0) + (steelTire?.series?.ties ?? 0) === 35, "Steel Tire series should total 35 meetings");
check(Boolean(steelTire?.sources?.some((s) => s.url.includes("businessjournaldaily.com"))), "Steel Tire should cite the Steel Tire Trophy source");
const schwebel = byId.get("kent-state-youngstown-state");
check(schwebel?.name === "Schwebel Challenge Series", "Kent State-Youngstown State should use the Schwebel Challenge Series name");
check(schwebel?.trophyName === "Schwebel Challenge Series Trophy", "Kent State-Youngstown State should name the Schwebel trophy");
check(schwebel?.category === "trophy", "Kent State-Youngstown State should be a trophy rivalry");
check(Boolean(schwebel?.description?.includes("Northeast Ohio rival")), "Kent State-Youngstown State should explain the official rivalry label");
for (const id of ["causeway-classic", "sacramento-state-cal-poly"]) {
  const rivalry = byId.get(id);
  check(rivalry?.scope === "non-conference", `${id} should be a non-conference rivalry after Sacramento State joined MAC football`);
  check(rivalry?.status === "dormant", `${id} should be dormant with no scheduled future game`);
  check(rivalry?.category === "trophy" || rivalry?.category === "regional", `${id} should have a football rivalry category`);
}
check(byId.get("causeway-classic")?.trophyName === "Causeway Classic Trophy", "Causeway Classic trophy name should be verified");
check(byId.get("causeway-classic")?.series?.team1Wins === 23 && byId.get("causeway-classic")?.series?.team2Wins === 49, "Causeway Classic all-time total should be 23-49");

// 6. UI, API and importer wiring.
const page = read("client/src/pages/RivalriesPage.tsx");
includes("RivalriesPage", page, [
  "MAC Rivalries",
  "Non-Con Rivals",
  "useFavoriteSchoolId",
  "getRivalryFilterSchools(favoriteSchoolId)",
  "id=\"rivalry-school-filter\"",
  "id=\"rivalry-sport-filter\"",
  "role=\"tablist\"",
  "role=\"tabpanel\"",
  "All schools",
  "All sports",
  "Rivalries for your favorite school are listed first",
  "getRivalryScope(rivalry) === activeTab",
  "favoriteDiff",
]);
const card = read("client/src/components/RivalryCard.tsx");
includes("RivalryCard", card, [
  "getRivalryExternalOpponent(rivalry)",
  "side.wins ?? \"—\"",
  "getRivalryRecordStatus(rivalry)",
  "official totals conflict",
  "getRivalrySportId(rivalry)",
]);
check(!card.includes("rivalry.series.ties"), "RivalryCard must not assume series exists");
const dialog = read("client/src/components/RivalryDetailsDialog.tsx");
includes("RivalryDetailsDialog", dialog, [
  "getRivalryExternalOpponent(rivalry)",
  "getRivalryRecordStatus(rivalry)",
  "Official all-time records conflict",
  "externalOpponent.membershipLabel",
  "rivalry.sources.map",
  "Recorded archive only",
  "No win total is shown",
]);
check(!/rivalry\.series\.(ties|team1Wins|team2Wins)/.test(dialog), "RivalryDetailsDialog must not dereference series without a guard");
includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "import { isRivalrySupported } from \"../lib/rivalries\"",
  "isRivalrySupported(rivalry)",
]);
includes("api school rivalries", read("client/src/lib/api.ts"), [
  "rivalry.team1Id === schoolId || rivalry.team2Id === schoolId || rivalry.team3Id === schoolId",
]);
includes("rivalries helper", read("client/src/lib/rivalries.ts"), [
  "MAC_FULL_MEMBER_IDS",
  "\"sacramentostate\"",
  "rivalryOpponentsById",
]);
const importer = read("scripts/fetch-rivalry-history.mjs");
includes("rivalry history importer", importer, [
  "const SPORT_PATHS",
  "sportId: \"football\"",
  "function sportOf(rivalry)",
  "function scheduleUrl(host, sportId)",
  "rivalryHistoryMeta",
  "hostKey(sportId, host)",
  "Unsupported sport for rivalry archive",
]);
check((importer.match(/sportId: "football"/g) ?? []).length === 8, "importer should configure football for all 8 archive rivalries");
for (const id of Object.keys(existingMac)) {
  check(Object.prototype.hasOwnProperty.call(macRivalryHistory, id), `archive should contain ${id}`);
  check(Boolean(rivalryHistoryMeta[id]), `history metadata should contain ${id}`);
}
const historySource = read("client/src/data/macRivalryHistory.ts");
includes("generated rivalry history", historySource, [
  "export interface RivalryHistoryMeta",
  "export const rivalryHistoryMeta",
  "sportId: \"football\"",
  "https://bgsufalcons.com/sports/football/schedule/",
]);

// 7. Verification report and service chain.
const report = read("docs/rivalries-expansion-2027-01-02.md");
includes("rivalry report", report, [
  "January 2, 2027",
  "Causeway Classic",
  "Bronze Stalk",
  "Battle for the Bell",
  "Buffalo",
  "Record conflicts",
  "Sources consulted",
]);
const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-rivalries.ts"),
  "test:services should run verify-rivalries.ts",
);

console.log(`Rivalry checks passed (${checks} assertions; ${macRivalries.length} rivalries, ${rivalryOpponents.length} external opponents).`);
