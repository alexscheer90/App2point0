import { Link } from "wouter";
import SafeImage from "@/components/SafeImage";
import { ChevronRight, Info, Settings, X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetClose,
} from "@/components/ui/sheet";

import { useFollowing } from "../hooks/useFollowing";
import {
  BOTTOM_TAB_SECTIONS,
  useBottomTabs,
  type BottomTabId,
} from "../lib/bottomTabs";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";
import { MAC_NAVY, MAC_GREEN } from "../theme/brand";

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
  "live",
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
      .filter((section): section is (typeof BOTTOM_TAB_SECTIONS)[number] =>
        Boolean(section),
      )
      .map((section) => {
        const Icon = section.icon;
        return {
          icon: <Icon className="h-5 w-5" />,
          label: section.name,
          path: section.path,
        };
      }),
    {
      icon: <Settings className="h-5 w-5" />,
      label: "Settings",
      path: "/settings",
    },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[85vh] pt-6">
        <SheetHeader className="mb-4">
          <div className="flex justify-between items-center">
            <SheetTitle className="text-lg font-bold">More</SheetTitle>
            <SheetClose className="rounded-full p-2 hover:bg-gray-200">
              <X className="h-4 w-4" />
            </SheetClose>
          </div>
        </SheetHeader>

        <div className="h-full overflow-y-auto pb-24">
          {/* Teams the reader follows, kept in one compact list. */}
          <div className="mb-5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-bold" style={{ color: MAC_NAVY }}>
                Following
              </h3>
              <Link
                href="/settings"
                onClick={() => onOpenChange(false)}
                className="text-sm font-semibold"
                style={{ color: MAC_GREEN }}
              >
                Edit
              </Link>
            </div>

            {hasFollowing ? (
              <div className="flex flex-wrap gap-2">
                {schoolChips.map((school) => (
                  <Link
                    key={`school-${school.id}`}
                    href={`/schools/${school.id}`}
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-macnavy transition-colors hover:border-macgreen hover:bg-green-50"
                  >
                    <SafeImage src={school.logoUrl} teamName={school.name} alt="" className="h-5 w-5 shrink-0 object-contain" />
                    <span className="max-w-[9rem] truncate">{school.name}</span>
                  </Link>
                ))}

                {sportChips.map((sport) => (
                  <Link
                    key={`sport-${sport.id}`}
                    href={`/standings?sport=${encodeURIComponent(sport.id)}`}
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-macnavy transition-colors hover:border-macgreen hover:bg-green-50"
                  >
                    <span aria-hidden="true" className="text-sm leading-none">
                      {sportIcon(sport.id)}
                    </span>
                    <span className="max-w-[9rem] truncate">{sport.displayName || sport.name}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <Link
                href="/settings"
                onClick={() => onOpenChange(false)}
                className="block w-full rounded-lg border border-dashed border-gray-300 p-3 text-left text-sm text-gray-500"
              >
                Follow schools and sports in Settings to see them here.
              </Link>
            )}
          </div>

          <div className="border-t border-gray-100">
            {menuItems.map((item) => (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => onOpenChange(false)}
                className="flex items-center gap-3 border-b border-gray-100 px-1 py-3.5 text-macnavy transition-colors hover:bg-gray-50 active:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
              >
                <span className="shrink-0 text-gray-500" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="flex-1 text-sm font-medium">{item.label}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
              </Link>
            ))}
          </div>

          <Link
            href="/legal"
            onClick={() => onOpenChange(false)}
            className="mt-3 flex items-center gap-2 px-1 py-3 text-sm text-gray-600 hover:text-macnavy"
          >
            <Info className="h-4 w-4" />
            Privacy &amp; Support
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default MoreMenu;
