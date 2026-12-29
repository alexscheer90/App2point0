import { useLayoutEffect, useMemo } from "react";
import { macSchools } from "../data/macSchools";
import { useFavoriteSchoolId } from "../lib/favoriteSchool";
import {
  DEFAULT_TEAM_THEME,
  buildSchoolTheme,
  themeCssVars,
  type TeamTheme,
} from "../lib/teamTheme";

/**
 * The active favorite-school palette. Applies its CSS custom properties to
 * <html> so the app shell and every portal (dialogs, sheets) share it.
 */
export function useTeamTheme(): {
  favoriteId: string | null;
  favoriteSchool: (typeof macSchools)[number] | null;
  theme: TeamTheme;
} {
  const favoriteId = useFavoriteSchoolId();

  const favoriteSchool = useMemo(
    () => (favoriteId ? macSchools.find((school) => school.id === favoriteId) ?? null : null),
    [favoriteId],
  );

  const theme = useMemo(
    () => (favoriteSchool ? buildSchoolTheme(favoriteSchool) : DEFAULT_TEAM_THEME),
    [favoriteSchool],
  );

  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const vars = themeCssVars(theme);
    Object.entries(vars).forEach(([name, value]) => root.style.setProperty(name, value));
    root.dataset.team = theme.key;
    root.dataset.teamDefault = theme.isDefault ? "true" : "false";
  }, [theme]);

  return { favoriteId, favoriteSchool, theme };
}

export default useTeamTheme;
