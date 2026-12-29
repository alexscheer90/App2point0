import { useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useGoBack } from "../hooks/useGoBack";
import { useTeamTheme } from "../hooks/useTeamTheme";

// Pages reached by tapping a card. The main tab pages and the More
// destinations are top level, so they keep the plain wordmark.
const SUBPAGE_PREFIXES = ["/games/", "/schools/", "/news/article", "/highlights/", "/blogs/"];

/**
 * The app title: "Mobile" in italic, with the MACtion wordmark underneath.
 * The whole block is one link back to the Today home screen.
 */
const HOME_PATH = "/today";
const Header = () => {
  // The wordmark file may not be there yet; fall back to styled text.
  const [logoMissing, setLogoMissing] = useState(false);
  const [location] = useLocation();
  const goBack = useGoBack(HOME_PATH);
  const isSubPage = SUBPAGE_PREFIXES.some((prefix) => location.startsWith(prefix));
  const { favoriteSchool, theme } = useTeamTheme();

  return (
    <header className="app-header sticky top-0 z-30">
      {/* pad-safe-top keeps the title below the notch or the camera cut-out. */}
      <div className="pad-safe-top pad-safe-sides">
        <div className="app-header-inner">
          {isSubPage && (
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
