/**
 * Permanent MAC institution and affiliate registry for supplemental providers.
 *
 * Every active MAC member and affiliate has a stable internal id, official
 * athletics host, membership sports, and verified provider identifiers where
 * they exist. Provider-side identifiers are permanent keys, not names:
 *   - TFRRS: team-page slug template (replace {g} with m or f).
 *   - SwimCloud: numeric women's team id used by the public JSON API.
 *   - FloWrestling: no authorized provider identifier is used because access
 *     is restricted; the official Sidearm host is the fallback identifier.
 *
 * The registry is intentionally independent from generated output so it can
 * be reused by tests, importers and documentation checks.
 */

export const PROVIDER_NAMES = {
  tfrrs: "TFRRS",
  swimcloud: "SwimCloud",
  flowrestling: "FloWrestling",
  sidearm: "School athletics sites (Sidearm)",
  mac: "Mid-American Conference",
  ncaa: "NCAA.com data API",
};

const CORE = [
  {
    id: "akron",
    name: "Akron",
    aliases: ["akron"],
    host: "gozips.com",
    tfrrs: "OH_college_{g}_Akron",
    swimcloud: 209,
  },
  {
    id: "ballstate",
    name: "Ball State",
    aliases: ["ball state", "ball st"],
    host: "ballstatesports.com",
    tfrrs: "IN_college_{g}_Ball_State",
    swimcloud: 221,
  },
  {
    id: "bowlinggreen",
    name: "Bowling Green",
    aliases: ["bowling green", "bowling green state", "bowling green st"],
    host: "bgsufalcons.com",
    tfrrs: "OH_college_{g}_Bowling_Green",
    swimcloud: 230,
  },
  {
    id: "buffalo",
    name: "Buffalo",
    aliases: ["buffalo"],
    host: "ubbulls.com",
    tfrrs: "NY_college_{g}_Buffalo",
    swimcloud: 185,
  },
  {
    id: "centralmichigan",
    name: "Central Michigan",
    aliases: ["central michigan", "central mich"],
    host: "cmuchippewas.com",
    tfrrs: "MI_college_{g}_Central_Michigan",
  },
  {
    id: "easternmichigan",
    name: "Eastern Michigan",
    aliases: ["eastern michigan", "eastern mich"],
    host: "emueagles.com",
    tfrrs: "MI_college_{g}_Eastern_Michigan",
    swimcloud: 235,
  },
  {
    id: "kentstate",
    name: "Kent State",
    aliases: ["kent state", "kent st"],
    host: "kentstatesports.com",
    tfrrs: "OH_college_{g}_Kent_State",
  },
  {
    id: "massachusetts",
    name: "UMass Amherst",
    aliases: ["umass amherst", "umass", "massachusetts", "massachusetts amherst"],
    host: "umassathletics.com",
    tfrrs: "MA_college_{g}_UMass_Amherst",
    swimcloud: 421,
  },
  {
    id: "miamioh",
    name: "Miami (OH)",
    aliases: ["miami oh", "miami (oh)", "miami (ohio)", "miami ohio", "miami"],
    host: "miamiredhawks.com",
    tfrrs: "OH_college_{g}_Miami_OH",
    swimcloud: 426,
  },
  {
    id: "ohio",
    name: "Ohio",
    aliases: ["ohio", "ohio university", "ohio u"],
    host: "ohiobobcats.com",
    tfrrs: "OH_college_{g}_Ohio_U",
    swimcloud: 408,
  },
  {
    id: "sacramentostate",
    name: "Sacramento State",
    aliases: ["sacramento state", "sacramento st", "sac state"],
    host: "hornetsports.com",
    sports: ["football", "rowing"],
  },
  {
    id: "toledo",
    name: "Toledo",
    aliases: ["toledo"],
    host: "utrockets.com",
    tfrrs: "OH_college_{g}_Toledo",
    swimcloud: 319,
  },
  {
    id: "westernmichigan",
    name: "Western Michigan",
    aliases: ["western michigan", "western mich"],
    host: "wmubroncos.com",
    tfrrs: "MI_college_{g}_Western_Michigan",
  },
];

