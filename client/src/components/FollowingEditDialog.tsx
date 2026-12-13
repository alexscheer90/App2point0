import { MAC_NAVY, MAC_GREEN } from "../theme/brand";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { useFollowing } from "../hooks/useFollowing";
import { sportIcons } from "../data/sportIcons";


interface FollowingEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lets the reader pick any number of schools and sports to follow. */
const FollowingEditDialog = ({ open, onOpenChange }: FollowingEditDialogProps) => {
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();
  const { schools: followedSchools, sports: followedSports, toggleSchool, toggleSport, clear } = useFollowing();

  const fullMembers = (schools ?? []).filter((school) => !school.affiliate);
  const totalFollowed = followedSchools.length + followedSports.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold" style={{ color: MAC_NAVY }}>
            Follow schools and sports
          </DialogTitle>
          <DialogDescription>
            Pick as many as you like. Turn on "Show only my teams" to filter Scores, Schedule and News.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1">
          <h3 className="text-sm font-semibold mb-2" style={{ color: MAC_NAVY }}>
            Schools
          </h3>
          <div className="space-y-1.5 mb-5">
            {fullMembers.map((school) => {
              const on = followedSchools.includes(school.id);
              return (
                <button
                  key={school.id}
                  type="button"
                  onClick={() => toggleSchool(school.id)}
                  aria-pressed={on}
                  className="flex w-full items-center gap-3 rounded-lg border p-2 text-left"
                  style={{
                    borderColor: on ? school.primaryColor : "#e5e7eb",
                    backgroundColor: on ? `${school.primaryColor}10` : "white",
                  }}
                >
                  <img src={school.logoUrl} alt="" className="h-8 w-8 shrink-0 object-contain" />
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">{school.name}</span>
                  {on && <Check className="h-4 w-4 shrink-0" style={{ color: MAC_GREEN }} />}
                </button>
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
            onClick={clear}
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
