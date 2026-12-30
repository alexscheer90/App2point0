import { NewsItem } from '@shared/schema';
import { apiUrl } from '../lib/apiBase';
import { fetchWithRetry } from '../lib/http';

/**
 * News for one school, or for every MAC school.
 *
 * The server builds this list from each school's SIDEARM news API, so every
 * sport is included and the dates are current. The old client-side RSS parser
 * only saw the "general" category, which some schools stopped updating years
 * ago.
 */
async function fetchNews(schoolId?: string): Promise<NewsItem[]> {
  const url = schoolId && schoolId !== 'all'
    ? `/api/news?schoolId=${encodeURIComponent(schoolId)}`
    : '/api/news';

  const response = await fetchWithRetry(apiUrl(url), { timeoutMs: 20_000 });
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
  const data = (await response.json()) as NewsItem[];
  if (!Array.isArray(data)) throw new Error('The news service returned an invalid response.');
  return data;
}

/**
 * Fetches news for a school. Kept for existing callers; the feed URL is no
 * longer used because the server knows where each school publishes.
 */
export async function fetchSchoolNewsFeed(schoolId: string, _feedUrl?: string): Promise<NewsItem[]> {
  return fetchNews(schoolId);
}

/**
 * Fetches news from all MAC schools, newest first.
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