const AFFILIATES = [
  { id: "appstate", name: "App State", aliases: ["app state", "appalachian state", "appalachian st"], host: "appstatesports.com", sports: ["fhockey"] },
  { id: "bellarmine", name: "Bellarmine", aliases: ["bellarmine"], host: "athletics.bellarmine.edu", sports: ["fhockey"] },
  { id: "jmu", name: "James Madison", aliases: ["james madison", "jmu"], host: "jmusports.com", sports: ["fhockey"] },
  { id: "longwood", name: "Longwood", aliases: ["longwood"], host: "longwoodlancers.com", sports: ["fhockey"] },
  { id: "delaware", name: "Delaware", aliases: ["delaware"], host: "bluehens.com", sports: ["rowing", "fhockey"] },
  { id: "highpoint", name: "High Point", aliases: ["high point", "high point university"], host: "highpointpanthers.com", sports: ["rowing"] },
  { id: "temple", name: "Temple", aliases: ["temple"], host: "owlsports.com", sports: ["rowing"] },
  { id: "bloomsburg", name: "Bloomsburg", aliases: ["bloomsburg"], host: "bloomsburgathletics.com", sports: ["wrestling"] },
  { id: "clarion", name: "Clarion", aliases: ["clarion"], host: "clariongoldeneagles.com", sports: ["wrestling"] },
  { id: "edinboro", name: "Edinboro", aliases: ["edinboro"], host: "gofightingscots.com", sports: ["wrestling"] },
  { id: "georgemason", name: "George Mason", aliases: ["george mason"], host: "gomason.com", sports: ["wrestling"] },
  { id: "lockhaven", name: "Lock Haven", aliases: ["lock haven"], host: "lockhavenathletics.com", sports: ["wrestling"] },
  { id: "rider", name: "Rider", aliases: ["rider"], host: "gobroncs.com", sports: ["wrestling"] },
  { id: "siuedwardsville", name: "SIUE", aliases: ["siue", "siu edwardsville", "siu-edwardsville"], host: "siuecougars.com", sports: ["wrestling"] },
  { id: "detroitmercy", name: "Detroit Mercy", aliases: ["detroit mercy", "detroit", "university of detroit mercy"], host: "detroittitans.com", sports: ["wlax"] },
  { id: "robertmorris", name: "Robert Morris", aliases: ["robert morris", "rmu"], host: "rmucolonials.com", sports: ["wlax"] },
  { id: "youngstownstate", name: "Youngstown State", aliases: ["youngstown state", "youngstown st"], host: "ysusports.com", sports: ["wlax"] },
  { id: "drake", name: "Drake", aliases: ["drake"], host: "godrakebulldogs.com", sports: ["mten"] },
  { id: "omaha", name: "Omaha", aliases: ["omaha", "nebraska omaha"], host: "omahamavs.com", sports: ["mten"] },
  { id: "uic", name: "UIC", aliases: ["uic", "illinois chicago"], host: "uicflames.com", sports: ["mten"] },
];

function buildInstitution(entry, fullMember) {
  return Object.freeze({
    id: entry.id,
    name: entry.name,
    aliases: Object.freeze([...new Set([entry.name, entry.id, ...(entry.aliases || [])])]),
    fullMember,
    officialHost: entry.host,
    sports: entry.sports ? Object.freeze([...entry.sports]) : null,
    providerIds: Object.freeze({
      sidearm: entry.host,
      tfrrs: entry.tfrrs || null,
      swimcloud: entry.swimcloud ?? null,
      // No provider-side FloWrestling id is collected without authorized access.
      flowrestling: null,
    }),
  });
}

export const INSTITUTIONS = Object.freeze([
  ...CORE.map((entry) => buildInstitution(entry, true)),
  ...AFFILIATES.map((entry) => buildInstitution(entry, false)),
]);

const BY_ID = new Map(INSTITUTIONS.map((entry) => [entry.id, entry]));

