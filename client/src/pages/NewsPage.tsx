import { useMemo, useState } from "react";
import SafeImage from "@/components/SafeImage";
import { Link } from "wouter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMacSchools } from "../hooks/useSchool";
import { useNews, type NewsFollowingFilters } from "../hooks/useNews";
import { useFollowing } from "../hooks/useFollowing";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { formatDate, META_SEPARATOR } from "../lib/formatDate";
import PageHero from "../components/PageHero";
import FeaturedNewsItem from "../components/FeaturedNewsItem";
import NewsItem from "../components/NewsItem";
import PublisherBrowserActions from "../components/PublisherBrowserActions";
import { hasNativeArticleReader } from "../lib/publisherBrowser";
import { Skeleton } from "@/components/ui/skeleton";
import { NewsItem as NewsItemType } from "@shared/schema";
import { readableText } from "../lib/colorContrast";
import { usePersistentState } from "../hooks/usePersistentState";

const NewsPage = () => {
  // One school, By The Belt, or everything. The feed opens on All News and stays
  // there until the reader picks a school here. The shared switch narrows it further.
  const [favoriteFilter, setFavoriteFilter] = usePersistentState("news:filter", "all");
  const [selectedNews, setSelectedNews] = useState<NewsItemType | null>(null);
  const [showNewsDialog, setShowNewsDialog] = useState(false);

  const { filterOn, schools: followedSchools, sports: followedSports } = useFollowing();
  const favoriteSchoolId = useFavoriteSchoolId();

  const { data: schools, isLoading: isSchoolsLoading } = useMacSchools();

  // The same switch that filters Scores and Standings filters this feed.
  // The server applies these filters before pagination, so every matching
  // story stays reachable on its own page.
  const followingKey = `${followedSchools.join(",")}|${followedSports.join(",")}`;
  const followingFilters = useMemo<NewsFollowingFilters>(() => {
    if (!filterOn) return {};
    return { schools: followedSchools, sports: followedSports };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterOn, followingKey]);

  const {
    featuredNews,
    regularNews,
    isLoading: isNewsLoading,
    error: newsError,
    refetch: refetchNews,
    isFetching: isNewsFetching,
    loadMore,
    hasMore,
    isLoadingMore,
    stale,
    refreshing,
    updatedAt,
  } = useNews(favoriteFilter, undefined, favoriteSchoolId, { filters: followingFilters });

  const handleFilterBySchool = (value: string) => {
    setFavoriteFilter(value);
  };

  const handleNewsClick = (newsItem: NewsItemType) => {
    setSelectedNews(newsItem);
    setShowNewsDialog(true);
  };

  const handleCloseNewsDialog = () => {
    setShowNewsDialog(false);
  };

  const newsSchool = selectedNews ? schools?.find((s) => s.id === selectedNews.schoolId) : null;

  return (
    <div className="pb-6">
      <PageHero
        kicker="Stories from every campus"
        title="News"
        watermark="NEWS"
      />
      <div className="pt-4">
      <div className="px-4 mb-4">
        <Select
          value={favoriteFilter}
          onValueChange={handleFilterBySchool}
          disabled={isSchoolsLoading}
        >
          <SelectTrigger className="gd-filter w-full">
            <SelectValue placeholder="Select a school" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All News</SelectItem>
            <SelectItem value="conference">Mid-American Conference</SelectItem>
            <SelectItem value="bythebelt">By The Belt</SelectItem>
            <SelectItem value="national">National Media</SelectItem>
            {schools?.filter((school) => !school.affiliate).map((school) => (
              <SelectItem key={school.id} value={school.id}>
                {school.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {favoriteSchoolId && favoriteFilter === "all" && (
          <p className="mt-2 text-xs text-muted-foreground">
            {filterOn
              ? "Showing your followed teams only. Your favorite team's stories come first."
              : "Your favorite team's stories come first. All schools stay in this feed."}
          </p>
        )}
      </div>

      {stale &&
        !refreshing &&
        !isNewsLoading &&
        (featuredNews.length > 0 || regularNews.length > 0) && (
          <div className="px-4 mb-4">
            <p className="text-xs text-muted-foreground" role="status">
              Some news sources did not refresh. Showing saved stories
              {updatedAt ? ` from ${formatDate(updatedAt)}` : ""}.
            </p>
          </div>
        )}

      {/* Featured News */}
      <div className="px-4 mb-6">
        {isNewsLoading && featuredNews.length === 0 ? (
          <Skeleton className="w-full h-72" />
        ) : newsError && featuredNews.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200 mb-4" role="alert">
            <p className="text-muted-foreground mb-3">
              We couldn't load news right now.
            </p>
            <Button
              variant="outline"
              onClick={() => refetchNews()}
              disabled={isNewsFetching}
            >
              {isNewsFetching ? "Trying again…" : "Try again"}
            </Button>
          </div>
        ) : featuredNews.length > 0 ? (
          <FeaturedNewsItem
            news={featuredNews[0]}
            onClick={handleNewsClick}
            isFavorite={Boolean(favoriteSchoolId && featuredNews[0].schoolId === favoriteSchoolId)}
          />
        ) : (
          <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200 mb-4">
            <p className="text-muted-foreground">
              {filterOn
                ? "No news yet for the teams and sports you follow."
                : "No featured news available."}
            </p>
          </div>
        )}
      </div>

      {/* News List */}
      <div className="px-4">
        {isNewsLoading && regularNews.length === 0 ? (
          <>
            <Skeleton className="w-full h-28 mb-3" />
            <Skeleton className="w-full h-28 mb-3" />
            <Skeleton className="w-full h-28 mb-3" />
          </>
        ) : newsError && featuredNews.length === 0 ? null : regularNews.length > 0 ? (
          <>
            {regularNews.map((item) => (
              <NewsItem
                key={item.id}
                news={item}
                onClick={handleNewsClick}
                isFavorite={Boolean(favoriteSchoolId && item.schoolId === favoriteSchoolId)}
              />
            ))}

            {hasMore && (
              <Button
                variant="ghost"
                className="w-full py-3 text-sm text-macnavy font-medium"
                onClick={loadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? "Loading more…" : "Load More News"}
              </Button>
            )}
          </>
        ) : (
          <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200">
            <p className="text-muted-foreground">
              {filterOn
                ? "No news yet for the teams and sports you follow."
                : "No news available for the selected school."}
            </p>
          </div>
        )}
      </div>

      {/* News dialog */}
      <Dialog open={showNewsDialog} onOpenChange={handleCloseNewsDialog}>
        <DialogContent className="max-w-md" aria-describedby="news-article-description">
          <DialogHeader>
            <DialogTitle>{selectedNews?.title || "News"}</DialogTitle>
            <DialogDescription id="news-article-description">
              {selectedNews?.summary || "View the details of this news article"}
            </DialogDescription>
          </DialogHeader>

          {selectedNews && (
            <div>
              {selectedNews.imageUrl && (
                <SafeImage
                  src={selectedNews.imageUrl}
                  alt={selectedNews.title}
                  fallbackKind="brand"
                  className="w-full h-48 object-cover rounded-md mb-4"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              )}

              <div className="flex items-center mb-3">
                {newsSchool && (
                  <div
                    className="w-5 h-5 mr-2 rounded-full flex items-center justify-center"
                    style={{ backgroundColor: newsSchool.primaryColor }}
                  >
                    <span
                      className="text-xs font-bold"
                      style={{ color: readableText(newsSchool.primaryColor, newsSchool.secondaryColor) }}
                    >
                      {newsSchool.shortName.charAt(0)}
                    </span>
                  </div>
                )}
                <span className="text-xs text-muted-foreground">
                  {[
                    selectedNews.author ? `By ${selectedNews.author}` : null,
                    selectedNews.source ?? newsSchool?.name,
                    formatDate(selectedNews.publishedAt),
                  ]
                    .filter(Boolean)
                    .join(META_SEPARATOR)}
                </span>
              </div>

              <p className="text-sm text-gray-700 mb-4">{selectedNews.content || selectedNews.summary}</p>

              {selectedNews.url &&
                (hasNativeArticleReader(selectedNews.url, selectedNews.external) ? (
                  <Button asChild variant="outline" className="w-full">
                    <Link href={`/news/article?url=${encodeURIComponent(selectedNews.url)}`}>
                      Read Full Article
                    </Link>
                  </Button>
                ) : (
                  <PublisherBrowserActions
                    url={selectedNews.url}
                    label={selectedNews.source ?? newsSchool?.name ?? "the publisher"}
                    onOpenInApp={() => setShowNewsDialog(false)}
                  />
                ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
};

export default NewsPage;
