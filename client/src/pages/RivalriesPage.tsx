import { Trophy } from "lucide-react";
import type { Rivalry } from "@shared/schema";
import PageHero from "../components/PageHero";
import RivalryCard from "../components/RivalryCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useRivalries } from "../hooks/useRivalries";
import { useMacSchools } from "../hooks/useSchool";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";

const RivalriesPage = () => {
  const { data: rivalries, isLoading } = useRivalries();
  const { data: schools } = useMacSchools();
  const favoriteSchoolId = useFavoriteSchoolId();

  const schoolIds = new Set((schools ?? []).map((school) => school.id));

  // A rivalry only renders when every school in it is in the app's school
  // data. Filtering here keeps the grid dense instead of leaving blank cells.
  // Favorite-school rivalries come first.
  const filteredRivalries = (rivalries ?? [])
    .filter(
      (rivalry: Rivalry) =>
        schoolIds.has(rivalry.team1Id) &&
        schoolIds.has(rivalry.team2Id) &&
        (!rivalry.team3Id || schoolIds.has(rivalry.team3Id)),
    )
    .slice()
    .sort((a, b) => {
      const aFavorite = favoriteSchoolId
        ? [a.team1Id, a.team2Id, a.team3Id].includes(favoriteSchoolId)
        : false;
      const bFavorite = favoriteSchoolId
        ? [b.team1Id, b.team2Id, b.team3Id].includes(favoriteSchoolId)
        : false;
      return Number(bFavorite) - Number(aFavorite);
    });

  return (
    <div className="pb-6">
      <PageHero
        kicker="Trophy games"
        title="MAC Rivalries"
        subtitle="Trophies, streaks and the series that never end. Tap a card for the full history."
        watermark="RIVALRY"
      />

      <div className="gd-section">
        {isLoading || !schools ? (
          <div className="gd-rivalries-grid">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : filteredRivalries.length > 0 ? (
          <div className="gd-rivalries-grid">
            {filteredRivalries.map((rivalry) => (
              <RivalryCard key={rivalry.id} rivalry={rivalry} favoriteSchoolId={favoriteSchoolId} />
            ))}
          </div>
        ) : (
          <div className="gd-plain-card flex flex-col items-center gap-2 p-8 text-center">
            <Trophy className="h-10 w-10 text-gray-300" aria-hidden="true" />
            <p className="text-sm text-gray-500">No MAC rivalries available.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default RivalriesPage;
