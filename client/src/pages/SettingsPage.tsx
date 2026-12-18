import { useEffect, useState } from "react";
import { Link } from "wouter";
import { LayoutGrid, Star, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import FollowingEditDialog from "@/components/FollowingEditDialog";
import BottomTabsDialog from "@/components/BottomTabsDialog";
import BackLink from "../components/BackLink";
import { useFollowing } from "../hooks/useFollowing";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";
import { setFavoriteSchool, useFavoriteSchoolId } from "../lib/favoriteSchool";
import { useBottomTabs } from "../lib/bottomTabs";
import { MAC_GREEN } from "../theme/brand";
import { DEFAULT_SUPPORT_EMAIL } from "@shared/legal";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim() || DEFAULT_SUPPORT_EMAIL;

const SettingsPage = () => {
  const [showTeamsModal, setShowTeamsModal] = useState(false);
  const [showBottomTabs, setShowBottomTabs] = useState(false);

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
  const { tabs: bottomTabs } = useBottomTabs();

  // The favorite school is one of your teams. If it was picked before the two
  // lists were combined, add it to the followed schools once.
  useEffect(() => {
    if (favoriteSchoolId && !followedSchools.includes(favoriteSchoolId)) {
      toggleSchool(favoriteSchoolId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favoriteSchoolId, followedSchools]);

  const favoriteSchool = favoriteSchoolId
    ? (schools ?? []).find((school) => school.id === favoriteSchoolId) ?? null
    : null;

  const followedSchoolChips = followedSchools
    .map((id) => (schools ?? []).find((school) => school.id === id))
    .filter((school): school is NonNullable<typeof school> => Boolean(school));

  // Show the favorite school first, then the other followed schools.
  const schoolChips = favoriteSchool
    ? [favoriteSchool, ...followedSchoolChips.filter((school) => school.id !== favoriteSchool.id)]
    : followedSchoolChips;

  const sportChips = followedSports
    .map((id) => (sports ?? []).find((sport) => sport.id === id))
    .filter((sport): sport is NonNullable<typeof sport> => Boolean(sport));

  const total =
    new Set([...followedSchools, ...(favoriteSchoolId ? [favoriteSchoolId] : [])]).size +
    followedSports.length;

  const removeSchool = (schoolId: string) => {
    if (favoriteSchoolId === schoolId) setFavoriteSchool(null);
    if (followedSchools.includes(schoolId)) toggleSchool(schoolId);
  };

  return (
    <div className="p-4">
      <BackLink />

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="h-5 w-5" />
              My Teams
            </CardTitle>
            <Button variant="outline" size="sm" onClick={() => setShowTeamsModal(true)}>
              Edit teams
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {total === 0 ? (
            <p className="text-sm text-muted-foreground">
              No teams picked yet. Tap Edit teams to pick schools and sports.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {schoolChips.map((school) => (
                <span
                  key={`school-${school.id}`}
                  className="flex items-center gap-1 rounded-full border pl-1 pr-1.5 py-0.5 text-xs"
                  style={{ borderColor: `${school.primaryColor}66`, backgroundColor: `${school.primaryColor}0F` }}
                >
                  <img src={school.logoUrl} alt="" className="h-4 w-4 object-contain" />
                  {school.id === favoriteSchoolId && (
                    <Star
                      role="img"
                      aria-label="Favorite school"
                      className="h-3 w-3 shrink-0 fill-current"
                      style={{ color: MAC_GREEN }}
                    />
                  )}
                  <span className="max-w-[9rem] truncate">{school.name}</span>
                  <button
                    type="button"
                    onClick={() => removeSchool(school.id)}
                    aria-label={`Remove ${school.name} from my teams`}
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
                    aria-label={`Remove ${sport.displayName || sport.name} from my teams`}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-black/5"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="border-t pt-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">Show only my teams</p>
                <p className="text-sm text-muted-foreground">
                  {total === 0
                    ? "Pick teams to turn this on."
                    : "Scores and News show only the teams you follow."}
                </p>
              </div>
              <Switch
                checked={filterOn && total > 0}
                onCheckedChange={() => toggleFilter()}
                disabled={total === 0}
                aria-label="Show only my teams"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <LayoutGrid className="h-5 w-5" />
              Bottom Bar
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => setShowBottomTabs(true)}
              aria-label="Edit bottom bar"
            >
              Edit
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Pick the four shortcuts shown at the bottom of the app. More stays on the right for
            every other section.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {bottomTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <span
                  key={tab.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-macnavy"
                >
                  <Icon className="h-3.5 w-3.5 text-gray-500" aria-hidden="true" />
                  {tab.name}
                </span>
              );
            })}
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
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${SUPPORT_EMAIL}?subject=Mobile%20MACtion%20feedback`}>
                Send feedback
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/legal">Privacy &amp; Support</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <FollowingEditDialog open={showTeamsModal} onOpenChange={setShowTeamsModal} />
      <BottomTabsDialog open={showBottomTabs} onOpenChange={setShowBottomTabs} />
    </div>
  );
};

export default SettingsPage;
