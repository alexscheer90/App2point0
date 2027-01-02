import { useRef, useState } from "react";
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
  const moreButtonRef = useRef<HTMLButtonElement>(null);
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
      <nav aria-label="Main navigation" className="app-bottom-nav pad-safe-sides">
        {/* The four shortcuts are chosen in Settings. */}
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavItem
              key={tab.id}
              to={tab.path}
              icon={<Icon className="h-5 w-5" strokeWidth={2} />}
              label={tab.label}
              active={activeSectionId === tab.id}
            />
          );
        })}
        <button
          ref={moreButtonRef}
          type="button"
          onClick={() => setMoreMenuOpen(true)}
          aria-label="More"
          aria-haspopup="dialog"
          aria-expanded={moreMenuOpen}
          className={`app-nav-item ${moreActive ? "is-active" : ""}`}
        >
          <MoreHorizontal className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          <span className="app-nav-label">More</span>
        </button>
      </nav>

      <MoreMenu
        open={moreMenuOpen}
        onOpenChange={(open) => {
          setMoreMenuOpen(open);
          // Return keyboard focus to the button that opened the sheet.
          if (!open) window.setTimeout(() => moreButtonRef.current?.focus(), 0);
        }}
      />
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
    <Link href={to} aria-current={active ? "page" : undefined} className={`app-nav-item ${active ? "is-active" : ""}`}>
      {icon}
      <span className="app-nav-label">{label}</span>
    </Link>
  );
};

export default BottomNav;
