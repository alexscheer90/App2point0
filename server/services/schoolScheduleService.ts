import axios from 'axios';
import * as cheerio from 'cheerio';
import { getFeedSnapshot, saveFeedSnapshot } from './feedSnapshotStore';

/**
 * Season schedules from each school's own athletics site.
 *
 * The MAC calendar only lists the games it is currently promoting, so a school
 * page can be empty for a sport that has a full season on the school site. Every
 * MAC school runs SIDEARM, and its schedule page lists the whole season, so we
 * read that page and take the real dates, opponents, venues and results from it.
 *
 * SIDEARM names a season by the year it starts. A season that runs over New Year
 * (basketball, for example) is listed as "2026-27". The NCAA year turns over on
 * July 1, so from July 1 2026 to June 30 2027 we ask for the 2026 season and the
 * finished results stay visible. On July 1 2027 the request moves to 2027.
 */

/** Athletics site for each school. The keys are the school ids the app uses. */
export const SCHOOL_SCHEDULE_SITES: Record<string, string> = {
  akron: 'https://gozips.com',
  ballstate: 'https://ballstatesports.com',
  bowlinggreen: 'https://bgsufalcons.com',
  buffalo: 'https://ubbulls.com',
  centralmichigan: 'https://cmuchippewas.com',
  easternmichigan: 'https://emueagles.com',
  kentstate: 'https://kentstatesports.com',
  massachusetts: 'https://umassathletics.com',
  miamioh: 'https://miamiredhawks.com',
  ohio: 'https://ohiobobcats.com',
  toledo: 'https://utrockets.com',
  westernmichigan: 'https://wmubroncos.com',
  // Rowing affiliates (Delaware also joins field hockey in 2027-28).
  delaware: 'https://bluehens.com',
  highpoint: 'https://highpointpanthers.com',
  temple: 'https://owlsports.com',
};

/**
 * SIDEARM sport names are not the same everywhere: Toledo lists volleyball as
 * "womens-volleyball" and Ohio lists it as "wvball". We try these in order and
 * keep the first one that has a real season page.
 */
const SPORT_SLUGS: Record<string, string[]> = {
  baseball: ['baseball'],
  mbball: ['mens-basketball', 'mbball', 'mbkb'],
  wbball: ['womens-basketball', 'wbball', 'wbkb'],
  xc: ['cross-country', 'xc', 'mens-cross-country', 'womens-cross-country'],
  fhockey: ['field-hockey', 'fhockey'],
  football: ['football'],
  mgolf: ['mens-golf', 'mgolf', 'golf'],
  wgolf: ['womens-golf', 'wgolf', 'golf'],
  gym: ['gymnastics', 'gym'],
  wlax: ['womens-lacrosse', 'wlax', 'lacrosse'],
  rowing: ['rowing', 'wrow', 'womens-rowing'],
  wsoc: ['womens-soccer', 'wsoc', 'soccer'],
  softball: ['softball'],
  mswim: ['mens-swimming-and-diving', 'mswim', 'swimming-and-diving'],
  wswim: ['womens-swimming-and-diving', 'wswim', 'swimming-and-diving'],
  mten: ['mens-tennis', 'mten', 'tennis'],
  wten: ['womens-tennis', 'wten', 'tennis'],
  track: ['track-and-field', 'track', 'mens-track-and-field', 'womens-track-and-field'],
  wvball: ['womens-volleyball', 'wvball', 'volleyball'],
  wrestling: ['wrestling'],
};

/** Words that name the school itself, used to split a page's two teams. */
const SELF_NAME_HINTS: Record<string, string[]> = {
  akron: ['akron'],
  ballstate: ['ball state'],
  bowlinggreen: ['bowling green'],
  buffalo: ['buffalo'],
  centralmichigan: ['central michigan'],
  easternmichigan: ['eastern michigan'],
  kentstate: ['kent state'],
  massachusetts: ['massachusetts', 'umass'],
  miamioh: ['miami'],
  ohio: ['ohio'],
  toledo: ['toledo'],
  westernmichigan: ['western michigan'],
  delaware: ['delaware'],
  highpoint: ['high point'],
  temple: ['temple'],
};

