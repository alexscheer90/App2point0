import { useLocation } from "wouter";

/**
 * Return to the previous page, or go to a safe page when there is no history.
 * The header arrow and the page-level Back control share this rule.
 */
export function useGoBack(fallback = "/news") {
  const [, setLocation] = useLocation();

  return () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      setLocation(fallback);
    }
  };
}
