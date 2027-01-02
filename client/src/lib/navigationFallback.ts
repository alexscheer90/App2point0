/**
 * Where the header back arrow goes when a screen was opened with no in-app
 * history (a shared link, a cold launch or a notification tap).
 *
 * Kept as a pure function so the navigation regression checks can cover every
 * route without mounting the app shell.
 */
export const HOME_PATH = "/today";

export function backFallback(location: string): string {
  if (location.startsWith("/games/")) return "/scores";
  if (location.startsWith("/schools/")) return "/schools";
  if (location.startsWith("/news/article")) return "/news";
  if (location.startsWith("/highlights/")) return "/highlights";
  if (location === "/highlights") return "/media";
  if (location.startsWith("/blogs/") || location === "/blogs") return "/media";
  if (location.startsWith("/podcasts/") || location === "/podcast") return "/podcasts";
  if (location === "/podcasts") return "/media";
  if (location === "/championship-history") return "/legacy";
  if (location === "/championships") return "/legacy";
  if (location === "/hall-of-fame") return "/championship-history";
  if (location === "/history" || location === "/beyond" || location === "/rivalries") return "/legacy";
  if (location === "/eats" || location === "/sounds") return "/gameday";
  if (location === "/legal" || location === "/settings") {
    return location === "/legal" ? "/settings" : HOME_PATH;
  }
  return HOME_PATH;
}