/** One game from a school site. No field is filled in by guesswork. */
export interface SchoolSiteGame {
  date: string; // ISO date and time
  sportId: string;
  opponent: string;
  home: boolean;
  venue: string | null;
  result: string | null; // "W, 3-0", "L, 1-3", or null when not played yet
  /** ESPN game id when the school page links to the event; not always present. */
  eventId?: string | null;
}

export interface SchoolSiteSeason {
  games: SchoolSiteGame[];
  season: string; // "2026" or "2026-27"
  seasonStart: number; // the year the season starts, e.g. 2026
  /** True when these games are the last good copy during an outage. */
  stale?: boolean;
  unavailable?: boolean;
  /** Time of the last successful provider read for a stale copy. */
  lastSuccessAt?: string | null;
  retryAfterSeconds?: number;
  /** True when an expired or saved season is being checked in the background. */
  refreshing?: boolean;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
// Each school page request is short, and the whole lookup has a hard budget.
const REQUEST_TIMEOUT_MS = 5_000;
const OVERALL_TIMEOUT_MS = 12_000;
const FOREGROUND_BUDGET_MS = 4500;
const FAILURE_BASE_MS = 15_000;
const FAILURE_MAX_MS = 5 * 60 * 1000;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const MONTHS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];

interface CacheEntry {
  season: SchoolSiteSeason;
  fetchedAt: number;
}

