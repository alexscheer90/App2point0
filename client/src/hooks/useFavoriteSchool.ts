import { useState } from "react";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";

export type FavoriteSchoolResponse = {
  favoriteSchool: string | null;
};

/** The favourite school the reader picked, or null when they have not picked one. */
export { useFavoriteSchoolId };

/**
 * A school filter for one screen.
 *
 * It opens on the fallback ("All News", "All Teams") and stays there until the
 * reader picks something on that screen. It does not jump to the favourite
 * school, so no page starts filtered without the reader asking for it.
 */
export function useFavoriteSchoolFilter(fallback = "all"): [string, (value: string) => void] {
  return useState(fallback);
}

/** Same as {@link useFavoriteSchoolFilter} for screens that use null for "all". */
export function useFavoriteSchoolOption(): [string | null, (value: string | null) => void] {
  const [value, onChange] = useFavoriteSchoolFilter("all");
  return [value === "all" ? null : value, (next) => onChange(next ?? "all")];
}
