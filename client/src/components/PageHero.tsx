import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useTeamTheme } from "../hooks/useTeamTheme";

interface PageHeroProps {
  kicker?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Faded word behind the title. Defaults to the favorite mascot. */
  watermark?: string;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * Team-color page banner: slanted hero gradient, faded wordmark and a bold
 * italic title. Used at the top of screens other than Today, which has its own
 * full team hero.
 */
export default function PageHero({
  kicker,
  title,
  subtitle,
  watermark,
  compact = false,
  className,
  children,
}: PageHeroProps) {
  const { theme } = useTeamTheme();
  const mark = (watermark ?? theme.watermark ?? "MACTION").toUpperCase();

  return (
    <section
      className={cn("gd-page-hero", compact && "gd-page-hero--compact", className)}
      aria-label={typeof title === "string" ? title : undefined}
    >
      <span className="gd-page-hero-stripes" aria-hidden="true" />
      <span className="gd-page-hero-watermark" aria-hidden="true">
        {mark}
      </span>
      <div className="gd-page-hero-inner">
        {kicker ? <p className="gd-page-hero-kicker">{kicker}</p> : null}
        <h1 className="gd-page-hero-title">{title}</h1>
        {subtitle ? <p className="gd-page-hero-sub">{subtitle}</p> : null}
        {children}
      </div>
    </section>
  );
}
