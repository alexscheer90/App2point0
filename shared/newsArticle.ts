/** Shared shapes for the native article reader, used by the server and app. */

export type ArticleBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string }
  | { type: "image"; src: string; alt?: string; caption?: string };

export type NewsContentPolicy =
  | "authorized-full"
  | "feed-excerpt"
  | "summary-only"
  | "awaiting-permission";

export type NewsArticleSourceKind =
  | "sidearm-api"
  | "rss"
  | "page"
  | "fan-blog-feed"
  | "summary";

export type ArticlePartialReason = "excerpt" | "permission" | "summary" | "unavailable";

/** What the native reader receives for one story. */
export interface FullArticle {
  url: string;
  title: string;
  siteHost: string;
  /** Publisher name shown in the reader. */
  siteName?: string;
  /** Original author or byline, when available. */
  author?: string;
  publishedAt?: string;
  /** Lead image from the feed or publisher page, when available. */
  imageUrl?: string;
  blocks: ArticleBlock[];
  /** Short card summary kept separate from the article body. */
  summary?: string;
  /** Source id from shared/newsSources.ts. */
  sourceId?: string;
  /** Permission policy that shaped this response. */
  sourcePolicy: NewsContentPolicy;
  /** Where the permitted body came from. */
  contentSource: NewsArticleSourceKind;
  /** True only when the complete article is shown from an authorized source. */
  fullText: boolean;
  /** Why the reader shows only part of the story. */
  partialReason?: ArticlePartialReason;
  /** True when the reader shows a partial or preview story. */
  summaryOnly?: boolean;
}
