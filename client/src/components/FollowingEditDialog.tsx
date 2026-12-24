import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import SafeImage from "@/components/SafeImage";
import { Check, Star } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { useFollowing } from "../hooks/useFollowing";
import { setFavoriteSchool, useFavoriteSchoolId } from "../lib/favoriteSchool";
import { sportIcons } from "../data/sportIcons";


interface FollowingEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lets the reader pick the schools and sports to follow, and a favorite school. */
const FollowingEditDialog = ({ open, onOpenChange }: FollowingEditDialogProps) => {
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();
  const { schools: followedSchools, sports: followedSports, toggleSchool, toggleSport, clear } = useFollowing();
  const favoriteSchoolId = useFavoriteSchoolId();

  const fullMembers = (schools ?? []).filter((school) => !school.affiliate);
  const totalFollowed = followedSchools.length + followedSports.length;

  const handleToggleSchool = (schoolId: string) => {
    if (favoriteSchoolId === schoolId && followedSchools.includes(schoolId)) {
      setFavoriteSchool(null);
    }
    toggleSchool(schoolId);
  };

  const handleFavorite = (schoolId: string) => {
    if (favoriteSchoolId === schoolId) {
      setFavoriteSchool(null);
      return;
    }
    setFavoriteSchool(schoolId);
    // A favorite school is one of your teams, so follow it too.
    if (!followedSchools.includes(schoolId)) toggleSchool(schoolId);
  };

  const handleClear = () => {
    clear();
    setFavoriteSchool(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold" style={{ color: MAC_NAVY }}>
            Edit my teams
          </DialogTitle>
          <DialogDescription>
            Tap a school to follow it. Followed teams get alerts and are used by the optional
            "Show only my teams" filter. Tap the star to pick one favorite school. The favorite
            leads Today and stands out in Scores, Standings and News while the whole conference
            stays visible.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1">
          <h3 className="text-sm font-semibold mb-2" style={{ color: MAC_NAVY }}>
            Schools
          </h3>
          <div className="space-y-1.5 mb-5">
            {fullMembers.map((school) => {
              const on = followedSchools.includes(school.id);
              const isFavorite = favoriteSchoolId === school.id;
              return (
                <div
                  key={school.id}
                  className="flex items-center gap-1 rounded-lg border p-1"
                  style={{
                    borderColor: on ? school.primaryColor : "#e5e7eb",
                    backgroundColor: on ? `${school.primaryColor}10` : "white",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleSchool(school.id)}
                    aria-pressed={on}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <SafeImage src={school.logoUrl} teamName={school.name} alt="" className="h-8 w-8 shrink-0 object-contain" />
                    <span className="flex-1 min-w-0 truncate text-sm font-medium">{school.name}</span>
                    {on && <Check className="h-4 w-4 shrink-0" style={{ color: MAC_GREEN }} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFavorite(school.id)}
                    aria-pressed={isFavorite}
                    aria-label={
                      isFavorite
                        ? `Remove ${school.name} as favorite school`
                        : `Make ${school.name} your favorite school`
                    }
                    title={isFavorite ? "Favorite school" : "Make favorite school"}
                    className="shrink-0 rounded-md p-2 transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <Star
                      className="h-5 w-5"
                      style={{ color: isFavorite ? MAC_GREEN : "#9ca3af" }}
                      fill={isFavorite ? MAC_GREEN : "none"}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <h3 className="text-sm font-semibold mb-2" style={{ color: MAC_NAVY }}>
            Sports
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {(sports ?? []).map((sport) => {
              const on = followedSports.includes(sport.id);
              const label = sport.displayName || sport.name;
              return (
                <button
                  key={sport.id}
                  type="button"
                  onClick={() => toggleSport(sport.id)}
                  aria-pressed={on}
                  className="flex items-center gap-2 rounded-lg border p-2 text-left"
                  style={{
                    borderColor: on ? MAC_GREEN : "#e5e7eb",
                    backgroundColor: on ? `${MAC_GREEN}12` : "white",
                  }}
                >
                  <span aria-hidden="true" className="text-base leading-none shrink-0">
                    {sportIcons[sport.id] ?? "🏆"}
                  </span>
                  <span className="flex-1 min-w-0 truncate text-xs font-medium">{label}</span>
                  {on && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: MAC_GREEN }} />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t">
          <Button
            variant="ghost"
            className="text-gray-600"
            onClick={handleClear}
            disabled={totalFollowed === 0}
          >
            Clear all
          </Button>
          <Button onClick={() => onOpenChange(false)} className="text-white" style={{ backgroundColor: MAC_NAVY }}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FollowingEditDialog;
