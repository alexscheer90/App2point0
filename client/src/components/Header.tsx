import { useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";

// Pages reached by tapping a card. The main tab pages and the More
// destinations are top level, so they keep the plain wordmark.
const SUBPAGE_PREFIXES = ["/games/", "/schools/", "/news/article", "/highlights/"];

/**
 * The app title: "Mobile" in italic, with the MACtion wordmark underneath.
 * The whole block is one link back to the home news feed.
 */
const Header = () => {
  // The wordmark file may not be there yet; fall back to styled text.
  const [logoMissing, setLogoMissing] = useState(false);
  const [location, setLocation] = useLocation();
  const isSubPage = SUBPAGE_PREFIXES.some((prefix) => location.startsWith(prefix));

  const goBack = () => {
    // Return to the page the reader came from. A cold load never lands on a
    // detail page, but keep a safe fallback for a direct link.
    if (window.history.length > 1) {
      window.history.back();
    } else {
      setLocation("/news");
    }
  };

  return (
    <header className="sticky top-0 z-30">
      {/* pad-safe-top keeps the title below the notch or the camera cut-out. */}
      <div className="bg-macnavy text-white shadow-md pad-safe-top pad-safe-sides">
        <div className="flex items-center">
          {isSubPage && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Back to previous page"
              className="ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Link
            href="/"
            className="flex w-fit flex-col px-3 py-1.5"
            aria-label="Mobile #MACtion — home"
          >
          <h1 className="flex flex-col items-start">
            <span className="text-[10px] font-semibold italic tracking-wide leading-none text-white">
              Mobile
            </span>
            {logoMissing ? (
              <span className="mt-1 text-xl font-black italic leading-none tracking-tight">
                <span className="text-white">MAC</span>
                <span className="text-macgreen">tion</span>
              </span>
            ) : (
              <img
                src="/maction-logo.png"
                alt=""
                className="mt-0.5 h-6 w-auto"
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
            </h1>
          </Link>
        </div>
      </div>
    </header>
  );
};

export default Header;
