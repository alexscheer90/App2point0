import { Link } from "wouter";
import { ChevronRight, Info, Settings, X } from "lucide-react";
import LogoPlate from "@/components/LogoPlate";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetClose,
} from "@/components/ui/sheet";
import { useFollowing } from "../hooks/useFollowing";
import { BOTTOM_TAB_SECTIONS, useBottomTabs, type BottomTabId } from "../lib/bottomTabs";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";

interface MoreMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Primary sections first (so they stay reachable here when removed from the
// bottom bar), including the main News feed and Highlights, then the three
// category hubs: MAC Legacy, MACtion GameDay and MACtion Media.
const MORE_MENU_SECTION_IDS: BottomTabId[] = [
  "today",
  "scores",
  "standings",
  "scenarios",
  "schools",
  "championships",
  "news",
  "highlights",
  "legacy",
  "gameday",
  "media",
];

const MoreMenu = ({ open, onOpenChange }: MoreMenuProps) => {
  const { schools: followedSchools, sports: followedSports } = useFollowing();
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();
  const { ids: pinnedTabIds } = useBottomTabs();

  // Keep the chips in the order the reader followed them.
  const schoolChips = followedSchools
    .map((id) => (schools ?? []).find((school) => school.id === id))
    .filter((school): school is NonNullable<typeof school> => Boolean(school));

  const sportChips = followedSports
    .map((id) => (sports ?? []).find((sport) => sport.id === id))
    .filter((sport): sport is NonNullable<typeof sport> => Boolean(sport));

  const hasFollowing = schoolChips.length > 0 || sportChips.length > 0;

  // Main sections and the three category hubs stay one tap away here. An
  // earlier direct link (Rivalries, Local Eats and so on) still works and can
  // still be pinned to the bottom bar; it now sits under its hub.
  const menuItems = [
    ...MORE_MENU_SECTION_IDS.filter((id) => !pinnedTabIds.includes(id))
      .map((id) => BOTTOM_TAB_SECTIONS.find((section) => section.id === id))
      .filter((section): section is (typeof BOTTOM_TAB_SECTIONS)[number] => Boolean(section))
      .map((section) => {
        const Icon = section.icon;
        return {
          icon: <Icon className="h-[18px] w-[18px]" />,
          label: section.name,
          path: section.path,
        };
      }),
    {
      icon: <Settings className="h-[18px] w-[18px]" />,
      label: "Settings",
      path: "/settings",
    },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="gd-sheet h-[85vh] pt-5">
        <SheetHeader className="mb-3">
          <div className="gd-sheet-head">
            <SheetTitle className="gd-sheet-title">More</SheetTitle>
            <SheetClose className="gd-sheet-close" aria-label="Close menu">
              <X className="h-4 w-4" />
            </SheetClose>
          </div>
        </SheetHeader>

        <div className="h-full overflow-y-auto pb-24">
          {/* Teams the reader follows, kept in one compact list. */}
          <div className="gd-sheet-kicker">
            <h3>Following</h3>
            <Link href="/settings?edit=teams" onClick={() => onOpenChange(false)}>
              Edit
            </Link>
          </div>

          {hasFollowing ? (
            <div className="gd-sheet-chips">
              {schoolChips.map((school) => (
                <Link
                  key={`school-${school.id}`}
                  href={`/schools/${school.id}`}
                  onClick={() => onOpenChange(false)}
                  className="gd-sheet-chip"
                >
                  <LogoPlate size="xs" src={school.logoUrl} teamName={school.name} />
                  <span className="max-w-[8.5rem] truncate">{school.name}</span>
                </Link>
              ))}

              {sportChips.map((sport) => (
                <Link
                  key={`sport-${sport.id}`}
                  href={`/standings?sport=${encodeURIComponent(sport.id)}`}
                  onClick={() => onOpenChange(false)}
                  className="gd-sheet-chip"
                >
                  <span aria-hidden="true" className="text-sm leading-none">
                    {sportIcon(sport.id)}
                  </span>
                  <span className="max-w-[8.5rem] truncate">
                    {sport.displayName || sport.name}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Link
              href="/settings"
              onClick={() => onOpenChange(false)}
              className="gd-sheet-empty"
            >
              Follow schools and sports in Settings to see them here.
            </Link>
          )}

          <div className="gd-sheet-list">
            {menuItems.map((item) => (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => onOpenChange(false)}
                className="gd-sheet-row"
              >
                <span className="gd-sheet-row-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="gd-sheet-row-label">{item.label}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
              </Link>
            ))}
          </div>

          <Link href="/legal" onClick={() => onOpenChange(false)} className="gd-sheet-legal">
            <Info className="h-4 w-4" aria-hidden="true" />
            Privacy &amp; Support
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default MoreMenu;
