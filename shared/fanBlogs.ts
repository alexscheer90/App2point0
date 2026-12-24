/**
 * Fan blogs from outside sites, read through their public RSS feeds.
 *
 * The server fetches each feed and turns the post HTML into a small set of
 * text blocks. The app shows those blocks in its own reader and links back to
 * the original post on the blog's site.
 */

export type FanBlogBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string }
  | { type: "image"; src: string; alt?: string; caption?: string };

export interface FanBlogSource {
  id: string;
  name: string;
  /** MAC school id, such as "ballstate", when the blog follows one school. */
  schoolId?: string;
  schoolLabel: string;
  siteUrl: string;
  platform: string;
  description: string;
}

/** What the server knows about one blog's feed right now. */
export type FanBlogSourceState = "live" | "stale" | "unavailable";

export interface FanBlogSourceStatus {
  id: string;
  name: string;
  /** live = fresh feed; stale = saved posts shown; unavailable = nothing to show. */
  state: FanBlogSourceState;
  /** ISO time of the last good feed read, when known. */
  lastSuccessAt: string | null;
}

/**
 * Server-side settings for one blog. Add a new blog here with its feed and
 * hosts, then the blog appears in the app's dropdown and reader.
 */
export interface FanBlogSourceConfig extends FanBlogSource {
  /** Public RSS feed address. */
  feedUrl: string;
  /** Hosts allowed for links to original posts. */
  articleHosts: string[];
  /** Hosts allowed for images inside posts. Subdomains also match. */
  imageHosts: string[];
}

/** Real fan blogs whose public RSS feeds the app reads. */
export const FAN_BLOG_SOURCE_CONFIGS: FanBlogSourceConfig[] = [
  {
    id: "ballstate-of-the-union",
    name: "Ball State of the Union",
    schoolId: "ballstate",
    schoolLabel: "Ball State",
    siteUrl: "https://ballstateoftheunion.substack.com/",
    feedUrl: "https://ballstateoftheunion.substack.com/feed",
    platform: "Substack",
    description: "Independent Ball State athletics news and analysis.",
    articleHosts: ["ballstateoftheunion.substack.com"],
    imageHosts: ["substackcdn.com", "substack-post-media.s3.amazonaws.com"],
  },
  {
    id: "bg-football-talk",
    name: "BG Football Talk",
    schoolId: "bowlinggreen",
    schoolLabel: "Bowling Green",
    siteUrl: "https://medium.com/@bgfootballtalk",
    feedUrl: "https://medium.com/feed/@bgfootballtalk",
    platform: "Medium",
    description: "Independent Bowling Green football coverage and analysis.",
    articleHosts: ["medium.com"],
    imageHosts: ["medium.com"],
  },
];

/** Public source details the app may see. Feed URLs and host rules stay on the server. */
export const FAN_BLOG_SOURCES: FanBlogSource[] = FAN_BLOG_SOURCE_CONFIGS.map(
  ({ feedUrl: _feedUrl, articleHosts: _articleHosts, imageHosts: _imageHosts, ...source }) =>
    source,
);

export interface FanBlogPostSummary {
  /** Stable id, "sourceId/slug". */
  id: string;
  slug: string;
  sourceId: string;
  sourceName: string;
  schoolId?: string;
  schoolLabel: string;
  platform: string;
  title: string;
  excerpt: string;
  /** Original post address on the blog's site. */
  url: string;
  author: string;
  publishedAt: string;
  readMinutes: number;
  /** True when the post is read from the saved archive, not the live feed. */
  archived?: boolean;
}

export interface FanBlogPost extends FanBlogPostSummary {
  blocks: FanBlogBlock[];
}

export interface FanBlogFeedResponse {
  sources: FanBlogSource[];
  /** One status for each blog, so the app can name the blog with a problem. */
  sourceStatus: FanBlogSourceStatus[];
  posts: FanBlogPostSummary[];
  /** True when at least one blog did not answer and saved posts are shown. */
  stale: boolean;
  /** Names of blogs that could not be loaded at all. */
  unavailableSources: string[];
}
