/**
 * The MAC brand colours, in one place.
 *
 * Tailwind exposes the same values as classes: `macnavy`, `macgreen`,
 * `macgreenDark` and `macgold`. Screens should use those classes; this module is
 * for places that need the value itself, such as an inline style or a canvas.
 */

/**
 * These four values are CSS variables, not fixed hex codes, so an inline
 * `style` that uses them follows the favorite-school takeover (and the MAC
 * default when no favorite is set). Do not append a hex alpha suffix to
 * them; use `rgb(var(--mac-*-rgb) / <alpha>)` instead.
 */

/** Team navy (team primary ink). */
export const MAC_NAVY = "rgb(var(--mac-navy-rgb))";

/** Team highlight/accent, for fills, borders and icons. */
export const MAC_GREEN = "rgb(var(--mac-green-rgb))";

/** A darker accent for small text. */
export const MAC_GREEN_DARK = "rgb(var(--mac-green-dark-rgb))";

/** Team gold, used behind the favourite-school banner. */
export const MAC_GOLD = "rgb(var(--mac-gold-rgb))";

/** MAC gray. */
export const MAC_GRAY = "#9DA5A8";
