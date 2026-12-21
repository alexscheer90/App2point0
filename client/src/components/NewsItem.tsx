import { NewsItem as NewsItemType } from "@shared/schema";
import { useMacSchools } from "../hooks/useSchool";
import { formatDistanceToNow } from "date-fns";
import ShareButton from "./ShareButton";
import { getOptimizedImagePath, handleImageError } from "../utils/imageOptimizer";
import { META_SEPARATOR } from "../lib/formatDate";
import { Star } from "lucide-react";

interface NewsItemProps {
  news: NewsItemType;
  onClick: (newsItem: NewsItemType) => void;
  isFavorite?: boolean;
}

const NewsItem = ({ news, onClick, isFavorite = false }: NewsItemProps) => {
  const { data: schools } = useMacSchools();
  
  if (!schools) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-4 mb-3 border border-gray-200 animate-pulse">
        <div className="flex">
          <div className="w-20 h-20 bg-gray-200 rounded mr-3"></div>
          <div className="flex-1">
            <div className="h-4 bg-gray-200 rounded w-1/4 mb-2"></div>
            <div className="h-5 bg-gray-200 rounded w-3/4 mb-2"></div>
            <div className="h-4 bg-gray-200 rounded w-full"></div>
          </div>
        </div>
      </div>
    );
  }
  
  const school = schools.find(s => s.id === news.schoolId);
  // By The Belt and other outside sites set a source instead of a school id.
  const label = news.source ?? school?.name;
  
  if (!label) {
    return null;
  }
  
  const timeAgo = formatDistanceToNow(new Date(news.publishedAt), { addSuffix: true });
  
  // Create a share URL for the news item
  const shareUrl = `/news/${news.id}`;
  
  const handleShareClick = (e: React.MouseEvent) => {
    // Stop propagation to prevent the parent onClick from firing
    e.stopPropagation();
  };
  
  return (
    <div 
      className={`rounded-lg shadow-sm p-4 mb-3 border cursor-pointer hover:shadow-md transition-shadow ${
        isFavorite ? "border-macgreen/50 bg-green-50/40" : "border-gray-200 bg-white"
      }`}
      onClick={() => onClick(news)}
    >
      <div className="flex">
        {news.imageUrl ? (
          <img 
            src={news.imageUrl}
            alt={news.title} 
            className="w-20 h-20 rounded object-cover mr-3"
            onError={handleImageError}
            loading="lazy"
          />
        ) : school ? (
          <div className="w-20 h-20 rounded mr-3 flex items-center justify-center bg-white">
            <img 
              src={school.logoUrl}
              alt={school.name} 
              className="w-16 h-16 object-contain"
              onError={(e) => {
                e.currentTarget.src = getOptimizedImagePath(school.name, true);
                handleImageError(e);
              }}
              loading="lazy"
            />
          </div>
        ) : (
          <div className="w-20 h-20 rounded mr-3 flex items-center justify-center bg-macnavy text-white text-xs font-bold">
            BTB
          </div>
        )}
        <div className="flex-1">
          <div className="flex items-center justify-between mb-1">
            <div className="flex flex-wrap items-center gap-y-1">
              {isFavorite && (
                <span className="mr-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-full bg-green-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-macgreenDark">
                  <Star size={8} fill="currentColor" aria-hidden="true" />
                  Your team
                </span>
              )}
              <div className="w-4 h-4 rounded-full mr-1 flex items-center justify-center bg-white overflow-hidden">
                {school ? (
                  <img 
                    src={school.logoUrl}
                    alt={school.name} 
                    className="w-3 h-3 object-contain"
                    onError={(e) => {
                      e.currentTarget.src = getOptimizedImagePath(school.name, true);
                      handleImageError(e);
                    }}
                    loading="lazy"
                  />
                ) : (
                  <span className="text-[7px] font-bold text-macgreenDark">BTB</span>
                )}
              </div>
              <span className="text-xs text-gray-600">{label}{META_SEPARATOR}{timeAgo}</span>
            </div>
            
            <div onClick={handleShareClick}>
              <ShareButton 
                url={shareUrl}
                title={`${news.title} - Mobile #MACtion`}
                description={news.summary}
                compact={true}
              />
            </div>
          </div>
          <h3 className="font-semibold text-sm mb-1">{news.title}</h3>
          <p className="text-xs text-gray-600 line-clamp-2">{news.summary}</p>
        </div>
      </div>
    </div>
  );
};

export default NewsItem;
