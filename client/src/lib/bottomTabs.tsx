import { useSyncExternalStore } from "react";
import {
  Award,
  BookOpen,
  ChartBar,
  FileText,
  Headphones,
  Home,
  Landmark,
  ListChecks,
  MapPin,
  Medal,
  Mic,
  Music,
  Newspaper,
  PenLine,
  PlayCircle,
  Radio,
  School,
  Trophy,
  Utensils,
  type LucideIcon,
} from "lucide-react";

/**
 * The sections a reader can pin to the bottom bar. The four picks live in this
 * browser only, like following and the favorite school, so they stay personal
 * and survive a reload.
 */
export type BottomTabId =
  | "today"
  | "live"
  | "scenarios"
  | "news"
  | "scores"
  | "standings"
  | "eats"
  | "schools"
  | "rivalries"
  | "history"
  | "championships"
  | "beyond"
  | "highlights"
  | "sounds"
  | "legacy"
  | "gameday"
  | "media"
  | "podcast"
  | "blogs";

interface BottomTabSection {
  id: BottomTabId;
  /** Label shown under the icon in the bottom bar. */
  label: string;
  /** Full section name shown in Settings and the editor. */
  name: string;
  path: string;
  icon: LucideIcon;
}

export const BOTTOM_TAB_SECTIONS: BottomTabSection[] = [
  { id: "today", label: "Today", name: "Today", path: "/today", icon: Home },
  { id: "scores", label: "Scores", name: "Scores", path: "/scores", icon: FileText },
  { id: "standings", label: "Standings", name: "Standings", path: "/standings", icon: ChartBar },
  { id: "news", label: "News", name: "News", path: "/news", icon: Newspaper },
  { id: "live", label: "Live", name: "MACtion Live", path: "/live", icon: Radio },
  {
    id: "scenarios",
    label: "#MSCnarios",
    name: "#MSCnarios",
    path: "/scenarios",
    icon: ListChecks,
  },
  { id: "eats", label: "Eats", name: "Local Eats", path: "/eats", icon: Utensils },
  { id: "schools", label: "Schools", name: "Schools", path: "/schools", icon: School },
  { id: "rivalries", label: "Rivalries", name: "Rivalries", path: "/rivalries", icon: Trophy },
  { id: "history", label: "History", name: "Conference History", path: "/history", icon: BookOpen },
  {
    id: "championships",
    // "Championship" is too wide for one tab at 320 px, so the bar wraps this
    // label as "Champion" / "Tracker". Settings and the editor show the full name.
    label: "Champion Tracker",
    name: "Championship Tracker",
    path: "/championships",
    icon: Award,
  },
  { id: "beyond", label: "Beyond the MAC", name: "Beyond the MAC", path: "/beyond", icon: Medal },
  { id: "highlights", label: "Highlights", name: "Highlights", path: "/highlights", icon: PlayCircle },
  { id: "sounds", label: "School Songs", name: "School Songs", path: "/sounds", icon: Music },
  { id: "legacy", label: "Legacy", name: "MAC Legacy", path: "/legacy", icon: Landmark },
  { id: "gameday", label: "GameDay", name: "MACtion GameDay", path: "/gameday", icon: MapPin },
  { id: "media", label: "Media", name: "MACtion Media", path: "/media", icon: Headphones },
  { id: "podcast", label: "Podcasts", name: "Podcasts", path: "/podcasts", icon: Mic },
  { id: "blogs", label: "Blogs", name: "Fan Blogs", path: "/blogs", icon: PenLine },
];

export const BOTTOM_TAB_COUNT = 4;
// MACtion GameDay takes the third default slot; Live stays reachable through
// More and the bottom bar editor.
export const DEFAULT_BOTTOM_TAB_IDS: BottomTabId[] = ["today", "scores", "gameday", "standings"];

const STORAGE_KEY = "mac-bottom-tabs-v2";
const SECTION_BY_ID = new Map<BottomTabId, BottomTabSection>(
  BOTTOM_TAB_SECTIONS.map((section) => [section.id, section]),
);

function isBottomTabId(value: unknown): value is BottomTabId {
  return typeof value === "string" && SECTION_BY_ID.has(value as BottomTabId);
}

/** Keep four known, unique shortcuts in the saved order, filling gaps with defaults. */
function normalize(value: unknown): BottomTabId[] {
  const picked: BottomTabId[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isBottomTabId(item) && !picked.includes(item)) picked.push(item);
      if (picked.length >= BOTTOM_TAB_COUNT) break;
    }
  }
  for (const id of DEFAULT_BOTTOM_TAB_IDS) {
    if (picked.length >= BOTTOM_TAB_COUNT) break;
    if (!picked.includes(id)) picked.push(id);
  }
  return picked;
}

function read(): BottomTabId[] {
  if (typeof window === "undefined") return [...DEFAULT_BOTTOM_TAB_IDS];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_BOTTOM_TAB_IDS];
    return normalize(JSON.parse(raw));
  } catch {
    return [...DEFAULT_BOTTOM_TAB_IDS];
  }
}

let current: BottomTabId[] = read();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Keep a second tab of the app in step with this one.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    current = read();
    emit();
  });
}

/** Save the four shortcuts in the order they should appear in the bottom bar. */
export function setBottomTabs(ids: BottomTabId[]) {
  const next = normalize(ids);
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked storage must not break the screen.
  }
  emit();
}

export function useBottomTabs() {
  const ids = useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_BOTTOM_TAB_IDS,
  );
  const tabs: BottomTabSection[] = [];
  for (const id of ids) {
    const section = SECTION_BY_ID.get(id);
    if (section) tabs.push(section);
  }
  return { ids, tabs, setBottomTabs };
}
