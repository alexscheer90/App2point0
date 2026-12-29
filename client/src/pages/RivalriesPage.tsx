import { MAC_NAVY, MAC_GREEN, MAC_GRAY } from "../theme/brand";
import React from 'react';
import { useRivalries } from '../hooks/useRivalries';
import { useMacSchools } from '../hooks/useSchool';
import RivalryCard from '../components/RivalryCard';
import { Skeleton } from '@/components/ui/skeleton';
import { Rivalry } from '@shared/schema';
import { Trophy } from 'lucide-react';

// MAC colors

const RivalriesPage = () => {
  const { data: rivalries, isLoading } = useRivalries();
  const { data: schools } = useMacSchools();

  if (isLoading || !schools) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-10 w-full mb-4" />
        <Skeleton className="h-64 w-full mb-4" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // A rivalry only renders when every school in it is in the app's school
  // data. Filtering here keeps the grid dense instead of leaving blank cells.
  const schoolIds = new Set((schools ?? []).map(school => school.id));
  const filteredRivalries = (rivalries ?? []).filter(
    (rivalry: Rivalry) =>
      schoolIds.has(rivalry.team1Id) &&
      schoolIds.has(rivalry.team2Id) &&
      (!rivalry.team3Id || schoolIds.has(rivalry.team3Id))
  );

  return (
    <div className="p-4">
      <h1 className="mb-5 text-3xl font-bold uppercase tracking-wide">
        <span style={{ color: MAC_GREEN }}>MAC</span> <span style={{ color: MAC_NAVY }}>Rivalries</span>
      </h1>
      
      {filteredRivalries.length > 0 ? (
        <div className="rivalries-grid">
          {filteredRivalries.map(rivalry => (
            <div key={rivalry.id} className="h-full">
              <RivalryCard rivalry={rivalry} />
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-md p-8 text-center border border-gray-200 flex flex-col items-center gap-2">
          <Trophy className="w-10 h-10 text-gray-300" />
          <p className="text-muted-foreground">No MAC rivalries available.</p>
        </div>
      )}
    </div>
  );
};

export default RivalriesPage;