import SafeImage from "./SafeImage";
import { cn } from "@/lib/utils";

type PlateSize = "xs" | "sm" | "md" | "lg";

interface LogoPlateProps {
  src?: string | null;
  teamName?: string | null;
  /** Sport icon for an event with no school logo, for example a tournament. */
  icon?: string | null;
  alt?: string;
  /** xs 22px · sm 30px · md 40px · lg 58px. Omit for a custom fluid size. */
  size?: PlateSize;
  className?: string;
  imgClassName?: string;
  loading?: "eager" | "lazy";
}

/**
 * A square white plate with a team logo centered inside it.
 *
 * The image fills the plate's padded content box and uses object-fit: contain,
 * so wide wordmarks, tall marks and square crests all sit in the exact center
 * and never clip against an edge. This is the one logo holder used across the
 * app, so centering and scaling stay the same everywhere.
 */
export default function LogoPlate({
  src,
  teamName,
  icon,
  alt = "",
  size,
  className,
  imgClassName,
  loading = "lazy",
}: LogoPlateProps) {
  return (
    <span className={cn("logo-plate", size && `logo-plate--${size}`, className)}>
      {icon ? (
        <span className="logo-plate-icon" aria-hidden="true">
          {icon}
        </span>
      ) : (
        <SafeImage
          src={src}
          teamName={teamName}
          alt={alt}
          loading={loading}
          className={cn("logo-plate-img", imgClassName)}
        />
      )}
    </span>
  );
}
