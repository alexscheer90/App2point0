import { useState } from "react";
import { Link } from "wouter";
import { ChevronLeft, School, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import FavoriteSchoolModal from "@/components/FavoriteSchoolModal";
import FollowingEditDialog from "@/components/FollowingEditDialog";
import { useFollowing } from "../hooks/useFollowing";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import { MAC_GREEN } from "../theme/brand";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL;

const SettingsPage = () => {
  const [showFavoriteModal, setShowFavoriteModal] = useState(false);
  const [showTeamsModal, setShowTeamsModal] = useState(false);

  const {
    filterOn,
    toggleFilter,
    schools: followedSchools,
    sports: followedSports,
    toggleSchool,
    toggleSport,
  } = useFollowing();
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();

  const favoriteSchoolId = useFavoriteSchoolId();
  const favoriteSchoolName = favoriteSchoolId
    ? (schools ?? []).find((school) => school.id === favoriteSchoolId)?.name ?? favoriteSchoolId
    : null;

  const total = followedSchools.length + followedSports.length;

  const schoolChips = followedSchools
    .map((id) => (schools ?? []).find((school) => school.id === id))
    .filter((school): school is NonNullable<typeof school> => Boolean(school));

  const sportChips = followedSports
    .map((id) => (sports ?? []).find((sport) => sport.id === id))
    .filter((sport): sport is NonNullable<typeof sport> => Boolean(sport));

  return (
    <div className="p-4">
      <Link href="/scores" className="flex items-center text-macgreenDark mb-4">
        <ChevronLeft className="h-4 w-4 mr-1" />
        Back
      </Link>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Users className="h-5 w-5" />
            My Teams
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <School className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="font-medium">Favorite School</p>
                <p className="text-sm text-muted-foreground truncate">
                  {favoriteSchoolName ?? "None selected"}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowFavoriteModal(true)}>
              Change
            </Button>
          </div>

          <div className="border-t pt-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Show only my teams</p>
                <p className="text-sm text-muted-foreground">
                  {total === 0
                    ? "Pick teams below to turn this on."
                    : "Scores, Schedule and News show only the teams you follow."}
                </p>
              </div>
              <Switch
                checked={filterOn && total > 0}
                onCheckedChange={() => toggleFilter()}
                disabled={total === 0}
                aria-label="Show only my teams"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Teams you follow</p>
                <p className="text-sm text-muted-foreground">
                  {total === 0
                    ? "No schools or sports picked yet."
                    : `${total} picked`}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowTeamsModal(true)}>
                Edit teams
              </Button>
            </div>

            {total > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {schoolChips.map((school) => (
                  <span
                    key={`school-${school.id}`}
                    className="flex items-center gap-1 rounded-full border pl-1 pr-1.5 py-0.5 text-xs"
                    style={{ borderColor: `${school.primaryColor}66`, backgroundColor: `${school.primaryColor}0F` }}
                  >
                    <img src={school.logoUrl} alt="" className="h-4 w-4 object-contain" />
                    <span className="max-w-[9rem] truncate">{school.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleSchool(school.id)}
                      aria-label={`Stop following ${school.name}`}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-black/5"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}

                {sportChips.map((sport) => (
                  <span
                    key={`sport-${sport.id}`}
                    className="flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs"
                    style={{ borderColor: `${MAC_GREEN}66`, backgroundColor: `${MAC_GREEN}12` }}
                  >
                    <span aria-hidden="true">{sportIcon(sport.id)}</span>
                    <span className="max-w-[9rem] truncate">{sport.displayName || sport.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleSport(sport.id)}
                      aria-label={`Stop following ${sport.displayName || sport.name}`}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-black/5"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">About</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <p className="font-medium">Mobile MACtion</p>
            <p className="text-sm text-muted-foreground">Version {APP_VERSION}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {SUPPORT_EMAIL && (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${SUPPORT_EMAIL}?subject=Mobile%20MACtion%20feedback`}>
                  Send feedback
                </a>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link href="/legal">Privacy &amp; Support</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <FavoriteSchoolModal
        isOpen={showFavoriteModal}
        onClose={() => setShowFavoriteModal(false)}
      />

      <FollowingEditDialog open={showTeamsModal} onOpenChange={setShowTeamsModal} />
    </div>
  );
};

export default SettingsPage;