interface FailureEntry {
  attempts: number;
  retryAfter: number;
  message: string;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<SchoolSiteSeason>>();
const failures = new Map<string, FailureEntry>();
/** Saved snapshots loaded for this process (cache entries not verified yet). */
const hydratedKeys = new Set<string>();
const snapshotChecked = new Set<string>();
const hydratePromises = new Map<string, Promise<void>>();
/** The sport name that worked last time, so a page is not probed again. */
const resolvedSlugs = new Map<string, string>();

/**
 * The season the NCAA calendar is in. A season starts in the fall, so from
 * July 1 we count the new year; before July 1 we are still in the old one.
 */
export function activeSeasonStart(now: Date = new Date()): number {
  const year = now.getFullYear();
  return now.getMonth() >= 6 ? year : year - 1;
}

function seasonLabel(start: number, end: number): string {
  return end > start ? `${start}-${String(end).slice(-2)}` : String(start);
}

/** "Aug 15(Sat)" -> month 8, day 15. Returns null when the text is not a date. */
function parseMonthDay(text: string): { month: number; day: number } | null {
  const match = /([A-Za-z]{3,})\.?\s+(\d{1,2})/.exec(text);
  if (!match) return null;
  const month = MONTHS.indexOf(match[1].slice(0, 3).toLowerCase());
  const day = Number(match[2]);
  if (month < 0 || !Number.isFinite(day)) return null;
  return { month, day };
}

/** "6 p.m." -> 18:00. Returns null when the text has no time. */
function parseClock(text: string): { hour: number; minute: number } | null {
  const match = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m/i.exec(text);
  if (!match) return null;
  let hour = Number(match[1]) % 12;
  if (match[3].toLowerCase() === 'p') hour += 12;
  return { hour, minute: match[2] ? Number(match[2]) : 0 };
}

/**
 * The page title holds the season year: "2026 Women's Volleyball Schedule" or
 * "2026-27 Men's Basketball Schedule". A sport that the school does not play
 * gives the template text instead, which marks the page as empty.
 */
function seasonYears(title: string): { start: number; end: number } | null {
  if (title.includes('@season') || title.includes('@sport')) return null;
  const match = /(\d{4})(?:-(\d{2,4}))?/.exec(title);
  if (!match) return null;
  const start = Number(match[1]);
  let end = start;
  if (match[2]) {
    const raw = match[2];
    end = raw.length === 2 ? Math.floor(start / 100) * 100 + Number(raw) : Number(raw);
  }
  return { start, end };
}

function parseGameCards($: cheerio.CheerioAPI, sportId: string, years: { start: number; end: number }) {
  const games: SchoolSiteGame[] = [];

  $('[data-test-id="s-game-card-standard__root"]').each((_index, element) => {
    const card = $(element);
    const dateText = card
      .find('[data-test-id="s-game-card-standard__header-game-date-details"]')
      .text()
      .trim();
    const opponent = card
      .find('[data-test-id="s-game-card-standard__header-team-opponent-link"]')
      .first()
      .text()
      .trim();
    const monthDay = parseMonthDay(dateText);
    if (!opponent || !monthDay) return;

    // A season that runs over New Year keeps July to December in its first year.
    const year = monthDay.month >= 6 ? years.start : years.end;

    // Some pages print a start time and some do not. Only use a time the page shows.
    const dateOnly = `${year}-${String(monthDay.month + 1).padStart(2, '0')}-${String(
      monthDay.day,
    ).padStart(2, '0')}`;
    const timeText = card
      .find('[data-test-id="s-game-card-standard__header-game-time"], [data-test-id="s-game-card-standard__header-game-time-link"]')
      .first()
      .text()
      .trim();
    const hasTime = /[ap]\.?m/i.test(timeText);
    const clock = parseClock(timeText);
    const pad = (value: number) => String(value).padStart(2, '0');
    const date = hasTime && clock
      ? `${dateOnly}T${pad(clock.hour)}:${pad(clock.minute)}:00`
      : `${dateOnly}T00:00:00`;

    const stamp = card.find('[data-test-id="s-stamp__root"]').text().trim().toLowerCase();
    const venue =
      card
        .find('[data-test-id="s-game-card-facility-and-location__standard-facility-title"]')
        .text()
        .trim() ||
      card
        .find('[data-test-id="s-game-card-facility-and-location__details-standard"] a')
        .first()
        .text()
        .trim();
    const result = card
      .find('[data-test-id="s-game-card-standard__header-game-team-score"]')
      .text()
      .trim();
    // Some cards link to an ESPN watch page that carries the ESPN game id.
    // That is a real event identifier when present; leave it out otherwise.
    const watchHref = card.find('a[href*="gameId="]').first().attr('href') ?? '';
    const eventIdMatch = /[?&](?:amp;)?gameId=(\d+)/i.exec(watchHref);

    games.push({
      date,
      sportId,
      opponent: opponent.replace(/\s+/g, ' '),
      home: stamp !== 'at',
      venue: venue || null,
      result: result || null,
      ...(eventIdMatch ? { eventId: eventIdMatch[1] } : {}),
    });
  });

  return games;
}

/**
 * Some schools draw the schedule list in the browser, but still publish the
 * whole season as schema.org data in the page. That copy has the dates, the
 * teams and the venue, but no score, so the result stays empty.
 */
function parseLdJson($: cheerio.CheerioAPI, sportId: string, schoolId: string) {
  const hints = SELF_NAME_HINTS[schoolId] ?? [schoolId];
  const games: SchoolSiteGame[] = [];

  $('script[type="application/ld+json"]').each((_index, element) => {
    const text = $(element).text().trim();
    if (!text.startsWith('[') && !text.startsWith('{')) return;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return;
    }
    const events = Array.isArray(data) ? data : [data];

    for (const event of events) {
      if (!event || typeof event !== 'object') continue;
      const row = event as Record<string, any>;
      if (row['@type'] !== 'SportsEvent') continue;

      const startDate = typeof row.startDate === 'string' ? row.startDate : '';
      if (!startDate) continue;

      const homeName = String(row.homeTeam?.name ?? '').trim();
      const awayName = String(row.awayTeam?.name ?? '').trim();
      if (!homeName || !awayName) continue;

      const score = (name: string) =>
        hints.reduce(
          (best, hint) => (name.toLowerCase().includes(hint) ? Math.max(best, hint.length) : best),
          0,
        );
      const homeIsSelf = score(homeName) > score(awayName);
      const opponent = homeIsSelf ? awayName : homeName;
      if (!opponent) continue;

      games.push({
        date: startDate.length >= 19 ? startDate.slice(0, 19) : `${startDate.slice(0, 10)}T00:00:00`,
        sportId,
        opponent,
        home: homeIsSelf,
        venue: String(row.location?.name ?? '').trim() || null,
        result: null,
      });
    }
  });

  return games;
}

const FULL_MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/**
 * The print view of a SIDEARM schedule is a plain table that works without
 * JavaScript. Rows look like "September 3, 2026 (Thursday)" with the time, the
 * home or away mark, the opponent, the site and a result such as "W, 3-2".
 */
