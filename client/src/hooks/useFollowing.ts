import { useSyncExternalStore } from "react";

/**
 * The schools and sports a reader follows, and whether that list narrows the
 * games and news screens.
 *
 * A reader can follow as many as they like. The list is small and personal, so
 * it lives in this browser only, not on the server. Filtering starts off, so a
 * new reader sees every score and every story until they turn it on in
 * Settings.
 */
export type Following = {
  schools: string[];
  sports: string[];
  filterOn: boolean;
};

const STORAGE_KEY = "mac-following-v1";
const EMPTY: Following = { schools: [], sports: [], filterOn: false };

function read(): Following {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Following>;
    return {
      schools: Array.isArray(parsed.schools) ? parsed.schools : [],
      sports: Array.isArray(parsed.sports) ? parsed.sports : [],
      filterOn: parsed.filterOn === true,
    };
  } catch {
    return EMPTY;
  }
}

let current: Following = read();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function save(next: Following) {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked storage must not break the screen.
  }
  emit();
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

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

/** The followed schools and sports, safe to read outside React. */
export function getFollowing(): Following {
  return current;
}

export function useFollowing() {
  const following = useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY,
  );

  return {
    schools: following.schools,
    sports: following.sports,
    filterOn: following.filterOn,
    followsSchool: (id: string) => following.schools.includes(id),
    followsSport: (id: string) => following.sports.includes(id),
    toggleSchool: (id: string) => save({ ...current, schools: toggle(current.schools, id) }),
    toggleSport: (id: string) => save({ ...current, sports: toggle(current.sports, id) }),
    toggleFilter: () => save({ ...current, filterOn: !current.filterOn }),
    clear: () => save({ ...EMPTY }),
  };
}
