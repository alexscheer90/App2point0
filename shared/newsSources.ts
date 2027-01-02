/**
 * Per-publisher configuration for the native article reader.
 *
 * Policies:
 * - authorized-full: the app may show the complete story when it is available
 *   from the feed, the publisher's structured story API, or the publisher page.
 * - feed-excerpt: the app shows only the permitted excerpt from the feed.
 * - summary-only: the feed gives only a headline, attribution and link.
 * - awaiting-permission: the feed may contain more, but full republication is
 *   not enabled until permission is recorded.
 *
 * RSS availability from the January 2, 2027 audit:
 * - School feeds: description excerpts only; 11 schools have full Sidearm
 *   story detail API content; Western Michigan uses page extraction.
 * - Conference: no RSS endpoint; homepage component JSON teaser only; page
 *   extraction provides the full story.
 * - By The Belt: Ghost RSS with full content:encoded.
 * - CBS Sports: short description, no content:encoded.
 * - Yahoo Sports and Athlon Sports: full content:encoded in RSS, but no
 *   recorded full-republication permission.
 * - FootballScoop and Google News: no usable article body.
 * - Fan blogs: content:encoded feeds read as capped previews by fanBlogService.
 */

import { hostMatchesDomain } from "./newsReader";
import type { NewsContentPolicy, NewsArticleSourceKind } from "./newsArticle";

export type FeedContentAvailability = "full" | "excerpt" | "summary" | "none";

export interface NewsSourceConfig {
  id: string;
  name: string;
  hosts: readonly string[];
  policy: NewsContentPolicy;
  /** What the live feed audit found for this source. */
  rssContent: FeedContentAvailability;
  /** Where permitted article body content comes from. */
  articleSource: NewsArticleSourceKind;
  notes: string;
}

