/**
 * Favorite-school color takeover.
 *
 * Every color in the game-day UI comes from one team palette. When a reader
 * picks a favorite school, the whole app takes that school's primary and
 * secondary colors. With no favorite, the app keeps the MAC navy, green and
 * white. The palette is also written to CSS custom properties, so Tailwind
 * tokens (macnavy, macgreen, macgreenDark, macgold) and the hand-written
 * game-day styles follow the same team without per-screen code.
 */

export interface TeamTheme {
  key: string;
  isDefault: boolean;
  /** Team primary color as picked. */
  primary: string;
  /** Display color for team bars and panels. */
  team: string;
  teamRgb: string;
  deep: string;
  light: string;
  /** Highlight color for selected rows, tabs, badges and the active nav tab. */
  hi: string;
  hiTop: string;
  hiBot: string;
  hiInk: string;
  barTop: string;
  barBot: string;
  /** Readable dark ink derived from the primary color. */
  ink: string;
  inkRgb: string;
  /** Accent used by existing macgreen classes. */
  accent: string;
  accentRgb: string;
  accentDark: string;
  accentDarkRgb: string;
  gold: string;
  goldRgb: string;
  teamWash: string;
  teamWashSoft: string;
  teamLine: string;
  /** Readable text color on the team primary color. */
  onTeam: string;
  /** Mascot or brand word for faded watermarks. */
  watermark: string;
}

const WHITE = "#ffffff";
const BLACK = "#000000";
const MAC_NAVY = "#0b213e";
const MAC_GREEN = "#019e4f";
const MAC_GREEN_DARK = "#01753c";