export function getInstitution(schoolId) {
  return BY_ID.get(String(schoolId ?? "").trim().toLowerCase()) || null;
}

export function allInstitutionIds() {
  return INSTITUTIONS.map((entry) => entry.id);
}

/** Institutions whose membership list or dated affiliate rule covers a sport. */
export function isProviderRelevantForSport(institution, sportId, isMemberForSport) {
  if (!institution) return false;
  if (!isMemberForSport) return true;
  return Boolean(isMemberForSport(institution.id, sportId));
}

function normalizeSourceName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\buniversity\b|\bcollege\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Resolve an institution from a provider's printed team name. Only exact
 * alias matches are accepted so unrelated schools are never merged.
 */
export function resolveInstitutionByName(provider, teamName) {
  const key = normalizeSourceName(teamName);
  if (!key || !PROVIDER_NAMES[provider]) return null;
  for (const institution of INSTITUTIONS) {
    if (institution.aliases.some((alias) => normalizeSourceName(alias) === key)) {
      return institution;
    }
  }
  // TFRRS prints "UMass Amherst" as a separate alias; accept the provider-safe
  // form "miami oh" and "miami (oh)" through the alias list above.
  return null;
}

/** Permanent source identifiers for one institution and provider. */
export function getProviderIdentity(provider, schoolId) {
  const institution = getInstitution(schoolId);
  if (!institution) return null;
  const raw = institution.providerIds[provider];
  if (provider === "tfrrs") {
    if (!raw) return null;
    return {
      provider,
      schoolId: institution.id,
      status: "verified",
      men: raw.replace("{g}", "m"),
      women: raw.replace("{g}", "f"),
      template: raw,
    };
  }
  if (provider === "swimcloud") {
    if (raw === null || raw === undefined) return null;
    return {
      provider,
      schoolId: institution.id,
      status: "verified",
      teamId: raw,
      gender: "F",
    };
  }
  if (provider === "flowrestling") {
    return {
      provider,
      schoolId: institution.id,
      status: "restricted_not_authorized",
      sourceKey: null,
      fallback: { provider: "sidearm", host: institution.officialHost },
    };
  }
  if (provider === "sidearm") {
    return { provider, schoolId: institution.id, status: "verified", host: raw };
  }
  return null;
}

/** All relevant institutions and their permanent IDs for a provider. */
export function providerInstitutions(provider, sportId = null, isMemberForSport = null) {
  const result = [];
  for (const institution of INSTITUTIONS) {
    const identity = getProviderIdentity(provider, institution.id);
    if (!identity) continue;
    if (sportId && isMemberForSport && !isMemberForSport(institution.id, sportId)) continue;
    result.push({
      schoolId: institution.id,
      name: institution.name,
      officialHost: institution.officialHost,
      ...identity,
    });
  }
  return result;
}

/** Validate that the registry covers all active schools and dated rules. */
export function registryCoverage({ expectedSchools = [], membershipRules = [] } = {}) {
  const ids = new Set(allInstitutionIds());
  const missingSchools = expectedSchools.filter((id) => !ids.has(id));
  const missingRuleSchools = [...new Set(membershipRules.map((rule) => rule.schoolId))].filter(
    (id) => !ids.has(id),
  );
  const providerCounts = {
    tfrrs: INSTITUTIONS.filter((school) => school.providerIds.tfrrs).length,
    swimcloud: INSTITUTIONS.filter((school) => school.providerIds.swimcloud !== null).length,
    flowrestlingEligible: INSTITUTIONS.filter((school) =>
      membershipRules.some((rule) => rule.schoolId === school.id && rule.sportId === "wrestling"),
    ).length,
    sidearm: INSTITUTIONS.filter((school) => school.providerIds.sidearm).length,
  };
  return {
    institutions: INSTITUTIONS.length,
    missingSchools,
    missingRuleSchools,
    providerCounts,
    ok: missingSchools.length === 0 && missingRuleSchools.length === 0,
  };
}