function parsePrintTable($: cheerio.CheerioAPI, sportId: string) {
  const games: SchoolSiteGame[] = [];
  let firstMonth: number | null = null;

  $('tr.sidearm-schedule-game').each((_index, element) => {
    const row = $(element);
    const cells = row.find('td');
    const dateText = cells.eq(0).text().replace(/\s+/g, ' ').trim();

    const timeText = cells.eq(1).text().trim();
    const dateMatch = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(dateText);
    const monthName = dateMatch?.[1].toLowerCase() ?? '';
    const month = FULL_MONTHS.indexOf(monthName);
    const day = Number(dateMatch?.[2]);
    const year = Number(dateMatch?.[3]);
    if (month < 0 || !Number.isFinite(day) || !Number.isFinite(year)) return;

    // The opponent cell also holds the conference tag, so read the name only.
    const opponentCell = cells.eq(3).clone();
    opponentCell.find('.sidearm-schedule-game-conference').remove();
    const opponent = opponentCell.text().replace(/\s+/g, ' ').trim();
    if (!opponent) return;

    // The time can sit in a different column on each page, so find it by shape.
    const clock = parseClock(
      cells
        .filter((_cellIndex, cell) => /\d{1,2}(:\d{2})?\s*[ap]\.?m/i.test($(cell).text()))
        .first()
        .text()
        .trim() || timeText,
    );
    const pad = (value: number) => String(value).padStart(2, '0');
    const date = clock
      ? `${year}-${pad(month + 1)}-${pad(day)}T${pad(clock.hour)}:${pad(clock.minute)}:00`
      : `${year}-${pad(month + 1)}-${pad(day)}T00:00:00`;

    const away =
      row.hasClass('sidearm-schedule-away-game') ||
      /\baway\b/i.test(cells.eq(2).text());

    const resultText = row
      .find('td')
      .filter((_cellIndex, cell) => /^[WL]\s*,?\s*\d+\s*-\s*\d+/.test($(cell).text().trim()))
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim();
    const resultMatch = /^([WL])\s*,?\s*(\d+)\s*-\s*(\d+)/.exec(resultText);
    const result = resultMatch
      ? `${resultMatch[1]}, ${resultMatch[2]}-${resultMatch[3]}`
      : resultText || null;

    games.push({
      date,
      sportId,
      opponent,
      home: !away,
      venue: cells.eq(4).text().replace(/\s+/g, ' ').trim() || null,
      result,
    });

    if (firstMonth === null) firstMonth = month;
  });

  if (firstMonth === null) return null;

  // A spring game listed before the first fall game (a spring showcase, for
  // example) belongs to the season before, so leave it out.
  let kept = games;
  const firstFall = games.find((game) => Number(game.date.slice(5, 7)) >= 7);
  if (firstFall) {
    const withoutSpring = games.filter(
      (game) =>
        Number(game.date.slice(5, 7)) >= 7 || game.date.slice(0, 10) > firstFall.date.slice(0, 10),
    );
    if (withoutSpring.length > 0) kept = withoutSpring;
  }

  // A season starts in the fall year, so a January date belongs to the year before.
  let start: number | null = null;
  let hasSpring = false;
  for (const game of kept) {
    const month = Number(game.date.slice(5, 7));
    const year = Number(game.date.slice(0, 4));
    if (month < 7) hasSpring = true;
    const seasonOfGame = month >= 7 ? year : year - 1;
    if (start === null || seasonOfGame < start) start = seasonOfGame;
  }
  if (start === null) return null;
  return { games: kept, years: { start, end: hasSpring ? start + 1 : start } };
}

function parsePage(html: string, sportId: string, schoolId: string) {
  const $ = cheerio.load(html);
  const years = seasonYears($('title').text());

  if (years) {
    const cards = parseGameCards($, sportId, years);
    if (cards.length > 0) return { years, games: cards };
  }

  // Older pages and the print view keep the whole season in a plain table.
  const table = parsePrintTable($, sportId);
  if (table && table.games.length > 0) {
    // The title says how the school names the season, so prefer it when the
    // season is the same one the table shows.
    return { games: table.games, years: years?.start === table.years.start ? years : table.years };
  }

  if (!years) return null;

  // A page drawn in the browser still carries the season as schema.org data.
  return {
    years,
    games: parseLdJson($, sportId, schoolId).filter((game) =>
      Number.isFinite(new Date(game.date).getTime()),
    ),
  };
}

