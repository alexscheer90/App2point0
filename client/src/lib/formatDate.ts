/**
 * One display format for calendar dates: "Dec 13, 2026".
 *
 * A date-only string is parsed at local noon. Without that, a browser west of
 * UTC can move "2026-12-13" back to December 12.
 */
export function formatDate(value?: string | number | Date | null): string {
  if (value === undefined || value === null || value === "") return "";

  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date = new Date(`${value}T12:00:00`);
  } else {
    date = new Date(value);
  }

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** The separator used between two metadata values, for example date and source. */
export const META_SEPARATOR = " · ";
