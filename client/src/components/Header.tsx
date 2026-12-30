import { useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useGoBack } from "../hooks/useGoBack";
import { useTeamTheme } from "../hooks/useTeamTheme";

/**
 * The app title: "Mobile" in italic, with the MACtion wordmark underneath.
 * The whole block is one link back to the Today home screen.
 */
const HOME_PATH = "/today";

/** Where the back arrow goes when the page was opened with no history. */
function backFallback(location: string): string {
  if (location.startsWith("/games/")) return "/scores";
  if (location.startsWith("/schools/")) return "/schools";
  if (location.startsWith("/news/article")) return "/news";
  if (location.startsWith("/highlights/")) return "/highlights";
  if (location.startsWith("/blogs/")) return "/media";
  if (location.startsWith("/podcasts/") || location === "/podcast") return "/podcasts";
  if (location === "/championship-history") return "/legacy";
  if (location === "/championships") return "/legacy";
  if (location === "/history" || location === "/beyond" || location === "/rivalries") return "/legacy";
  if (location === "/legal" || location === "/settings") return location === "/legal" ? "/settings" : "/today";
  return HOME_PATH;
}

const Header = () => {
  // The wordmark file may not be there yet; fall back to styled text.
  const [logoMissing, setLogoMissing] = useState(false);
  const [location] = useLocation();
  const goBack = useGoBack(backFallback(location));
  // Every page except Today gets a back arrow to the previous page.
  const showBack = location !== "/" && location !== "/today";
  const { favoriteSchool, theme } = useTeamTheme();

  return (
    <header className="app-header sticky top-0 z-30">
      {/* pad-safe-top keeps the title below the notch or the camera cut-out. */}
      <div className="pad-safe-top pad-safe-sides">
        <div className="app-header-inner">
          {showBack && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Back to previous page"
              className="app-header-back"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Link href={HOME_PATH} className="app-header-brand" aria-label="Mobile #MACtion — Today">
            <span className="app-header-mobile">Mobile</span>
            {logoMissing ? (
              <span className="app-header-fallback">
                <span className="text-white">MAC</span>
                <span style={{ color: "var(--team-hi)" }}>tion</span>
              </span>
            ) : (
              <img
                src="/maction-logo.png"
                alt=""
                className="app-header-logo"
                onError={(event) => {
                  // Use the vector wordmark until the PNG is in place.
                  const img = event.currentTarget;
                  if (!img.dataset.fallback) {
                    img.dataset.fallback = "svg";
                    img.src = "/maction-logo.svg";
                    return;
                  }
                  setLogoMissing(true);
                }}
              />
            )}
          </Link>
          <span className="app-header-team" title={favoriteSchool ? favoriteSchool.name : undefined}>
            <span>{favoriteSchool ? favoriteSchool.shortName : theme.isDefault ? "Game Day" : "Your team"}</span>
          </span>
        </div>
      </div>
    </header>
  );
};

export default Header;