interface HtmlFetch {
  html: string | null;
  /** True for a timeout, network error or server error (not a plain 404). */
  providerError: boolean;
  error?: string;
}

async function fetchHtml(url: string, deadline: number): Promise<HtmlFetch> {
  const remaining = deadline - Date.now();
  if (remaining <= 50) {
    return { html: null, providerError: true, error: 'School schedule request timed out.' };
  }
  const timeout = Math.min(REQUEST_TIMEOUT_MS, remaining);
  try {
    const response = await axios.get<string>(url, {
      timeout,
      signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      responseType: 'text',
    });
    if (response.status !== 200 || typeof response.data !== 'string') {
      return {
        html: null,
        providerError: response.status >= 500,
        error: `HTTP ${response.status}`,
      };
    }
    return { html: response.data, providerError: false };
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    // A missing slug page is normal; a network error, timeout or 5xx is not.
    if (status && status >= 400 && status < 500) {
      return { html: null, providerError: false, error: `HTTP ${status}` };
    }
    return {
      html: null,
      providerError: true,
      error: error instanceof Error ? error.message : 'request failed',
    };
  }
}

async function fetchFromSite(
  schoolId: string,
  sportId: string,
  seasonStart: number,
): Promise<SchoolSiteSeason> {
  const baseUrl = SCHOOL_SCHEDULE_SITES[schoolId];
  const empty: SchoolSiteSeason = {
    games: [],
    season: String(seasonStart),
    seasonStart,
  };
  if (!baseUrl) return empty;

  const deadline = Date.now() + OVERALL_TIMEOUT_MS;
  const candidates = SPORT_SLUGS[sportId] ?? [sportId];
  const known = resolvedSlugs.get(`${schoolId}:${sportId}`);
  const slugs = known ? [known, ...candidates.filter((slug) => slug !== known)] : candidates;
  let sawPage = false;
  let lastProviderError = '';

  for (const slug of slugs) {
    // Ask for the season by name so finished results stay until July 1.
    for (const url of [
      `${baseUrl}/sports/${slug}/schedule/${seasonStart}`,
      `${baseUrl}/sports/${slug}/schedule`,
    ]) {
      if (Date.now() >= deadline) {
        throw new Error('The school schedule lookup timed out.');
      }
      // Normal and print views run together. The print view holds the season
      // table when the normal page needs JavaScript, and keeps scores the data
      // copy may leave out.
      const responses = await Promise.all(
        [url, `${url}?print=true`].map((candidate) => fetchHtml(candidate, deadline)),
      );
      let best: { years: { start: number; end: number }; games: SchoolSiteGame[] } | null = null;
      for (const response of responses) {
        if (!response.html) {
          if (response.providerError) lastProviderError = response.error ?? 'provider error';
          continue;
        }
        sawPage = true;
        const page = parsePage(response.html, sportId, schoolId);
        if (!page || page.years.start !== seasonStart) continue;
        if (!best) {
          best = page;
          continue;
        }
        const scored = (games: SchoolSiteGame[]) =>
          games.filter((game) => game.result).length * 1000 + games.length;
        if (scored(page.games) > scored(best.games)) best = page;
      }

      if (best) {
        resolvedSlugs.set(`${schoolId}:${sportId}`, slug);
        return {
          games: best.games,
          season: seasonLabel(best.years.start, best.years.end),
          seasonStart,
        };
      }
      // A timeout or server error on both views is an outage, not proof that
      // the season is empty. Stop at once instead of trying more slugs.
      if (!responses.some((response) => response.html) && lastProviderError) {
        throw new Error(`The school athletics site did not answer: ${lastProviderError}`);
      }
      if (Date.now() >= deadline) {
        throw new Error('The school schedule lookup timed out.');
      }
    }
  }

  if (!sawPage && lastProviderError) {
    throw new Error(`The school athletics site did not answer: ${lastProviderError}`);
  }
  return empty;
}

