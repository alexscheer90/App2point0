import { ChevronLeft } from "lucide-react";
import { useGoBack } from "../hooks/useGoBack";

interface BackLinkProps {
  fallback?: string;
  label?: string;
  className?: string;
}

/**
 * A page-level Back control. It uses the same rule as the header arrow, so
 * every back action returns to the previous page or a safe fallback.
 */
export default function BackLink({
  fallback = "/",
  label = "Back",
  className = "",
}: BackLinkProps) {
  const goBack = useGoBack(fallback);

  return (
    <button
      type="button"
      onClick={goBack}
      className={`gd-mini-btn mb-3 ${className}`}
    >
      <ChevronLeft className="h-3.5 w-3.5 -ml-0.5" aria-hidden="true" />
      {label}
    </button>
  );
}
