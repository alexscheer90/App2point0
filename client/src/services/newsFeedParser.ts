import { NewsItem } from '@shared/schema';
import { apiUrl } from '../lib/apiBase';
import { fetchWithRetry } from '../lib/http';

/** One page of headlines from the server, newest first. */
export interface NewsPageResponse {
  items: NewsItem[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number | null;
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  refreshing: boolean;
}

/**
 * News for one school, or for every MAC school, in small pages.
 *
 * The server builds the full list from each school's SIDEARM news API, then
 * answers with only the requested headlines. The app no longer downloads
 * every story at once; older stories stay available through offset paging.
 */
/** Stable query string for one news page, including server-side filters. */
export function buildNewsPageParams(
  schoolId: string | undefined,
  options: {
    limit?: number;
    offset?: number;
    schools?: string[];
    sports?: string[];
    favoriteSchoolId?: string | null;
  } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  if (schoolId && schoolId !== 'all') params.set('schoolId', schoolId);
  params.set('limit', String(options.limit ?? 30));
  params.set('offset', String(options.offset ?? 0));
  const schools = (options.schools ?? []).map((id) => id.trim()).filter(Boolean);
  const sports = (options.sports ?? []).map((id) => id.trim()).filter(Boolean);
  if (schools.length > 0) params.set('schools', Array.from(new Set(schools)).sort().join(','));
  if (sports.length > 0) params.set('sports', Array.from(new Set(sports)).sort().join(','));
  if (options.favoriteSchoolId) params.set('favorite', options.favoriteSchoolId);
  return params;
}

export async function fetchNewsPage(
  schoolId: string | undefined,
  options: {
    limit?: number;
    offset?: number;
    schools?: string[];
    sports?: string[];
    favoriteSchoolId?: string | null;
  } = {},
): Promise<NewsPageResponse> {
  const params = buildNewsPageParams(schoolId, options);
  const response = await fetchWithRetry(apiUrl(`/api/news?${params.toString()}`), {
    // The server has a 4.5 second foreground provider wait and the shared
    // client request has an 8 second total deadline. Do not override it here.
    reportStatus: true,
  });
  if (!response.ok) {
    // A failed feed must reach the screen as an error, not look like "no news".
    let detail = '';
    try {
      const payload = await response.json();
      detail = typeof payload?.message === 'string' ? payload.message : '';
    } catch {
      // Keep the status code message.
    }
    throw new Error(detail || `News request failed (${response.status}).`);
  }
  const data = (await response.json()) as Partial<NewsPageResponse> | NewsItem[];
  if (Array.isArray(data)) {
    return {
      items: data,
      total: data.length,
      offset: 0,
      limit: data.length,
      hasMore: false,
      nextOffset: null,
      updatedAt: null,
      lastSuccessAt: null,
      stale: false,
      refreshing: false,
    };
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error('The news service returned an invalid response.');
  }
  return {
    items: data.items,
    total: Number.isFinite(Number(data.total)) ? Number(data.total) : data.items.length,
    offset: Number.isFinite(Number(data.offset)) ? Number(data.offset) : options.offset ?? 0,
    limit: Number.isFinite(Number(data.limit)) ? Number(data.limit) : options.limit ?? 30,
    hasMore: Boolean(data.hasMore),
    nextOffset: typeof data.nextOffset === 'number' ? data.nextOffset : null,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    lastSuccessAt: typeof data.lastSuccessAt === 'string' ? data.lastSuccessAt : null,
    stale: Boolean(data.stale),
    refreshing: Boolean(data.refreshing),
  };
}

async function fetchNews(schoolId?: string): Promise<NewsItem[]> {
  const page = await fetchNewsPage(schoolId, { limit: 100, offset: 0 });
  return page.items;
}

/**
 * Fetches the first page of news for a school. Kept for existing callers; the
 * feed URL is no longer used because the server knows where each school
 * publishes.
 */
export async function fetchSchoolNewsFeed(schoolId: string, _feedUrl?: string): Promise<NewsItem[]> {
  return fetchNews(schoolId);
}

/**
 * Fetches the first page of news from all MAC schools, newest first.
 */
export async function fetchAllSchoolsNews(): Promise<NewsItem[]> {
  return fetchNews();
}

/**
 * School ids that have a news source. The server holds the real URLs.
 */
export const schoolFeedUrls: Record<string, string> = {
  'akron': 'https://gozips.com/rss?path=general',
  'ballstate': 'https://ballstatesports.com/rss?path=general',
  'bowlinggreen': 'https://bgsufalcons.com/rss?path=general',
  'buffalo': 'https://ubbulls.com/rss?path=general',
  'centralmichigan': 'https://cmuchippewas.com/rss?path=general',
  'easternmichigan': 'https://emueagles.com/rss?path=general',
  'kentstate': 'https://kentstatesports.com/rss?path=general',
  'massachusetts': 'https://umassathletics.com/rss?path=general',
  'miamioh': 'https://miamiredhawks.com/rss?path=general',
  'ohio': 'https://ohiobobcats.com/rss?path=general',
  'toledo': 'https://utrockets.com/rss?path=general',
  'westernmichigan': 'https://wmubroncos.com/rss?path=general',
};
