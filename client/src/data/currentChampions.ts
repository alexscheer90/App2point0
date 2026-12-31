/**
 * Current MAC champion for sports whose 2026–27 title is already decided or
 * whose next championship has not happened yet. Shown on the Standings page
 * above the table and beside the sport in the All Sports list.
 *
 * Winter sports that are in season now (basketball, gymnastics, swimming,
 * wrestling) have no entry, because their 2026–27 champion is not decided.
 *
 * Every entry needs a real source. Update this file when a championship is
 * decided: replace that sport's entry with the new champion. Spring sports
 * keep last season's champion until their 2026–27 title is won.
 */
export interface CurrentChampion {
  /** Sport id from macSports (football, wvball, mten, ...). */
  sportId: string;
  schoolId: string;
  schoolName: string;
  /** Season of the title, e.g. "2026–27" or "2025–26". */
  season: string;
  /** What the team won, e.g. "MAC Champion" or "MAC tournament champion". */
  title: string;
  /** ISO date the title was won. */
  date: string;
  sourceUrl: string;
}

export const CURRENT_CHAMPIONS: CurrentChampion[] = [
  // Fall 2026–27 titles, from championshipTracker.ts.
  {
    sportId: "football",
    schoolId: "toledo",
    schoolName: "Toledo",
    season: "2026–27",
    title: "MAC Champion",
    date: "2026-12-05",
    sourceUrl:
      "https://getsomemaction.com/news/2026/12/5/toledo-wins-2026-mac-football-championship-title.aspx",
  },
  {
    sportId: "wvball",
    schoolId: "bowlinggreen",
    schoolName: "Bowling Green",
    season: "2026–27",
    title: "MAC tournament champion",
    date: "2026-11-22",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/22/womens-volleyball-bowling-green-crowned-mac-volleyball-champions-first-under-head-coach-delpiombo.aspx",
  },
  {
    sportId: "wsoc",
    schoolId: "westernmichigan",
    schoolName: "Western Michigan",
    season: "2026–27",
    title: "MAC tournament champion",
    date: "2026-11-13",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/14/three-peat-western-michigan-wins-2026-mac-womens-soccer-championship.aspx",
  },
  {
    sportId: "fhockey",
    schoolId: "miamioh",
    schoolName: "Miami (Ohio)",
    season: "2026–27",
    title: "MAC tournament champion",
    date: "2026-11-07",
    sourceUrl:
      "https://getsomemaction.com/news/2026/11/7/field-hockey-nine-in-a-row-no-2-miami-wins-overtime-thriller-for-ninth-straight-tournament-title.aspx",
  },

  // Spring sports: the 2026 champions are still the current champions,
  // because the 2026–27 season has not decided a title yet.
  {
    sportId: "rowing",
    schoolId: "massachusetts",
    schoolName: "Massachusetts",
    season: "2025–26",
    title: "MAC Champion",
    date: "2026-05-16",
    sourceUrl:
      "https://getsomemaction.com/news/2026/5/16/umass-captures-inaugural-mac-womens-rowing-championship.aspx",
  },
  {
    sportId: "mten",
    schoolId: "buffalo",
    schoolName: "Buffalo",
    season: "2025–26",
    title: "MAC Champion",
    date: "2026-04-19",
    sourceUrl:
      "https://getsomemaction.com/news/2026/4/19/xxx-crowned-2026-mac-mens-tennis-champion.aspx",
  },
  {
    sportId: "wten",
    schoolId: "toledo",
    schoolName: "Toledo",
    season: "2025–26",
    title: "MAC tournament champion",
    date: "2026-04-26",
    sourceUrl:
      "https://utrockets.com/news/2026/4/26/womens-tennis-toledo-takes-down-miami-in-mac-tournament-championship",
  },
  {
    sportId: "wlax",
    schoolId: "massachusetts",
    schoolName: "Massachusetts",
    season: "2025–26",
    title: "MAC tournament champion",
    date: "2026-05-02",
    sourceUrl:
      "https://getsomemaction.com/news/2026/5/2/umass-wins-first-mac-womens-lacrosse-tournament-title.aspx",
  },
  {
    sportId: "softball",
    schoolId: "akron",
    schoolName: "Akron",
    season: "2025–26",
    title: "MAC tournament champion",
    date: "2026-05-09",
    sourceUrl:
      "https://getsomemaction.com/news/2026/5/9/zips-secure-programs-first-mac-softball-tournament-title.aspx",
  },
  {
    sportId: "baseball",
    schoolId: "northernillinois",
    schoolName: "Northern Illinois",
    season: "2025–26",
    title: "MAC tournament champion",
    date: "2026-05-23",
    sourceUrl:
      "https://getsomemaction.com/news/2026/5/24/huskies-clinch-programs-first-ever-mac-baseball-tournament-title.aspx",
  },
];

const bySport = new Map(CURRENT_CHAMPIONS.map((champion) => [champion.sportId, champion]));

export function getCurrentChampion(sportId: string): CurrentChampion | undefined {
  return bySport.get(sportId);
}
