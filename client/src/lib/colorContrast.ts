/**
 * WCAG contrast helpers for school colours.
 *
 * School brand colours are not always a readable pair: a gold secondary on
 * white, or white on bright orange, can fall below 4.5:1. These helpers keep
 * the school colour when it reads well and switch to dark or light ink when
 * it does not.
 */

const DARK_INK = "#111827";
const LIGHT_INK = "#FFFFFF";

function expandHex(hex: string): string | null {
  const value = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return `#${value
      .split("")
      .map((part) => part + part)
      .join("")}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) return `#${value}`;
  return null;
}

function channel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

/** Relative luminance of a #RGB or #RRGGBB colour. */
export function luminance(color: string): number {
  const hex = expandHex(color);
  if (!hex) return 0;
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

/** Contrast ratio between two colours, from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Return `preferred` when it has at least 4.5:1 contrast on `background`.
 * Otherwise return whichever of dark ink or white ink reads better.
 */
export function readableText(background: string, preferred: string): string {
  const bg = expandHex(background);
  if (!bg) return preferred;
  const preferredHex = expandHex(preferred);
  if (preferredHex && contrastRatio(bg, preferredHex) >= 4.5) return preferred;
  return contrastRatio(bg, DARK_INK) >= contrastRatio(bg, LIGHT_INK) ? DARK_INK : LIGHT_INK;
}

/** Pick a background ink for text placed directly on a school colour. */
export function inkOn(background: string, preferred: string = LIGHT_INK): string {
  return readableText(background, preferred);
}
