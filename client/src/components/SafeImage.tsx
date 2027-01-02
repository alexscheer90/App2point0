import React, { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { resolveExactTeamLogo, resolveEspnTeamLogo, resolveTeamLogo } from "../utils/teamLogo";

interface SafeImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src?: string | null;
  /** Team or school name used to try the local logo library and ESPN logo list. */
  teamName?: string | null;
  /** Extra fallback image paths tried before the logo library. */
  fallbackSrcs?: Array<string | null | undefined>;
  /** Text for the final placeholder, for example initials or a single letter. */
  fallbackLabel?: string;
  /** "brand" always shows the MACtion mark; "initials" shows fallbackLabel or team initials. */
  fallbackKind?: "brand" | "initials";
  fallbackStyle?: React.CSSProperties;
  fallbackClassName?: string;
}

/**
 * Image with a consistent fallback chain:
 * 1. the given source;
 * 2. extra fallback sources (for example an optimized school logo path);
 * 3. the local school/team logo library;
 * 4. the ESPN team logo list;
 * 5. a branded MACtion placeholder or team initials.
 *
 * A failed image never stays broken and never leaves an empty box.
 */
const SafeImage: React.FC<SafeImageProps> = ({
  src,
  teamName,
  fallbackSrcs,
  fallbackLabel,
  fallbackKind,
  fallbackStyle,
  fallbackClassName,
  className,
  alt,
  onError,
  ...rest
}) => {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const add = (value: string | null | undefined) => {
      const text = String(value ?? "").trim();
      if (text && !list.includes(text)) list.push(text);
    };
    add(src);
    for (const value of fallbackSrcs ?? []) add(value);
    if (teamName) {
      // Prefer full-name matches before fuzzy lookup. Fuzzy lookup drops trailing
      // words, so "Indiana State" would otherwise match the Indiana logo.
      add(resolveExactTeamLogo(teamName));
      add(resolveEspnTeamLogo(teamName));
      add(resolveTeamLogo(teamName));
    }
    return list;
  }, [src, teamName, fallbackSrcs]);

  const [attempt, setAttempt] = useState(0);

  // A new source starts the fallback chain again.
  useEffect(() => {
    setAttempt(0);
  }, [candidates.join("|")]);

  const initials = useMemo(() => {
    const raw = (fallbackLabel || teamName || "").trim();
    if (!raw) return "";
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return words
      .slice(0, 3)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  }, [fallbackLabel, teamName]);

  const kind = fallbackKind ?? (initials ? "initials" : "brand");

  if (attempt < candidates.length) {
    return (
      <img
        {...rest}
        src={candidates[attempt]}
        alt={alt ?? ""}
        className={className}
        onError={(event) => {
          onError?.(event);
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  if (kind === "initials") {
    return (
      <span
        role="img"
        aria-label={alt || undefined}
        className={cn(
          "inline-flex items-center justify-center overflow-hidden bg-muted font-bold text-macnavy",
          className,
          fallbackClassName,
        )}
        style={fallbackStyle}
      >
        {initials || "MAC"}
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={alt || undefined}
      className={cn(
        "inline-flex items-center justify-center overflow-hidden bg-gray-50",
        className,
        fallbackClassName,
      )}
      style={fallbackStyle}
    >
      <img
        src="/maction-logo.svg"
        alt=""
        aria-hidden="true"
        className="max-h-full max-w-full object-contain p-1 opacity-70"
      />
    </span>
  );
};

export default SafeImage;
