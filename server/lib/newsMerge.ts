import type { NewsItem } from "@shared/schema";
import { compareNewsNewestFirst, newsStoryKey } from "@shared/newsIdentity";

/**
 * Keep earlier good stories when a fetch is degraded.
 *
 * A partial feed failure (or a fallback source that returns fewer stories)
 * must not remove stories that a previous successful fetch saved. New items
 * win on the same URL, then older items fill the rest, newest first.
 */
export function mergePreservedNewsItems(
  previous: NewsItem[],
  fresh: NewsItem[],
  limit: number,
): NewsItem[] {
  const byKey = new Map<string, NewsItem>();
  const keyOf = (item: NewsItem) => newsStoryKey(item);
  for (const item of [...fresh, ...previous]) {
    const key = keyOf(item);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, item);
  }
  return Array.from(byKey.values())
    .sort(compareNewsNewestFirst)
    .slice(0, limit);
}
