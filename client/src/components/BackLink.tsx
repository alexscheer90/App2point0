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
  fallback = "/news",
  label = "Back",
  className = "",
}: BackLinkProps) {
  const goBack = useGoBack(fallback);

  return (
    <button
      type="button"
      onClick={goBack}
      className={`flex items-center rounded-sm bg-transparent p-0 text-macgreenDark mb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen ${className}`}
    >
      <ChevronLeft className="h-4 w-4 mr-1" />
      {label}
    </button>
  );
}