function staleSeason(cached: CacheEntry, key: string): SchoolSiteSeason {
  const retryAfterMs = (failures.get(key)?.retryAfter ?? 0) - Date.now();
  return {
    ...cached.season,
    stale: true,
    unavailable: true,
    lastSuccessAt: new Date(cached.fetchedAt).toISOString(),
    refreshing: false,
    ...(retryAfterMs > 0 ? { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) } : {}),
  };
}

async function hydrateSnapshot(key: string): Promise<void> {
  if (cache.has(key) || snapshotChecked.has(key)) return;
  const running = hydratePromises.get(key);
  if (running) return running;
  const task = (async () => {
    try {
      const saved = await getFeedSnapshot<SchoolSiteSeason>(`school-schedule:${key}`);
      if (saved && Array.isArray(saved.data?.games)) {
        cache.set(key, { season: saved.data, fetchedAt: saved.fetchedAt });
        hydratedKeys.add(key);
      }
    } catch {
      // The snapshot is optional; the provider fills the cache.
    } finally {
      snapshotChecked.add(key);
      hydratePromises.delete(key);
    }
  })();
  hydratePromises.set(key, task);
  return task;
}

function backoffFor(attempts: number): number {
  return Math.min(FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)), FAILURE_MAX_MS);
}

/**
 * Season schedule for one school and one sport, from the school's own site.
 * A result is cached for half an hour, identical requests share one fetch, and
 * a failed lookup is retried after a bounded backoff (15 s up to 5 min).
 */
export async function fetchSchoolSiteSchedule(
  schoolId: string,
  sportId: string,
  now: Date = new Date(),
): Promise<SchoolSiteSeason> {
  const seasonStart = activeSeasonStart(now);
  const key = `${schoolId}:${sportId}:${seasonStart}`;
  await hydrateSnapshot(key);
  const cached = cache.get(key);
  const currentTime = Date.now();
  const failure = failures.get(key);

  const startFetch = (): Promise<SchoolSiteSeason> => {
    const running = inFlight.get(key);
    if (running) return running;
    let request: Promise<SchoolSiteSeason>;
    request = fetchFromSite(schoolId, sportId, seasonStart)
      .then((season) => {
        const fetchedAt = Date.now();
        cache.set(key, { season, fetchedAt });
        hydratedKeys.delete(key);
        failures.delete(key);
        void saveFeedSnapshot(`school-schedule:${key}`, season, fetchedAt);
        return season;
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : 'School schedule lookup failed.';
        const attempts = (failures.get(key)?.attempts ?? 0) + 1;
        const delay = backoffFor(attempts);
        failures.set(key, { attempts, retryAfter: Date.now() + delay, message });
        console.log(`School schedule fetch failed for ${key}: ${message}`);
        if (cached) return staleSeason(cached, key);
        throw new Error(message);
      })
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      });
    inFlight.set(key, request);
    return request;
  };

  if (cached) {
    if (failure && currentTime < failure.retryAfter) return staleSeason(cached, key);
    const fresh = currentTime - cached.fetchedAt < CACHE_TTL_MS && !hydratedKeys.has(key);
    if (fresh) return cached.season;

    // Verified saved or expired season: return at once and refresh in the
    // background with one shared request. A failure keeps the saved schedule.
    if (!failure || currentTime >= failure.retryAfter) {
      void startFetch().catch(() => {});
    }
    return {
      ...cached.season,
      stale: hydratedKeys.has(key) || Boolean(failure),
      unavailable: false,
      lastSuccessAt: new Date(cached.fetchedAt).toISOString(),
      refreshing: true,
    };
  }

  if (failure && currentTime < failure.retryAfter) {
    throw new Error(failure.message);
  }

  // No verified copy exists. Wait only the short foreground budget; the
  // provider work continues and fills the cache for the next request.
  const task = startFetch();
  let timer: NodeJS.Timeout | undefined;
  let timedOut = false;
  const result = await Promise.race([
    task.then(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error }),
    ),
    new Promise<{ ok: false; timeout: true }>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve({ ok: false, timeout: true });
      }, FOREGROUND_BUDGET_MS);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });

  if ('ok' in result && result.ok) return result.value;
  if (timedOut) {
    throw new Error('The school schedule is still loading. Please try again in a moment.');
  }
  if ('error' in result) throw result.error;
  throw new Error('The school schedule lookup failed.');
}
