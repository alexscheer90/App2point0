import { NewsItem as NewsItemType } from "@shared/schema";
import SafeImage from "@/components/SafeImage";
import { useMacSchools } from "../hooks/useSchool";
import { formatDistanceToNow } from "date-fns";
import ShareButton from "./ShareButton";
import { getOptimizedImagePath, handleImageError } from "../utils/imageOptimizer";
import { META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";
import { Star } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface NewsItemProps {
  news: NewsItemType;
  onClick: (newsItem: NewsItemType) => void;
  isFavorite?: boolean;
}

const NewsItem = ({ news, onClick, isFavorite = false }: NewsItemProps) => {
  const { data: schools } = useMacSchools();
  
  if (!schools) {
    return (
      <div className="mb-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex">
          <Skeleton className="mr-3 h-20 w-20 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      </div>
    );
  }
  
  const school = schools.find(s => s.id === news.schoolId);
  // By The Belt and national outlets set a source instead of a school id.
  const label = news.source ?? school?.name;
  
  if (!label) {
    return null;
  }

  // Short badge for a story with no school logo: "BTB" for By The Belt,
  // "MAC" for the conference, otherwise the outlet initials (ESPN -> ESP,
  // CBS Sports -> CS).
  const sourceBadge =
    label === "By The Belt"
      ? "BTB"
      : label === "Mid-American Conference"
        ? "MAC"
        : label
            .split(/\s+/)
            .map((part) => part.charAt(0))
            .join("")
            .slice(0, 3)
            .toUpperCase();
  
  const timeAgo = formatDistanceToNow(new Date(news.publishedAt), { addSuffix: true });
  
  // Share the real article route, or the outlet URL for a national story.
  const shareUrl = newsShareTarget(news);
  
  const handleShareClick = (e: React.MouseEvent) => {
    // Stop propagation to prevent the parent onClick from firing
    e.stopPropagation();
  };
  
  return (
    <div 
      className={`relative rounded-lg shadow-sm p-4 mb-3 border cursor-pointer hover:shadow-md transition-shadow ${
        isFavorite ? "border-macgreen/50 bg-green-50/40" : "border-gray-200 bg-white"
      }`}
    >
      <button
        type="button"
        onClick={() => onClick(news)}
        className="absolute inset-0 z-10 rounded-lg focus-visible:outline-none"
        aria-label={`Read ${news.title}`}
      />
      <div className="pointer-events-none relative z-0 flex">
        {news.imageUrl ? (
          <SafeImage
            src={news.imageUrl}
            alt={news.title}
            fallbackKind="brand"
            className="w-20 h-20 shrink-0 rounded object-cover mr-3"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : school ? (
          <div className="w-20 h-20 rounded mr-3 flex items-center justify-center bg-white">
            <SafeImage
              src={school.logoUrl}
              teamName={school.name}
              alt={`${school.name} logo`}
              className="w-16 h-16 object-contain"
              loading="lazy"
            />
          </div>
        ) : (
          <div className="w-20 h-20 rounded mr-3 flex items-center justify-center bg-macnavy px-1 text-center text-white text-xs font-bold">
            {sourceBadge}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-y-1 pr-10">
              {isFavorite && (
                <span className="mr-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-full bg-green-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-macgreenDark">
                  <Star size={8} fill="currentColor" aria-hidden="true" />
                  Your team
                </span>
              )}
              <div className="w-4 h-4 rounded-full mr-1 flex items-center justify-center bg-white overflow-hidden">
                {school ? (
                  <SafeImage
                    src={school.logoUrl}
                    teamName={school.name}
                    alt={`${school.name} logo`}
                    className="w-3 h-3 object-contain"
                    loading="lazy"
                  />
                ) : (
                  <span className="text-[7px] font-bold text-macgreenDark">{sourceBadge}</span>
                )}
              </div>
              <span className="text-xs text-gray-600">{label}{META_SEPARATOR}{timeAgo}</span>
            </div>
          </div>
          <h3 className="font-semibold text-sm mb-1">{news.title}</h3>
          <p className="text-xs text-gray-600 line-clamp-2">{news.summary}</p>
        </div>
      </div>
      <div
        className="pointer-events-auto absolute right-3 top-3 z-20"
        onClick={handleShareClick}
      >
        <ShareButton
          url={shareUrl}
          title={`${news.title} - Mobile #MACtion`}
          description={news.summary}
          compact={true}
        />
      </div>
    </div>
  );
};

export default NewsItem;
