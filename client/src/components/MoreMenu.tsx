import { Link } from "wouter";
import { X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetClose,
} from "@/components/ui/sheet";

import {
  Trophy,
  Award,
  Music,
  School,
  Settings,
  BookOpen,
  PlayCircle,
  Info,
  Medal,
} from "lucide-react";

import { useFollowing } from "../hooks/useFollowing";
import { useMacSchools } from "../hooks/useSchool";
import { useMacSports } from "../hooks/useMacSports";
import { sportIcon } from "../data/sportIcons";
import { MAC_NAVY, MAC_GREEN } from "../theme/brand";

interface MoreMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MoreMenu = ({ open, onOpenChange }: MoreMenuProps) => {
  const { schools: followedSchools, sports: followedSports } = useFollowing();
  const { data: schools } = useMacSchools();
  const { data: sports } = useMacSports();

  // Keep the chips in the order the reader followed them.
  const schoolChips = followedSchools
    .map((id) => (schools ?? []).find((school) => school.id === id))
    .filter((school): school is NonNullable<typeof school> => Boolean(school));

  const sportChips = followedSports
    .map((id) => (sports ?? []).find((sport) => sport.id === id))
    .filter((sport): sport is NonNullable<typeof sport> => Boolean(sport));

  const hasFollowing = schoolChips.length > 0 || sportChips.length > 0;

  const menuItems = [
    {
      icon: <School className="h-5 w-5" />,
      label: "Schools",
      path: "/schools",
    },
    {
      icon: <Trophy className="h-5 w-5" />,
      label: "Rivalries",
      path: "/rivalries",
    },
    {
      icon: <BookOpen className="h-5 w-5" />,
      label: "History",
      path: "/history",
    },
    {
      icon: <Award className="h-5 w-5" />,
      label: "Championship Tracker",
      path: "/championships",
    },
    {
      icon: <Medal className="h-5 w-5" />,
      label: "Beyond the MAC",
      path: "/beyond",
    },
    {
      icon: <PlayCircle className="h-5 w-5" />,
      label: "Highlights",
      path: "/highlights",
    },
    {
      icon: <Music className="h-5 w-5" />,
      label: "School Songs",
      path: "/sounds",
    },
    {
      icon: <Settings className="h-5 w-5" />,
      label: "Settings",
      path: "/settings",
    },
  ];

  return (
    <>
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
            {/* Following: one circle for each school and sport the reader picked. */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-3">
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
                <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {schoolChips.map((school) => (
                    <Link
                      key={`school-${school.id}`}
                      href={`/schools/${school.id}`}
                      onClick={() => onOpenChange(false)}
                      className="flex w-16 shrink-0 flex-col items-center"
                    >
                      <span
                        className="flex h-14 w-14 items-center justify-center rounded-full overflow-hidden"
                        style={{ backgroundColor: MAC_NAVY }}
                      >
                        <img src={school.logoUrl} alt="" className="h-9 w-9 object-contain" />
                      </span>
                      <span className="mt-1 w-full truncate text-center text-[10px] leading-tight text-gray-700">
                        {school.name}
                      </span>
                    </Link>
                  ))}

                  {sportChips.map((sport) => (
                    <Link
                      key={`sport-${sport.id}`}
                      href={`/standings?sport=${encodeURIComponent(sport.id)}`}
                      onClick={() => onOpenChange(false)}
                      className="flex w-16 shrink-0 flex-col items-center"
                    >
                      <span
                        className="flex h-14 w-14 items-center justify-center rounded-full text-2xl leading-none"
                        style={{ backgroundColor: MAC_NAVY }}
                        aria-hidden="true"
                      >
                        {sportIcon(sport.id)}
                      </span>
                      <span className="mt-1 w-full truncate text-center text-[10px] leading-tight text-gray-700">
                        {sport.displayName || sport.name}
                      </span>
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

            <div className="grid grid-cols-3 gap-4">
              {menuItems.map((item) => (
                <Link
                  key={item.path}
                  href={item.path}
                  onClick={() => onOpenChange(false)}
                  className="flex flex-col items-center justify-center p-4 rounded-lg hover:bg-gray-100"
                >
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center mb-2"
                    style={{ backgroundColor: `${MAC_GREEN}20` }}
                  >
                    <div className="text-green-600">{item.icon}</div>
                  </div>
                  <span className="w-full text-center text-sm font-medium leading-tight">
                    {item.label}
                  </span>
                </Link>
              ))}
            </div>

            <Link
              href="/legal"
              onClick={() => onOpenChange(false)}
              className="mt-6 flex items-center gap-2 border-t border-gray-200 pt-4 text-sm text-gray-600"
            >
              <Info className="h-4 w-4" />
              Privacy &amp; Support
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

export default MoreMenu;
