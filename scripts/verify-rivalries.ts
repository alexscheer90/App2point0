/**
 * Offline regression checks for the football rivalry expansion.
 *
 * Verifies scope (12 full MAC members + Sacramento State, football only),
 * existing MAC rivalry data, external opponent separation and colors/logos,
 * source and verification metadata, no missing records shown as 0-0, tabs
 * without dropdown filters, favorite priority, and the sport-aware history importer.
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
import {
  leadingFirst,
  leaderFirstThreeWay,
  orderSidesForFavorite,
  seriesScore,
} from "../client/src/lib/rivalrySeriesPresentation";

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

type HistoryRow = {
  season: string;
  date: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore?: number;
  awayScore?: number;
  winnerTeamId?: string;
};

/** Win/loss/tie count per school from archive rows, honoring forfeit overrides. */
const tallyGames = (rows: HistoryRow[]): Record<string, { w: number; l: number; t: number }> => {
  const table: Record<string, { w: number; l: number; t: number }> = {};
  const ensure = (id: string) => (table[id] ??= { w: 0, l: 0, t: 0 });
  for (const game of rows) {
    if (game.homeScore === undefined || game.awayScore === undefined) continue;
    const home = ensure(game.homeTeamId);
    const away = ensure(game.awayTeamId);
    if (game.winnerTeamId) {
      const loserId = game.winnerTeamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
      ensure(game.winnerTeamId).w += 1;
      ensure(loserId).l += 1;
    } else if (game.homeScore === game.awayScore) {
      home.t += 1;
      away.t += 1;
    } else if (game.homeScore > game.awayScore) {
      home.w += 1;
      away.l += 1;
    } else {
      away.w += 1;
      home.l += 1;
    }
  }
  return table;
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
    wins: [37, 30, undefined, 2],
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
check(macRivalries.length === 28, "expected 10 MAC and 18 non-conference football rivalries");
check(new Set(macRivalries.map((r) => r.id)).size === macRivalries.length, "rivalry ids must be unique");
let nonConCount = 0;
for (const raw of macRivalries) {
  const parsed = rivalrySchema.safeParse(raw);
  check(parsed.success, `rivalry ${raw.id} should match the extended schema`);
  const rivalry = raw;
  check((rivalry.sportId ?? "football") === "football", `${rivalry.id} should be football only`);
  const bothFull = fullMemberIds.has(rivalry.team1Id) && fullMemberIds.has(rivalry.team2Id);
  const bothFeature = featureIds.has(rivalry.team1Id) && featureIds.has(rivalry.team2Id);
  const declaredScope = rivalry.scope ?? (bothFull ? "mac" : "non-conference");
  if (declaredScope === "mac") {
    check(bothFeature, `${rivalry.id} MAC rivalry must have two MAC football members`);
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
check(
  rivalryOpponentsById.get("cincinnati")?.primaryColor === "#000000",
  "Cincinnati primary color should be black in the rivalry section",
);
check(
  read("client/src/components/RivalryDetailsDialog.tsx").includes('cincinnati: "#000000"'),
  "RivalryDetailsDialog should keep the Cincinnati color override black",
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

// 5c. Every published series total agrees with its verified game archive.
for (const rivalry of macRivalries) {
  const rows = macRivalryHistory[rivalry.id] ?? [];
  const tally = tallyGames(rows);
  const played = rows.filter(
    (game) => game.homeScore !== undefined && game.awayScore !== undefined,
  ).length;
  if (rivalry.recordStatus === "conflicting") {
    check(rivalry.series === undefined, `${rivalry.id} conflicting record must not publish series numbers`);
    continue;
  }
  const s = rivalry.series;
  if (!s) continue;
  check(tally[rivalry.team1Id]?.w === s.team1Wins, `${rivalry.id} team1 series wins should match the archive`);
  check(tally[rivalry.team2Id]?.w === s.team2Wins, `${rivalry.id} team2 series wins should match the archive`);
  if (rivalry.team3Id) {
    check((tally[rivalry.team3Id]?.w ?? 0) === (s.team3Wins ?? 0), `${rivalry.id} team3 series wins should match the archive`);
  }
  check((tally[rivalry.team1Id]?.t ?? 0) === s.ties, `${rivalry.id} ties should match the archive`);
  if (rivalry.team2Id) {
    check((tally[rivalry.team2Id]?.t ?? 0) === s.ties, `${rivalry.id} both schools should have the same tie count`);
  }
  if (rivalry.team3Id) {
    check((tally[rivalry.team3Id]?.t ?? 0) === s.ties, `${rivalry.id} three-way ties should match for every school`);
  }
  const seriesTotal = s.team1Wins + s.team2Wins + (s.team3Wins ?? 0) + s.ties;
  check(seriesTotal === played, `${rivalry.id} series total ${seriesTotal} should equal ${played} played archive games`);
}

// 5d. Presentation puts the leading school's win total first and favoriting
// never reverses the record or detaches a win total from its school.
for (const rivalry of macRivalries) {
  const s = rivalry.series;
  if (!s) continue;
  const sides = [
    { team: { id: rivalry.team1Id }, name: rivalry.team1Id, wins: s.team1Wins },
    { team: { id: rivalry.team2Id }, name: rivalry.team2Id, wins: s.team2Wins },
    ...(rivalry.team3Id
      ? [{ team: { id: rivalry.team3Id }, name: rivalry.team3Id, wins: s.team3Wins ?? 0 }]
      : []),
  ];
  if (sides.length === 2) {
    const expectedLeaderWins = Math.max(s.team1Wins, s.team2Wins);
    const [leader, trailer] = leadingFirst(sides[0], sides[1]);
    check((leader.wins ?? 0) === expectedLeaderWins, `${rivalry.id} should put the leading school first`);
    const score = seriesScore(leader.wins, trailer.wins, s.ties);
    check(score.startsWith(`${expectedLeaderWins}–`), `${rivalry.id} summary should start with the leader's wins: ${score}`);
    const reversed = [...sides].reverse();
    const [reversedLeader, reversedTrailer] = leadingFirst(reversed[0], reversed[1]);
    check(
      seriesScore(reversedLeader.wins, reversedTrailer.wins, s.ties) === score,
      `${rivalry.id} leader-first score must not depend on display order`,
    );
    for (const favorite of [rivalry.team1Id, rivalry.team2Id]) {
      const ordered = orderSidesForFavorite(sides, favorite);
      check(ordered[0].team.id === favorite, `${rivalry.id} favorite side should move first`);
      check(
        ordered.every((side) => side.wins === sides.find((entry) => entry.team.id === side.team.id)?.wins),
        `${rivalry.id} favorite ordering must keep each win total with its school`,
      );
      const [favoriteLeader, favoriteTrailer] = leadingFirst(ordered[0], ordered[1]);
      check(
        seriesScore(favoriteLeader.wins, favoriteTrailer.wins, s.ties) === score,
        `${rivalry.id} favoriting must not reverse the leader-first record`,
      );
    }
  } else if (sides.length === 3) {
    const ordered = leaderFirstThreeWay(sides);
    check(
      (ordered[0].wins ?? 0) === Math.max(...sides.map((side) => side.wins ?? 0)),
      `${rivalry.id} three-way series should list the leading win total first`,
    );
  }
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
check(Boolean(westernMichiganMarshall?.recordNote?.includes("Oct. 2, 1954")), "western-michigan-marshall should date its first meeting from the 2026 record book");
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

// 4b. New MAC rivalries: CMU-Eastern Michigan and the Ball-Sac Rivalry.
for (const id of ["central-michigan-eastern-michigan", "ball-sac-rivalry"]) {
  const rivalry = byId.get(id);
  check(Boolean(rivalry), `new MAC rivalry ${id} should exist`);
  if (!rivalry) continue;
  check(rivalry.sportId === "football", `${id} should be football only`);
  check(rivalry.scope === "mac", `${id} should be in MAC Rivalries`);
  check(SCOPE_IDS.has(rivalry.status ?? ""), `${id} needs a valid status`);
  check(CATEGORY_IDS.has(rivalry.category ?? ""), `${id} needs a valid category`);
  check(rivalry.verifiedAt === "2027-01-02", `${id} needs a verification date`);
  check((rivalry.sources?.length ?? 0) >= 2, `${id} needs source URLs`);
  for (const source of rivalry.sources ?? []) {
    check(source.url.startsWith("https://"), `${id} source URL should be https`);
    check(source.verifiedAt === "2027-01-02", `${id} source needs a verification date`);
    check(source.title.length > 3, `${id} source needs a title`);
  }
}
const cmuEmu = byId.get("central-michigan-eastern-michigan");
check(cmuEmu?.name === "Central Michigan–Eastern Michigan Rivalry", "CMU-EMU should use the Central Michigan–Eastern Michigan Rivalry name");
check(cmuEmu?.team1Id === "centralmichigan" && cmuEmu?.team2Id === "easternmichigan", "CMU-EMU should be Central Michigan vs. Eastern Michigan");
check(cmuEmu?.status === "active" && cmuEmu?.category === "regional" && cmuEmu?.recordStatus === "complete", "CMU-EMU should be an active complete regional rivalry");
check(cmuEmu?.series?.team1Wins === 66 && cmuEmu?.series?.team2Wins === 32 && cmuEmu?.series?.ties === 6, "CMU-EMU all-time total should be 66-32-6");
check(cmuEmu?.firstGame === "1902-11-01" && cmuEmu?.lastPlayed === "2026", "CMU-EMU should span 1902 to 2026");
check(cmuEmu?.trophyName === undefined, "CMU-EMU should not invent a trophy name before the nickname is finalized");
check(Boolean(cmuEmu?.recordNote?.includes("104") && cmuEmu?.recordNote?.includes("longest-running")), "CMU-EMU should explain its 104 meetings and longest-running MAC series");
check(Boolean(cmuEmu?.description?.includes("49-inch") && cmuEmu?.description?.includes("Ford Field")), "CMU-EMU should mention the new 49-inch trophy and 2026 Ford Field game");
check(Boolean(cmuEmu?.sources?.some((s) => s.url === "https://cmuchippewas.com/sports/football/opponent-history/eastern-michigan/4")), "CMU-EMU should cite CMU's official opponent history");
check(Boolean(cmuEmu?.sources?.some((s) => s.url === "https://emueagles.com/sports/football/opponent-history/central-michigan/10")), "CMU-EMU should cite EMU's official opponent history");
check(Boolean(cmuEmu?.sources?.some((s) => s.url.includes("26_FB_Notes_11_WMU.pdf"))), "CMU-EMU should cite EMU's 2026 game notes");
const cmuEmuRows = macRivalryHistory["central-michigan-eastern-michigan"] ?? [];
const firstCmuEmu = cmuEmuRows.at(-1);
check(firstCmuEmu?.date === "1902-11-01" && firstCmuEmu?.homeTeamId === "easternmichigan" && firstCmuEmu?.homeScore === 0 && firstCmuEmu?.awayScore === 10, "CMU-EMU archive should start with CMU's 10-0 win at EMU in 1902");
const cmuEmu2026 = cmuEmuRows.find((game) => game.date === "2026-11-04");
check(cmuEmu2026?.homeTeamId === "easternmichigan" && cmuEmu2026?.awayTeamId === "centralmichigan" && cmuEmu2026?.homeScore === 7 && cmuEmu2026?.awayScore === 35 && cmuEmu2026?.neutral === true, "CMU-EMU 2026 game should be CMU 35-7 at neutral Ford Field");
const ballSac = byId.get("ball-sac-rivalry");
check(ballSac?.name === "Ball-Sac Rivalry", "Ball State–Sacramento State should use the cheeky Ball-Sac Rivalry name");
check(ballSac?.team1Id === "ballstate" && ballSac?.team2Id === "sacramentostate", "Ball-Sac Rivalry should be Ball State vs. Sacramento State");
check(ballSac?.status === "active" && ballSac?.category === "regional" && ballSac?.recordStatus === "complete", "Ball-Sac Rivalry should be an active complete regional rivalry");
check(ballSac?.series?.team1Wins === 1 && ballSac?.series?.team2Wins === 0 && ballSac?.series?.ties === 0, "Ball-Sac series should be Ball State 1-0");
check(ballSac?.firstGame === "2026-10-24" && ballSac?.lastPlayed === "2026", "Ball-Sac Rivalry should date its first meeting to Oct. 24, 2026");
check(ballSac?.trophyName === undefined, "Ball-Sac Rivalry should not claim a trophy");
check(Boolean(ballSac?.description?.includes("school abbreviations")), "Ball-Sac Rivalry should explain the name");
check(Boolean(ballSac?.sources?.some((s) => s.url === "https://ballstatesports.com/sports/football/opponent-history/sacramento-state/317")), "Ball-Sac Rivalry should cite Ball State's official opponent history");
check(Boolean(ballSac?.sources?.some((s) => s.url.includes("hornetsports.com/news/2026/10/25"))), "Ball-Sac Rivalry should cite Sacramento State's 2026 recap");
const ballSacGame = macRivalryHistory["ball-sac-rivalry"]?.[0];
check(ballSacGame?.date === "2026-10-24" && ballSacGame?.season === "2026" && ballSacGame?.homeTeamId === "ballstate" && ballSacGame?.awayTeamId === "sacramentostate" && ballSacGame?.homeScore === 34 && ballSacGame?.awayScore === 17 && Boolean(ballSacGame?.location?.includes("Scheumann")), "Ball-Sac archive should have the 34-17 Ball State win at Scheumann Stadium");

// 5a. Corrected legacy totals explain their archive scope.
const wagonWheel = byId.get("wagon-wheel");
check(
  Boolean(wagonWheel?.recordNote?.includes("69-game") && wagonWheel?.recordNote?.includes("27 games")),
  "wagon-wheel should explain the 69-game all-time archive versus the older 27-game listing",
);
check(
  wagonWheel?.series?.team1Wins === 37 && wagonWheel?.series?.team2Wins === 30 && wagonWheel?.series?.ties === 2,
  "wagon-wheel series should match the verified all-time archive: Akron 37-30-2",
);
const bricksRivalry = byId.get("battle-of-the-bricks");
check(
  Boolean(bricksRivalry?.recordNote?.includes("2020") && bricksRivalry?.recordNote?.includes("98")),
  "battle-of-the-bricks should explain its unplayed 2020 row and 98 played meetings",
);

// 5b. Complete year-by-year results for every rivalry, MAC and non-conference.
const expectedHistoryCounts: Record<string, number> = {
  "anniversary-award": 94,
  "battle-of-i75": 91,
  "battle-of-the-bricks": 99,
  "flagship-cup": 17,
  "wagon-wheel": 69,
  "red-bird-rivalry": 39,
  "michigan-mac": 65,
  "victory-cannon": 97,
  "central-michigan-eastern-michigan": 104,
  "ball-sac-rivalry": 1,
  "battle-for-the-bay-state": 27,
  "minuteman-musket": 79,
  "victory-bell": 129,
  "akron-youngstown-state": 35,
  "kent-state-youngstown-state": 10,
  "bowling-green-marshall": 30,
  "ball-state-indiana-state": 64,
  "ball-state-northern-illinois": 53,
  "miami-marshall": 45,
  "ohio-marshall": 60,
  "toledo-marshall": 41,
  "western-michigan-marshall": 35,
  "umass-new-hampshire": 74,
  "umass-maine": 61,
  "umass-rhode-island": 87,
  "umass-holy-cross": 50,
  "causeway-classic": 72,
  "sacramento-state-cal-poly": 44,
};
const newMacArchiveIds = new Set(["central-michigan-eastern-michigan", "ball-sac-rivalry"]);
const strictArchive = (scope: string | undefined, id: string) => scope === "non-conference" || newMacArchiveIds.has(id);
for (const rivalry of macRivalries) {
  const rows = macRivalryHistory[rivalry.id] ?? [];
  check(rows.length === expectedHistoryCounts[rivalry.id], `${rivalry.id} should have ${expectedHistoryCounts[rivalry.id]} archived results, got ${rows.length}`);
  const teamIds = [rivalry.team1Id, rivalry.team2Id];
  if (strictArchive(rivalry.scope, rivalry.id)) {
    const valid = rows.every((game) =>
      /^\d{4}-\d{2}-\d{2}$/.test(game.date) &&
      game.season === game.date.slice(0, 4) &&
      typeof game.homeScore === "number" && typeof game.awayScore === "number" &&
      teamIds.includes(game.homeTeamId) && teamIds.includes(game.awayTeamId) &&
      game.homeTeamId !== game.awayTeamId
    );
    check(valid, `${rivalry.id} archive rows should all have complete dates, seasons, scores and teams`);
    check(rows.every((game, i) => i === 0 || rows[i - 1].date >= game.date), `${rivalry.id} archive should be sorted newest first`);
  }
  check((rivalryHistoryMeta[rivalry.id]?.sourceUrls.length ?? 0) > 0, `${rivalry.id} should list history source archives`);
  check(rivalryHistoryMeta[rivalry.id]?.sourceUrls.some((url) => url.startsWith("https://")), `${rivalry.id} should cite an https archive source`);
}
for (const rivalry of macRivalries.filter((r) => strictArchive(r.scope, r.id))) {
  const rows = macRivalryHistory[rivalry.id] ?? [];
  check(rows.at(-1)?.date === rivalry.firstGame, `${rivalry.id} card firstGame should match its oldest archived result`);
  if (rivalry.recordStatus === "complete" && rivalry.series) {
    const tally = tallyGames(rows);
    check(tally[rivalry.team1Id]?.w === rivalry.series.team1Wins, `${rivalry.id} ${rivalry.team1Id} wins should match archived results`);
    check(tally[rivalry.team2Id]?.w === rivalry.series.team2Wins, `${rivalry.id} ${rivalry.team2Id} wins should match archived results`);
    check((tally[rivalry.team1Id]?.t ?? 0) === rivalry.series.ties, `${rivalry.id} ties should match archived results`);
  }
}
const allowedDoubleSeasons: Record<string, string[]> = {
  "victory-bell": ["1893", "1897"],
  "minuteman-musket": ["1998"],
  "umass-new-hampshire": ["2006"],
  "umass-maine": ["1945"],
  "causeway-classic": ["1988"],
  "western-michigan-marshall": ["1999", "2000"],
};
for (const rivalry of macRivalries.filter((r) => strictArchive(r.scope, r.id))) {
  const rows = macRivalryHistory[rivalry.id] ?? [];
  const bySeason = new Map<string, string[]>();
  for (const game of rows) bySeason.set(game.season, [...(bySeason.get(game.season) ?? []), game.date]);
  let valid = true;
  for (const [season, dates] of bySeason) {
    if (dates.length <= 1) continue;
    if (!allowedDoubleSeasons[rivalry.id]?.includes(season)) valid = false;
    if (new Set(dates).size !== dates.length) valid = false;
  }
  check(valid, `${rivalry.id} should not have duplicate or unapproved same-season meetings`);
}
for (const [id, count] of Object.entries(expectedHistoryCounts).filter(([id]) => byId.get(id)?.scope === "non-conference")) {
  check((macRivalryHistory[id]?.length ?? 0) === count, `${id} non-conference archive should have ${count} results`);
}

// 5c. Southwick Jug and corrected UMass series details.
const southwick = byId.get("minuteman-musket");
check(southwick?.name === "Southwick Jug", "UMass-UConn should be named the Southwick Jug");
check(southwick?.trophyName === "Southwick Jug", "UMass-UConn should name the Southwick Jug trophy");
check(southwick?.category === "trophy", "Southwick Jug should be a trophy rivalry");
check(southwick?.firstGame === "1897-11-06", "UMass-UConn first game should be 1897-11-06");
check(Boolean(southwick?.description?.includes("Midnight Ride Collective") && southwick?.description?.includes("Southwick Jog")), "Southwick Jug description should explain its origin");
check(Boolean(southwick?.description?.includes("2024") && southwick?.description?.includes("2026")), "Southwick Jug description should cover 2024 and 2026");
check(Boolean(southwick?.sources?.some((s) => s.url.includes("courant.com/2024/12/01"))), "Southwick Jug should cite the 2024 Courant story");
check(Boolean(southwick?.sources?.some((s) => s.url.includes("courant.com/2026/10/22"))), "Southwick Jug should cite the 2026 Courant story");
check(southwick?.series?.team1Wins === 38 && southwick?.series?.team2Wins === 39 && southwick?.series?.ties === 2, "UMass-UConn series should stay 38-39-2");
check(!macRivalries.some((r) => /minuteman musket/i.test(`${r.name} ${r.trophyName ?? ""}`)), "Minuteman Musket name should be gone");
const newHampshire = byId.get("umass-new-hampshire");
check(newHampshire?.series?.team1Wins === 43 && newHampshire?.series?.team2Wins === 28 && newHampshire?.series?.ties === 3, "UMass-New Hampshire series should be 43-28-3");
check(Boolean(newHampshire?.recordNote?.includes("43–28–3") && newHampshire?.recordNote?.includes("44–27–3")), "UMass-New Hampshire should explain the record-book summary discrepancy");
const maineForfeit = macRivalryHistory["umass-maine"]?.find((game) => game.date === "1993-09-18");
check(maineForfeit?.winnerTeamId === "massachusetts", "1993 Maine forfeit should be counted as a UMass win");
check(Boolean(maineForfeit?.note?.includes("forfeit")), "1993 Maine row should explain the forfeit");
check(byId.get("battle-for-the-bay-state")?.firstGame === "1901-11-28", "UMass-Boston College firstGame should follow the 27-game archive");

// 6. UI, API and importer wiring.
const page = read("client/src/pages/RivalriesPage.tsx");
includes("RivalriesPage", page, [
  "MAC Rivalries",
  "Non-Con Rivals",
  "useFavoriteSchoolId",
  "role=\"tablist\"",
  "role=\"tabpanel\"",
  "Rivalries for your favorite school are listed first",
  "getRivalryScope(rivalry) === activeTab",
  "favoriteDiff",
]);
for (const removed of [
  "rivalry-school-filter",
  "rivalry-sport-filter",
  "schoolFilter",
  "sportFilter",
  "getRivalryFilterSchools",
  "All schools",
  "All sports",
  "Clear filters",
  "<select",
]) {
  check(!page.includes(removed), `RivalriesPage should not include removed dropdown filter markup: ${removed}`);
}
const card = read("client/src/components/RivalryCard.tsx");
includes("RivalryCard", card, [
  "getRivalryExternalOpponent(rivalry)",
  "side.wins ?? \"—\"",
  "getRivalryRecordStatus(rivalry)",
  "official totals conflict",
  "getRivalrySportId(rivalry)",
  "leadingFirst",
  "seriesScore",
  "orderSidesForFavorite",
  "leaderFirstThreeWay",
  "const ordered = orderSidesForFavorite(numericSides, favoriteSchoolId)",
]);
check(!card.includes("seriesTail = `${aWins}–${bWins}"), "RivalryCard must not format the summary in fixed team order");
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
  "Record status:",
  "Year by year",
  "season.trophyWinner",
  "game.note",
  "leadingFirst",
  "seriesScore",
  "leaderFirstThreeWay",
  "const playedGames = games.filter(",
  "seriesScore(ringSides[0].wins, ringSides[1].wins)",
]);
check(!/rivalry\.series\.(ties|team1Wins|team2Wins)/.test(dialog), "RivalryDetailsDialog must not dereference series without a guard");
check(!dialog.includes("RIVALRY_CATEGORY_LABELS") && !dialog.includes("RIVALRY_SCOPE_LABELS") && !dialog.includes("RIVALRY_STATUS_LABELS"), "RivalryDetailsDialog must not render classification badge chips");
check(!dialog.includes("Non-conference rivalry") && !dialog.includes("Trophy rivalry"), "RivalryDetailsDialog must not render scope or category chip text");
check(!/classification|getRivalryScope\(rivalry\)\s*\}/i.test(dialog), "RivalryDetailsDialog classification badge row should be removed");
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
check((importer.match(/sportId: "football"/g) ?? []).length === 28, "importer should configure football for all 28 rivalry archives");
check(importer.includes('id: "central-michigan-eastern-michigan"') && importer.includes('id: "ball-sac-rivalry"'), "importer should configure the two new MAC rivalry archives");
check(importer.includes("scripts/rivalry-seeds.json"), "importer should load the combined rivalry seed file");
check(importer.includes("sameSeasonMeetings"), "importer should allow real same-season doubleheaders");
check(importer.includes("if (teamScore === undefined || opponentScore === undefined) return;"), "importer should skip games without final scores");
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
  "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf",
  "https://ysusports.com/documents/download/2026/7/24/2026_YSU_Football_Record_Book.pdf",
  "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf",
  "https://miamiredhawks.com/sports/football/opponent-history/university-of-cincinnati/32",
  "https://cmuchippewas.com/sports/football/schedule/",
  "https://cmuchippewas.com/sports/football/opponent-history/eastern-michigan/4",
  "https://ballstatesports.com/sports/football/schedule/",
  "https://ballstatesports.com/sports/football/opponent-history/sacramento-state/317",
]);
check((historySource.match(/export interface RivalryHistoryMeta/g) ?? []).length === 1, "generated history should define RivalryHistoryMeta once");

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
