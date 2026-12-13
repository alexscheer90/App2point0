export type TitleType =
  | "regular_season"
  | "tournament"
  | "meet"
  | "championship_game";

export type SeasonPhase = "Fall" | "Winter" | "Spring";

export interface ChampionshipEntry {
  season: string;
  phase: SeasonPhase;
  sport: string;
  school: string;
  titleType: TitleType;
  date: string;
  result?: string;
  note?: string;
  sourceUrl: string;
  shared?: boolean;
  affiliate?: boolean;
}

export const TITLE_TYPE_LABELS: Record<TitleType, string> = {
  regular_season: "Regular season",
  tournament: "Tournament",
  meet: "Meet",
  championship_game: "Championship game",
};

/**
 * 2026–27 MAC team titles. Fall only, checked against MAC and school
 * athletics releases in December 2026. Add winter and spring entries as
 * each title is decided. Every entry needs a source URL.
 */
export const CHAMPIONSHIP_ENTRIES: ChampionshipEntry[] = [
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Football",
    school: "Toledo",
    titleType: "championship_game",
    date: "2026-12-05",
    result: "Beat Buffalo 17–16",
    sourceUrl:
      "https://getsomemaction.com/news/2026/12/5/toledo-wins-2026-mac-football-championship-title.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Volleyball",
    school: "Toledo",
    titleType: "regular_season",
    date: "2026-11-13",
    result: "13–2 in MAC play",
    note: "First outright title",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/14/womens-volleyball-toledo-captures-mac-volleyball-regular-season-title-ohio-marches-on-to-muncie.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Volleyball",
    school: "Bowling Green",
    titleType: "tournament",
    date: "2026-11-22",
    result: "Beat Toledo 3–0",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/22/womens-volleyball-bowling-green-crowned-mac-volleyball-champions-first-under-head-coach-delpiombo.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Women's Soccer",
    school: "Western Michigan",
    titleType: "regular_season",
    date: "2026-10-29",
    result: "Beat Massachusetts 4–0",
    note: "Fourth straight",
    sourceUrl:
      "https://wmubroncos.com/news/2026/10/29/womens-soccer-clinches-fourth-straight-mac-regular-season-championship.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Women's Soccer",
    school: "Western Michigan",
    titleType: "tournament",
    date: "2026-11-13",
    result: "Beat Massachusetts 2–0",
    note: "Third straight",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/14/three-peat-western-michigan-wins-2026-mac-womens-soccer-championship.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Field Hockey",
    school: "Massachusetts",
    titleType: "regular_season",
    date: "2026-10-30",
    result: "9–0 in MAC play",
    note: "Second straight",
    sourceUrl:
      "https://getsomemaction.com/news/2026/10/31/field-hockey-minutewomen-claim-second-straight-regular-season-championship.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Field Hockey",
    school: "Miami (Ohio)",
    titleType: "tournament",
    date: "2026-11-07",
    result: "Beat Massachusetts 2–1 (OT)",
    note: "Ninth straight",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/7/field-hockey-nine-in-a-row-no-2-miami-wins-overtime-thriller-for-ninth-straight-tournament-title.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Men's Cross Country",
    school: "Toledo",
    titleType: "meet",
    date: "2026-10-30",
    result: "MAC team title",
    note: "Third straight",
    sourceUrl:
      "https://getsomemaction.com/news/2026/10/30/toledo-claims-third-straight-mac-mens-cross-country-championship.aspx",
  },
  {
    season: "2026–27",
    phase: "Fall",
    sport: "Women's Cross Country",
    school: "Toledo",
    titleType: "meet",
    date: "2026-10-30",
    result: "25 points",
    note: "Sixth straight; MAC record",
    sourceUrl:
      "https://getsomemaction.com/news/2026/10/30/toledo-claims-sixth-consecutive-mac-womens-cross-country-title.aspx",
  },
];

export const TRACKER_SEASON = "2026–27";
export const TRACKER_UPDATED = "December 13, 2026";
