import { NewsItem } from '@shared/schema';
import { apiUrl } from '../lib/apiBase';

/**
 * News for one school, or for every MAC school.
 *
 * The server builds this list from each school's SIDEARM news API, so every
 * sport is included and the dates are current. The old client-side RSS parser
 * only saw the "general" category, which some schools stopped updating years
 * ago.
 */
async function fetchNews(schoolId?: string): Promise<NewsItem[]> {
  try {
    const url = schoolId && schoolId !== 'all'
      ? `/api/news?schoolId=${encodeURIComponent(schoolId)}`
      : '/api/news';

    const response = await fetch(apiUrl(url));
    if (!response.ok) throw new Error(`${response.status}: ${response.statusText}`);
    const data = (await response.json()) as NewsItem[];
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error(`Error fetching news${schoolId ? ` for ${schoolId}` : ''}:`, error);
    return [];
  }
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