export function normalizeHex(value: string | null | undefined, fallback: string): string {
  const raw = String(value ?? "").trim();
  const short = /^#?([0-9a-f]{3})$/i.exec(raw);
  if (short) {
    return (
      "#" +
      short[1]
        .split("")
        .map((part) => part + part)
        .join("")
        .toLowerCase()
    );
  }
  const full = /^#?([0-9a-f]{6})$/i.exec(raw);
  return full ? `#${full[1].toLowerCase()}` : fallback;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = normalizeHex(hex, MAC_NAVY).slice(1);
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

export function rgbTriplet(hex: string): string {
  return hexToRgb(hex).join(" ");
}

export function mix(a: string, b: string, amount: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const t = Math.max(0, Math.min(1, amount));
  return (
    "#" +
    A.map((value, index) =>
      Math.max(0, Math.min(255, Math.round(value + (B[index] - value) * t)))
        .toString(16)
        .padStart(2, "0"),
    ).join("")
  );
}

export function lighten(hex: string, amount: number): string {
  return mix(hex, WHITE, amount);
}

export function darken(hex: string, amount: number): string {
  return mix(hex, BLACK, amount);
}

export function luminance(hex: string): number {
  const channels = hexToRgb(hex)
    .map((value) => value / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Readable text (white or near-black) for a solid background color. */
export function readableOn(background: string): string {
  return luminance(background) > 0.46 ? "#101418" : "#ffffff";
}

interface BuildOptions {
  key: string;
  primary: string;
  secondary: string;
  watermark: string;
  isDefault?: boolean;
}

function buildTheme({ key, primary: primaryIn, secondary: secondaryIn, watermark, isDefault = false }: BuildOptions): TeamTheme {
  const primary = normalizeHex(primaryIn, isDefault ? MAC_NAVY : MAC_NAVY);
  const secondary = normalizeHex(secondaryIn, WHITE);
  const primaryLum = luminance(primary);

  const ink = isDefault ? MAC_NAVY : primaryLum > 0.16 ? darken(primary, 0.34) : primary;
  const accent = isDefault ? MAC_GREEN : primaryLum > 0.22 ? darken(primary, 0.16) : primary;
  const accentDark = isDefault ? MAC_GREEN_DARK : darken(accent, 0.2);

  // A secondary that is too dark to read as a highlight (for example a dark
  // brown or dark green) is lifted toward a warm, light tone so selected rows
  // and tabs always stay readable.
  const secondaryLum = luminance(secondary);
  // No favorite: MAC green is the highlight on MAC navy and white.
  const hi = isDefault
    ? MAC_GREEN
    : secondaryLum >= 0.28
      ? secondary
      : mix(lighten(secondary, 0.6), "#ffd86b", 0.35);

  const hiLum = luminance(hi);
  // Default: MAC navy ink on the MAC green highlight stays readable and
  // keeps the default palette to MAC blue, green and white.
  const hiInk = hiLum > 0.22 ? (isDefault ? MAC_NAVY : darken(primary, 0.68)) : WHITE;

  const deep = darken(primary, 0.44);
  const light = lighten(primary, 0.24);
  const barTop = isDefault ? "#1e3a5f" : lighten(primary, 0.18);
  const barBot = isDefault ? "#07162a" : darken(primary, 0.26);
  const onTeam = isDefault ? WHITE : luminance(mix(primary, light, 0.35)) > 0.28 ? "#170d05" : WHITE;

  return {
    key,
    isDefault,
    primary,
    team: primary,
    teamRgb: rgbTriplet(primary),
    deep,
    light,
    hi,
    hiTop: isDefault ? lighten(MAC_GREEN, 0.22) : hiLum > 0.92 ? WHITE : lighten(hi, 0.3),
    hiBot: isDefault ? MAC_GREEN_DARK : darken(hi, 0.16),
    hiInk,
    barTop,
    barBot,
    ink,
    inkRgb: rgbTriplet(ink),
    accent,
    accentRgb: rgbTriplet(accent),
    accentDark,
    accentDarkRgb: rgbTriplet(accentDark),
    // Legacy token: no gold in the MAC default, so it is white there.
    gold: isDefault ? WHITE : hi,
    goldRgb: rgbTriplet(isDefault ? WHITE : hi),
    teamWash: mix(primary, WHITE, 0.9),
    teamWashSoft: mix(primary, WHITE, 0.94),
    teamLine: mix(primary, WHITE, 0.62),
    onTeam,
    watermark: watermark.toUpperCase(),
  };
}

export const DEFAULT_TEAM_THEME: TeamTheme = buildTheme({
  key: "mac",
  primary: MAC_NAVY,
  secondary: MAC_GREEN,
  watermark: "MACTION",
  isDefault: true,
});

export function buildSchoolTheme(school: {
  id: string;
  name?: string | null;
  mascot?: string | null;
  shortName?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
}): TeamTheme {
  const mark = (school.mascot || school.shortName || school.name || "MACTION").trim();
  return buildTheme({
    key: school.id,
    primary: school.primaryColor ?? MAC_NAVY,
    secondary: school.secondaryColor ?? WHITE,
    watermark: mark,
  });
}

/** WCAG contrast ratio between two hex colours. */
function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Dark scrim for the team-colour heroes.
 *
 * Some school primaries (for example Bowling Green orange) are too light for
 * white hero text. The scrim darkens the gradient just enough for white text
 * and the highlight-colour tagline to stay readable, and stays transparent
 * for dark palettes so the original look is unchanged.
 */
function requiredHeroScrim(theme: TeamTheme): number {
  const source = hexToRgb(theme.barTop);
  const ink = [4, 12, 24];
  for (let step = 0; step <= 85; step += 1) {
    const alpha = step / 100;
    const mixed =
      "#" +
      source
        .map((value, index) => Math.round(value * (1 - alpha) + ink[index] * alpha))
        .map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0"))
        .join("");
    if (contrastRatio("#ffffff", mixed) >= 5 && contrastRatio(theme.hiTop, mixed) >= 4.5) {
      return alpha;
    }
  }
  return 0.85;
}

/** CSS custom properties for a theme. RGB triplets feed Tailwind tokens. */
export function themeCssVars(theme: TeamTheme): Record<string, string> {
  const scrim = requiredHeroScrim(theme);
  const scrimColor = (extra: number): string =>
    scrim <= 0
      ? "rgba(4, 12, 24, 0)"
      : `rgba(4, 12, 24, ${Math.min(0.85, scrim + extra).toFixed(2)})`;
  return {
    "--hero-scrim-a": scrimColor(0.18),
    "--hero-scrim-b": scrimColor(0.08),
    "--mac-navy-rgb": theme.inkRgb,
    "--mac-green-rgb": theme.accentRgb,
    "--mac-green-dark-rgb": theme.accentDarkRgb,
    "--mac-gold-rgb": theme.goldRgb,
    "--team": theme.team,
    "--team-rgb": theme.teamRgb,
    "--team-deep": theme.deep,
    "--team-light": theme.light,
    "--team-hi": theme.hi,
    "--team-hi-ink": theme.hiInk,
    "--hi-top": theme.hiTop,
    "--hi-bot": theme.hiBot,
    "--bar-top": theme.barTop,
    "--bar-bot": theme.barBot,
    "--ink": theme.ink,
    "--ink-rgb": theme.inkRgb,
    "--team-wash": theme.teamWash,
    "--team-wash-soft": theme.teamWashSoft,
    "--team-line": theme.teamLine,
    "--team-ink": theme.onTeam,
  };
}
