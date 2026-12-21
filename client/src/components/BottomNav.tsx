import { useState } from "react";
import { Link } from "wouter";
import { MoreHorizontal } from "lucide-react";
import MoreMenu from "./MoreMenu";
import { BOTTOM_TAB_SECTIONS, useBottomTabs } from "../lib/bottomTabs";

interface BottomNavProps {
  activeTab: string;
}

const SECTION_TAB_IDS = new Set<string>(BOTTOM_TAB_SECTIONS.map((section) => section.id));

const BottomNav = ({ activeTab }: BottomNavProps) => {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const { tabs } = useBottomTabs();
  // The Podcasts directory uses /podcasts, but its saved shortcut id is
  // "podcast". Treat both as the same section for the active highlight.
  const activeSectionId = activeTab === "podcasts" ? "podcast" : activeTab;
  // Settings and the legal page always live under More; legal is reached from
  // the sheet's support link. Any section that is not pinned to the bottom bar
  // also lives under More, and More takes the highlight for it.
  const moreActive =
    !tabs.some((tab) => tab.id === activeSectionId) &&
    (SECTION_TAB_IDS.has(activeSectionId) ||
      activeSectionId === "settings" ||
      activeSectionId === "legal");

  return (
    <>
      {/* pad-safe-bottom lifts the tabs above the iPhone home bar. */}
      <nav
        aria-label="Main navigation"
        className="bg-white px-2 pt-3 pb-[calc(0.75rem+var(--safe-bottom))] pad-safe-sides flex items-center justify-around border-t border-border sticky bottom-0 z-30"
      >
        {/* The four shortcuts are chosen in Settings. */}
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavItem
              key={tab.id}
              to={tab.path}
              icon={<Icon className="h-5 w-5" />}
              label={tab.label}
              active={activeSectionId === tab.id}
            />
          );
        })}
        <button
          type="button"
          onClick={() => setMoreMenuOpen(true)}
          aria-label="More"
          aria-haspopup="dialog"
          aria-expanded={moreMenuOpen}
          className={`flex flex-col items-center justify-center min-w-0 flex-1 max-w-16 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
            moreActive ? "text-macgreenDark" : "text-muted-foreground"
          }`}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="mt-1 max-w-full text-center text-[10px] leading-[11px]">More</span>
        </button>
      </nav>

      <MoreMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
    </>
  );
};

interface NavItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
}

const NavItem = ({ to, icon, label, active }: NavItemProps) => {
  return (
    <Link
      href={to}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center justify-center min-w-0 flex-1 max-w-16 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${
        active ? "text-macgreenDark" : "text-muted-foreground"
      }`}
    >
      {icon}
      <span className="mt-1 max-w-full text-center text-[10px] leading-[11px] [overflow-wrap:anywhere]">
        {label}
      </span>
    </Link>
  );
};

export default BottomNav;
