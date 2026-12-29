import SafeImage from "@/components/SafeImage";
import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import BackLink from "../components/BackLink";
import PageHero from "../components/PageHero";
import { useArticle, type ArticleBlock } from "../hooks/useArticle";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "heading":
      return <h2>{block.text}</h2>;
    case "list":
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      );
    case "quote":
      return <blockquote>{block.text}</blockquote>;
    case "image":
      return (
        <figure>
          <SafeImage
            src={block.src}
            alt={block.alt ?? ""}
            fallbackKind="brand"
            loading="lazy"
            className="gd-article-img"
          />
        </figure>
      );
    default:
      return <p>{block.text}</p>;
  }
}

/**
 * The full news story, read inside the app. The text comes straight from the
 * school site or By The Belt. When the site does not give the story, the page
 * says so and offers the way back, instead of showing part of it.
 */
export default function NewsArticlePage() {
  const search = useSearch();
  const searchParams = useMemo(() => new URLSearchParams(search), [search]);
  const articleUrl = useMemo(() => searchParams.get("url"), [searchParams]);
  const fromChampionships = searchParams.get("from") === "championships";
  const returnHref = fromChampionships ? "/championships" : "/news";
  const returnLabel = fromChampionships
    ? "Return to the Championship Tracker"
    : "Return to the news feed";
  const fallbackText = fromChampionships
    ? "The full text of this source is not available here. Go back to the Championship Tracker and try another source."
    : "The full text of this story is not available here. Go back to the news feed and try another story.";
  const fallbackLabel = fromChampionships
    ? "Back to the Championship Tracker"
    : "Back to News";
  const { data: article, isLoading } = useArticle(articleUrl);

  return (
    <div className="pb-6 page-enter">
      <div className="px-4 pt-3">
        <BackLink
          fallback={returnHref}
          label={fromChampionships ? "Championship Tracker" : "News"}
        />
      </div>
      <PageHero
        kicker={fromChampionships ? "Championship Tracker" : "MAC News"}
        title={fromChampionships ? "Championship Story" : "News Story"}
        subtitle={
          article?.siteHost
            ? `Full story from ${article.siteHost}.`
            : "The full story from the MAC news feed."
        }
        watermark="NEWS"
      />

      <div className="p-4">
        {isLoading ? (
          <div className="gd-plain-card gd-padded" aria-label="Loading story">
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : article ? (
          <article className="gd-plain-card">
            <header className="gd-article-head">
              {fromChampionships && <p className="gd-article-kicker">Source</p>}
              <h1 className="gd-article-title">{article.title}</h1>
              <p className="gd-article-meta">
                {[formatDate(article.publishedAt), article.siteHost].filter(Boolean).join(META_SEPARATOR)}
              </p>
            </header>

            <div className="gd-article-body">
              {article.blocks.map((block, index) => (
                <Block key={index} block={block} />
              ))}
            </div>

            <div className="gd-article-foot">
              <Link href={returnHref} className="gd-btn gd-btn--primary">
                {returnLabel}
              </Link>
            </div>
          </article>
        ) : (
          <div className="gd-plain-card gd-empty">
            <strong>Story not available</strong>
            <p>{fallbackText}</p>
            <Link href={returnHref} className="gd-btn gd-btn--primary">
              {fallbackLabel}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
