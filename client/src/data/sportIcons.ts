/** One emoji for each MAC sport id, used wherever a sport needs a small badge. */
export const sportIcons: Record<string, string> = {
  football: "🏈",
  mbball: "🏀",
  wbball: "🏀",
  baseball: "⚾",
  softball: "🥎",
  wvball: "🏐",
  wsoc: "⚽",
  msoccer: "⚽",
  rowing: "🚣",
  fhockey: "🏑",
  wrestling: "🤼",
  gym: "🤸",
  wlax: "🥍",
  mten: "🎾",
  wten: "🎾",
  mgolf: "⛳",
  wgolf: "⛳",
  mswim: "🏊",
  wswim: "🏊",
  xc: "🏃",
  track: "🏃",
};

/** The icon for a sport, or a trophy when the sport has none. */
export function sportIcon(id: string): string {
  return sportIcons[id] ?? "🏆";
}
