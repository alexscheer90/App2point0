import { useSyncExternalStore } from "react";
import { FAVORITE_SCHOOL_STORAGE_KEY } from "./storageKeys";

/**
 * The school a reader calls their favourite.
 *
 * It belongs to the reader, not to the service, so it lives in this browser
 * only. The server used to hold it under a fixed user id, which meant every
 * reader shared one value and a restart wiped it.
 */
const STORAGE_KEY = FAVORITE_SCHOOL_STORAGE_KEY;

function read(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

let current: string | null = read();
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

/** The favourite school id, or null. Safe to call outside React. */
export function getFavoriteSchoolId(): string | null {
  return current;
}

/** Pick a school, or pass null to clear it. */
export function setFavoriteSchool(schoolId: string | null) {
  current = schoolId;
  try {
    if (schoolId) {
      window.localStorage.setItem(STORAGE_KEY, schoolId);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // A full or blocked storage must not break the screen.
  }
  emit();
}

export function clearFavoriteSchool() {
  setFavoriteSchool(null);
}

/** The favourite school id, and a re-render when it changes. */
export function useFavoriteSchoolId(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/** The favourite school id plus the writers, for screens with a button. */
export function useFavoriteSchool() {
  const favoriteSchool = useFavoriteSchoolId();
  return {
    favoriteSchool,
    setFavoriteSchool,
    clearFavoriteSchool,
  };
}
