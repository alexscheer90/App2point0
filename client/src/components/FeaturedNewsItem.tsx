import { MAC_NAVY } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import { NewsItem } from "@shared/schema";
import { readableText } from "../lib/colorContrast";
import { useMacSchools } from "../hooks/useSchool";
import { formatDistanceToNow } from "date-fns";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import ShareButton from "./ShareButton";
import { META_SEPARATOR } from "../lib/formatDate";
import { newsShareTarget } from "../lib/newsShare";

interface FeaturedNewsItemProps {
  news: NewsItem;
  onClick: (newsItem: NewsItem) => void;
  isFavorite?: boolean;
}

const FeaturedNewsItem = ({ news, onClick, isFavorite = false }: FeaturedNewsItemProps) => {
  const { data: schools } = useMacSchools();
  
  if (!schools) {
    return (
      <div className="bg-white rounded-lg shadow-md overflow-hidden border border-gray-200 mb-4 animate-pulse">
        <div className="w-full h-48 bg-gray-200"></div>
        <div className="p-4">
          <div className="h-4 bg-gray-200 rounded w-1/4 mb-2"></div>
          <div className="h-6 bg-gray-200 rounded w-3/4 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-full mb-3"></div>
          <div className="h-4 bg-gray-200 rounded w-1/4"></div>
        </div>
      </div>
    );
  }
  
  const school = schools.find(s => s.id === news.schoolId);
  // By The Belt sets a source name instead of a school id.
  const label = news.source ?? school?.name;
  
  if (!label) {
    return null;
  }
  
  const timeAgo = formatDistanceToNow(new Date(news.publishedAt), { addSuffix: true });
  
  // Share the real article route, or the outlet URL for a national story.
  const shareUrl = newsShareTarget(news);
  
  const handleShareClick = (e: React.MouseEvent) => {
    // Stop propagation to prevent any parent onClick from firing
    e.stopPropagation();
  };
  const schoolBackground = school?.primaryColor ?? MAC_NAVY;
  const schoolText = readableText(schoolBackground, school?.secondaryColor ?? "#FFFFFF");
  
  return (
    <div
      className={`bg-white rounded-lg shadow-md overflow-hidden border mb-4 ${
        isFavorite ? "border-macgreen/50 ring-1 ring-macgreen/20" : "border-gray-200"
      }`}
    >
      {news.imageUrl ? (
        <SafeImage
          src={news.imageUrl}
          alt={news.title}
          fallbackKind="brand"
          className="w-full h-48 object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div 
          className="w-full h-48 flex items-center justify-center"
          style={{ backgroundColor: schoolBackground }}
        >
          <span className="text-4xl font-bold" style={{ color: schoolText }}>
            {label}
          </span>
        </div>
      )}
      <div className="p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex flex-wrap items-center gap-y-1">
            {isFavorite && (
              <span className="mr-2 inline-flex shrink-0 items-center gap-0.5 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-macgreenDark">
                <Star size={9} fill="currentColor" aria-hidden="true" />
                Your team
              </span>
            )}
            {school?.logoUrl ? (
              <SafeImage
                src={school.logoUrl}
                teamName={school.name}
                fallbackLabel={school.shortName.charAt(0)}
                alt={`${school.name} logo`}
                className="w-5 h-5 mr-2 shrink-0 rounded-full object-contain"
                loading="lazy"
              />
            ) : (
              <div 
                className="w-5 h-5 mr-2 rounded-full flex items-center justify-center"
                style={{ backgroundColor: schoolBackground }}
              >
                <span className="text-[8px] font-bold" style={{ color: schoolText }}>
                  {school
                    ? school.shortName.charAt(0)
                    : (news.source ?? "B").charAt(0).toUpperCase()}
                </span>
              </div>
            )}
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
        <h3 className="font-bold text-lg mb-1">{news.title}</h3>
        <p className="text-sm text-gray-600 mb-3">{news.summary}</p>
        
        <div className="flex justify-between items-center">
          <Button 
            variant="link" 
            className="p-0 h-auto min-h-11 inline-flex items-center text-[#C8102E] text-sm font-medium"
            onClick={() => onClick(news)}
          >
            Read More
          </Button>
          
          <div onClick={handleShareClick} className="md:hidden">
            <ShareButton 
              url={shareUrl}
              title={`${news.title} - Mobile #MACtion`}
              description={news.summary}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default FeaturedNewsItem;
