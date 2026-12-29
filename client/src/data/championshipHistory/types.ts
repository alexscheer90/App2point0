/** Shared types for the all-time MAC championship history. */

export type ChampionKind =
  /** A regular-season conference title, awarded separately from the tournament. */
  | "regular"
  /** A conference tournament or championship-game title. */
  | "postseason"
  /** A single sport championship decided at one meet (golf, cross country, etc.). */
  | "meet"
  /** An overall MAC champion where the sport does not split regular season and postseason. */
  | "champion";

export interface ChampionYear {
  /** Season label shown in the UI, e.g. "2025–26" or "2026". */
  season: string;
  /** End year used for sorting (2026 for both "2026" and "2025–26"). */
  year: number;
  /** One school for an outright title, more than one for co-champions, empty if none. */
  champions: string[];
  /** Short note for cancellations, shared titles, vacated titles and similar cases. */
  note?: string;
}

export interface ChampionList {
  /** Unique id, e.g. "softball-regular". */
  id: string;
  /** Matches the sport id used by macSports and the Championship History stories. */
  sportId: string;
  /** Short label shown on the selector, e.g. "Regular season" or "Men's indoor". */
  label: string;
  kind: ChampionKind;
  /** Optional one-line explanation of how this title is decided. */
  description?: string;
  /** Short source credit, e.g. "MAC 2026 Softball Record Book; MAC releases". */
  sourceNote?: string;
  /** Oldest or newest first does not matter; the UI sorts by year. */
  entries: ChampionYear[];
}