const SCHOOLS: NewsSourceConfig[] = [
  {
    id: "akron",
    name: "University of Akron Athletics",
    hosts: ["gozips.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "ballstate",
    name: "Ball State University Athletics",
    hosts: ["ballstatesports.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "bowlinggreen",
    name: "Bowling Green State University Athletics",
    hosts: ["bgsufalcons.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "buffalo",
    name: "University at Buffalo",
    hosts: ["ubbulls.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "centralmichigan",
    name: "Central Michigan University Athletics",
    hosts: ["cmuchippewas.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "easternmichigan",
    name: "Eastern Michigan University Athletics",
    hosts: ["emueagles.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "kentstate",
    name: "Kent State Golden Flashes",
    hosts: ["kentstatesports.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "massachusetts",
    name: "University of Massachusetts Athletics",
    hosts: ["umassathletics.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "miamioh",
    name: "Miami University RedHawks",
    hosts: ["miamiredhawks.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "ohio",
    name: "Ohio University",
    hosts: ["ohiobobcats.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS description is an excerpt; Sidearm story detail API provides full HTML.",
  },
  {
    id: "toledo",
    name: "University of Toledo Athletics",
    hosts: ["utrockets.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "sidearm-api",
    notes: "RSS is stale and empty for current stories; Sidearm story detail API provides full HTML.",
  },
  {
    id: "westernmichigan",
    name: "Western Michigan University Athletics",
    hosts: ["wmubroncos.com"],
    policy: "authorized-full",
    rssContent: "excerpt",
    articleSource: "page",
    notes: "Sidearm API is unavailable; RSS description is an excerpt and the story page provides full HTML.",
  },
];

const OTHER_SOURCES: NewsSourceConfig[] = [
  {
    id: "conference",
    name: "Mid-American Conference",
    hosts: ["getsomemaction.com", "mac-sports.com"],
    policy: "authorized-full",
    rssContent: "summary",
    articleSource: "page",
    notes: "No RSS endpoint; homepage component JSON carries a teaser and the story page provides full HTML.",
  },
  {
    id: "bythebelt",
    name: "By The Belt",
    hosts: ["bythebelt.com"],
    policy: "authorized-full",
    rssContent: "full",
    articleSource: "rss",
    notes: "Ghost RSS carries full content:encoded; the native reader uses it without a page request.",
  },
  {
    id: "cbs",
    name: "CBS Sports",
    hosts: ["cbssports.com"],
    policy: "feed-excerpt",
    rssContent: "excerpt",
    articleSource: "rss",
    notes: "Direct RSS carries a short description and image, not content:encoded.",
  },
  {
    id: "yahoo",
    name: "Yahoo Sports",
    hosts: ["sports.yahoo.com", "yahoo.com"],
    policy: "awaiting-permission",
    rssContent: "full",
    articleSource: "rss",
    notes: "RSS carries full content:encoded, but full republication is not enabled without recorded permission; description excerpts only.",
  },
  {
    id: "athlon",
    name: "Athlon Sports",
    hosts: ["athlonsports.com"],
    policy: "awaiting-permission",
    rssContent: "full",
    articleSource: "rss",
    notes: "RSS carries full content:encoded, but full republication is not enabled without recorded permission; description excerpts only.",
  },
  {
    id: "footballscoop",
    name: "FootballScoop",
    hosts: ["footballscoop.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "RSS has title, author, date and link, with no description or content.",
  },
  {
    id: "espn",
    name: "ESPN",
    hosts: ["espn.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "Direct feed blocked; Google News supplies the headline, outlet and link only.",
  },
  {
    id: "ap",
    name: "AP News",
    hosts: ["apnews.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "Direct feed blocked; Google News supplies the headline, outlet and link only.",
  },
  {
    id: "247sports",
    name: "247Sports",
    hosts: ["247sports.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "Direct feed not used; Google News supplies the headline, outlet and link only.",
  },
  {
    id: "on3",
    name: "On3",
    hosts: ["on3.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "Direct feed not used; Google News supplies the headline, outlet and link only.",
  },
  {
    id: "google-news",
    name: "Google News",
    hosts: ["news.google.com"],
    policy: "summary-only",
    rssContent: "summary",
    articleSource: "summary",
    notes: "Aggregator links only; no publisher article body is present.",
  },
  {
    id: "ballstate-of-the-union",
    name: "Ball State of the Union",
    hosts: ["ballstateoftheunion.substack.com"],
    policy: "feed-excerpt",
    rssContent: "full",
    articleSource: "fan-blog-feed",
    notes: "Substack feed carries content:encoded; fanBlogService reads a capped preview and links to the original post.",
  },
  {
    id: "bg-football-talk",
    name: "BG Football Talk",
    hosts: ["medium.com"],
    policy: "feed-excerpt",
    rssContent: "full",
    articleSource: "fan-blog-feed",
    notes: "Medium feed carries content:encoded; fanBlogService reads a capped preview and links to the original post.",
  },
];

export const NEWS_SOURCE_CONFIGS: readonly NewsSourceConfig[] = [
  ...SCHOOLS,
  ...OTHER_SOURCES,
];

export function getNewsSourceById(id: string | null | undefined): NewsSourceConfig | undefined {
  if (!id) return undefined;
  return NEWS_SOURCE_CONFIGS.find((source) => source.id === id);
}

export function getNewsSourceForHost(hostname: string): NewsSourceConfig | undefined {
  return NEWS_SOURCE_CONFIGS.find((source) => hostMatchesDomain(hostname, source.hosts));
}

export function getNewsSourceForUrl(value: string | null | undefined): NewsSourceConfig | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    return getNewsSourceForHost(parsed.hostname);
  } catch {
    return undefined;
  }
}

/** Find a source by the outlet name stored on national news items. */
export function getNewsSourceByName(name: string | null | undefined): NewsSourceConfig | undefined {
  const key = String(name ?? "").trim().toLowerCase();
  if (!key) return undefined;
  return NEWS_SOURCE_CONFIGS.find((source) => {
    if (source.name.toLowerCase() === key) return true;
    if (source.id === "espn" && (key === "espn.com" || key === "espn")) return true;
    if (source.id === "ap" && (key === "associated press" || key === "ap news" || key === "ap")) return true;
    if (source.id === "cbs" && (key === "cbssports.com" || key === "cbs sports")) return true;
    if (source.id === "247sports" && (key === "247sports.com" || key === "247sports")) return true;
    if (source.id === "on3" && (key === "on3.com" || key === "on3")) return true;
    return false;
  });
}

export const SCHOOL_NEWS_SOURCE_IDS = SCHOOLS.map((source) => source.id);
