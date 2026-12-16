interface PossessionFootballProps {
  className?: string;
  /** Screen-reader text. Leave unset when a parent label already says who has the ball. */
  label?: string;
}

/** Mini American football used to mark which team has possession. */
export default function PossessionFootball({
  className = "h-4 w-4",
  label,
}: PossessionFootballProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {label && <title>{label}</title>}
      <g transform="rotate(-38 12 12)">
        <ellipse
          cx="12"
          cy="12"
          rx="10"
          ry="6.2"
          fill="#9A4A1C"
          stroke="#5B2E0D"
          strokeWidth="1.2"
        />
        <path d="M8.2 12h7.6" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" />
        <path
          d="M10.2 10.2v3.6M12 9.9v4.2M13.8 10.2v3.6"
          stroke="#FFFFFF"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
