import type { ChampionList, ChampionYear } from "./types";

type TitleYears = Record<string, number[]>;

interface EntryOptions {
  /** Winter sports use the academic year ("2025–26"); outdoor track uses the calendar year. */
  academic?: boolean;
  /** Years with no champion, keyed by end year. */
  cancelled?: Record<number, string>;
  /** Extra detail for a year, such as division winners or a shared title. */
  notes?: Record<number, string>;
}

function range(from: number, to: number): number[] {
  const years: number[] = [];
  for (let year = from; year <= to; year++) years.push(year);
  return years;
}

function seasonLabel(year: number, academic: boolean): string {
  if (!academic) return String(year);
  return `${year - 1}–${String(year).slice(-2).padStart(2, "0")}`;
}

/**
 * Turn a "school -> years won" table into one entry per season.
 * Throws if a season in the range has no champion and no documented reason,
 * so a missing year cannot slip into the app.
 */
function buildEntries(
  first: number,
  last: number,
  titles: TitleYears,
  options: EntryOptions = {},
): ChampionYear[] {
  const { academic = true, cancelled = {}, notes = {} } = options;
  const byYear = new Map<number, string[]>();

  for (const [school, years] of Object.entries(titles)) {
    for (const year of years) {
      const current = byYear.get(year) ?? [];
      if (!current.includes(school)) current.push(school);
      byYear.set(year, current);
    }
  }

  const entries: ChampionYear[] = [];
  for (let year = first; year <= last; year++) {
    const winners = (byYear.get(year) ?? []).slice().sort((a, b) => a.localeCompare(b));
    if (winners.length > 0) {
      const note = notes[year] ?? (winners.length > 1 ? "Shared title" : undefined);
      entries.push({
        season: seasonLabel(year, academic),
        year,
        champions: winners,
        ...(note ? { note } : {}),
      });
    } else if (cancelled[year]) {
      entries.push({
        season: seasonLabel(year, academic),
        year,
        champions: [],
        note: cancelled[year],
      });
    } else {
      throw new Error(`Missing MAC champion for ${year} (${first}–${last})`);
    }
  }
  return entries;
}

/* -------------------------------------------------------------------------- */
/* Wrestling                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * MAC regular-season (dual-meet) titles, 1998–99 through 2025–26.
 * The record book's dual-meet list starts in 1999. East/West divisions began
 * in 2021–22; the 2022–2026 entries list both division winners.
 */
const wrestlingRegularSeason = buildEntries(
  1999,
  2026,
  {
    "Central Michigan": [
      1999, 2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2010, 2011,
      2012, 2013, 2022, 2023, 2025,
    ],
    "Kent State": [2003, 2009, 2011],
    "Lock Haven": [2022, 2023, 2025],
    Missouri: [2015, 2016, 2018, 2019, 2020, 2021],
    "Northern Illinois": [2023, 2024],
    "Northern Iowa": [2014, 2017],
    Ohio: [2011],
    Rider: [2023, 2024, 2026],
    SIUE: [2026],
  },
  {
    notes: {
      2003: "Shared title",
      2011: "Shared title (three-way tie: Central Michigan, Kent State and Ohio)",
      2022: "East Division: Lock Haven. West Division: Central Michigan.",
      2023:
        "East Division: Lock Haven and Rider (shared). West Division: Central Michigan and Northern Illinois (shared).",
      2024: "East Division: Rider. West Division: Northern Illinois.",
      2025: "East Division: Lock Haven. West Division: Central Michigan.",
      2026: "East Division: Rider. West Division: SIUE.",
    },
  },
);

/** MAC Wrestling Championships team titles, 1951–52 through 2025–26. */
const wrestlingChampionship = buildEntries(1952, 2026, {
  "Bowling Green": [1959, 1960, 1966],
  "Central Michigan": [
    1986, 1987, 1998, 1999, 2000, ...range(2002, 2012), 2024,
  ],
  "Eastern Michigan": [1996],
  "Kent State": [1958, ...range(1977, 1982), 1988, 1989, 1990],
  "Lock Haven": [2022, 2023, 2025],
  "Miami (Ohio)": [1961, 1964, 1965, 1967, 1968, 1984, 1991, 1992],
  Missouri: range(2013, 2021),
  "Northern Illinois": [1985],
  Ohio: [1955, 1956, 1957, ...range(1970, 1976), 1993, 1994, 1995, 1997, 2001],
  Rider: [2026],
  Toledo: [1952, 1953, 1954, 1962, 1963, 1969, 1983],
});

/* -------------------------------------------------------------------------- */
/* Gymnastics                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * MAC regular-season champions, 2002–03 through 2025–26.
 * The MAC began recognizing a regular-season champion in 2003 and did not
 * award a regular-season title in 2021 because of the shortened COVID season.
 */
const gymnasticsRegularSeason = buildEntries(
  2003,
  2026,
  {
    "Ball State": [2023, 2024],
    "Central Michigan": [2003, 2004, 2005, 2007, 2011, 2012, 2015, 2018, 2019, 2022, 2026],
    "Eastern Michigan": [2017],
    "Kent State": [2006, 2007, 2008, 2009, 2010, 2013, 2014, 2016, 2022, 2024, 2025],
    "Western Michigan": [2006, 2020, 2023],
  },
  {
    cancelled: {
      2021: "No regular-season title awarded (COVID-19 season)",
    },
  },
);

/** MAC Gymnastics Championships team titles, 1980–81 through 2025–26. */
const gymnasticsChampionship = buildEntries(
  1981,
  2026,
  {
    "Ball State": [2002],
    "Bowling Green": [1982, 1983, 1985],
    "Central Michigan": [
      1990, 1991, 1992, 1993, 1995, 1998, 1999, 2000, 2003, 2004, 2010, 2011,
      2012, 2013, 2014, 2018, 2022, 2023, 2025, 2026,
    ],
    "Eastern Michigan": [2007, 2016, 2017, 2021],
    "Kent State": [1981, 1984, 1988, 1989, 1994, 1996, 1997, 2001, 2005, 2008, 2009, 2015],
    "Northern Illinois": [2019],
    "Western Michigan": [1986, 1987, 2006, 2013, 2024],
  },
  {
    cancelled: {
      2020: "No champion (championship cancelled due to COVID-19)",
    },
  },
);

/* -------------------------------------------------------------------------- */
/* Swimming & diving                                                          */
/* -------------------------------------------------------------------------- */

/**
 * MAC Men's Swimming & Diving Championships team titles.
 * The MAC sponsored men's swimming and diving from 1952–53 through 2023–24.
 * Miami (Ohio) won the final MAC championship in 2024 before the sport moved
 * to the Missouri Valley Conference.
 */
const mensSwimmingChampionship = buildEntries(1953, 2024, {
  "Bowling Green": [...range(1956, 1960), 1962],
  Buffalo: [2011],
  "Eastern Michigan": [
    1978,
    ...range(1980, 1996),
    1998,
    ...range(2000, 2005),
    ...range(2007, 2010),
    2012,
    2013,
    ...range(2015, 2017),
  ],
  "Kent State": [1972, 1973, 1974, 1976, 1977, 1979],
  "Miami (Ohio)": [1955, 1967, 1968, 1975, 1997, 1999, 2006, 2019, 2021, 2022, 2023, 2024],
  "Missouri State": [2014, 2018, 2020],
  Ohio: [1953, 1954, 1961, 1965, 1966, 1969, 1970, 1971],
  "Western Michigan": [1963, 1964],
});

/** MAC Women's Swimming & Diving Championships team titles, 1980–81 through 2025–26. */
const womensSwimmingChampionship = buildEntries(1981, 2026, {
  Akron: [...range(2014, 2020), ...range(2022, 2026)],
  "Bowling Green": [1981],
  Buffalo: [2021],
  "Eastern Michigan": [2006, 2007],
  "Miami (Ohio)": [
    ...range(1982, 1988),
    ...range(1996, 1999),
    ...range(2002, 2005),
    2009,
    2013,
  ],
  Ohio: [...range(1989, 1995), 2000, 2001, 2008, 2011],
  Toledo: [2010, 2012],
});

/* -------------------------------------------------------------------------- */
/* Track & field                                                              */
/* -------------------------------------------------------------------------- */

/** Men's indoor team titles, 1995–96 through 2025–26. */
const trackMensIndoor = buildEntries(1996, 2026, {
  Akron: [2011, 2012, ...range(2014, 2017), 2019, 2020, 2025, 2026],
  "Central Michigan": [2005],
  "Eastern Michigan": [
    ...range(1996, 2004),
    ...range(2006, 2008),
    2010,
    2013,
    2018,
    ...range(2021, 2023),
  ],
  "Kent State": [2009, 2024],
});

/** Women's indoor team titles, 1995–96 through 2025–26. */
const trackWomensIndoor = buildEntries(1996, 2026, {
  Akron: [...range(2005, 2009), 2017, 2022],
  "Ball State": [1996, 1998, 2001],
  "Bowling Green": [1999, 2025],
  "Central Michigan": [2002, 2004, 2019],
  "Eastern Michigan": [1997, 2000, 2011, 2015, 2016, 2018, 2020, 2023, 2024],
  "Kent State": [2003, 2010, 2012, 2013, 2014, 2026],
  "Northern Illinois": [2021],
});

/** Men's outdoor team titles, 1947 through 2026. */
const trackMensOutdoor = buildEntries(
  1947,
  2026,
  {
    Akron: [2008, 2009, 2011, 2012, 2013, 2016, 2017, 2019, ...range(2023, 2026)],
    "Bowling Green": [1972],
    "Central Michigan": [2003, 2005, 2006],
    "Eastern Michigan": [
      1974, 1977, 1978, ...range(1982, 1984), ...range(1986, 1992), 1994,
      ...range(1997, 1999), 2001, 2002, 2007, 2010, 2014, 2015, 2018,
    ],
    "Kent State": [1973, 1975, 2000, 2004, 2022],
    "Miami (Ohio)": [...range(1948, 1957), 1967, 1979, 1981, 1993, 2021],
    "Wayne State": [1947],
    "Western Michigan": [
      ...range(1958, 1966),
      ...range(1968, 1971),
      1976, 1980, 1985, 1995, 1996,
    ],
  },
  {
    academic: false,
    cancelled: {
      2020: "No championship (COVID-19)",
    },
  },
);

/** Women's outdoor team titles, 1981 through 2026. */
const trackWomensOutdoor = buildEntries(
  1981,
  2026,
  {
    Akron: [1999, ...range(2006, 2009), 2015, ...range(2017, 2019), 2022, 2026],
    "Ball State": [1996, 1998, 2000, 2001, 2023],
    "Bowling Green": [1981, 2025],
    "Central Michigan": [2004],
    "Eastern Michigan": [1982, ...range(1987, 1993), 1995, 1997, 2003, 2016],
    "Kent State": [2002, 2005, ...range(2010, 2014), 2021, 2024],
    "Miami (Ohio)": [1986],
    Ohio: [1983, 1984, 1994],
    "Western Michigan": [1985],
  },
  {
    academic: false,
    cancelled: {
      2020: "No championship (COVID-19)",
    },
  },
);

/* -------------------------------------------------------------------------- */
/* Export                                                                     */
/* -------------------------------------------------------------------------- */

export const winterSportsChampions: ChampionList[] = [
  {
    id: "wrestling-regular",
    sportId: "wrestling",
    label: "Regular season",
    kind: "regular",
    description:
      "Dual-meet regular-season titles recognized by the MAC, starting with the 1998–99 season. East and West divisions began in 2021–22; the 2022–2026 titles are listed as division champions.",
    sourceNote:
      "MAC 2026–27 Wrestling Record Book; MAC and school releases (2022–2026)",
    entries: wrestlingRegularSeason,
  },
  {
    id: "wrestling-championship",
    sportId: "wrestling",
    label: "Championship",
    kind: "postseason",
    description: "Team champion at the MAC Wrestling Championships.",
    sourceNote:
      "MAC 2026–27 Wrestling Record Book; MAC releases and championship results (2025–2026)",
    entries: wrestlingChampionship,
  },
  {
    id: "gym-regular",
    sportId: "gym",
    label: "Regular season",
    kind: "regular",
    description:
      "Regular-season dual-meet titles. The MAC began recognizing a regular-season champion in 2002–03 and did not award a title in 2020–21.",
    sourceNote:
      "MAC Gymnastics Record Book; MAC and school releases (2020–2026)",
    entries: gymnasticsRegularSeason,
  },
  {
    id: "gym-championship",
    sportId: "gym",
    label: "Championship",
    kind: "postseason",
    description: "Team champion at the MAC Gymnastics Championships.",
    sourceNote:
      "MAC Gymnastics Record Book; MAC and school releases (2020–2026)",
    entries: gymnasticsChampionship,
  },
  {
    id: "mswim-championship",
    sportId: "mswim",
    label: "Championship",
    kind: "meet",
    description:
      "Team champion at the MAC Men's Swimming & Diving Championships. The MAC sponsored the sport through 2023–24; Miami (Ohio) won the final MAC title before the sport moved to the Missouri Valley Conference.",
    sourceNote:
      "MAC 2023–24 Men's Swimming & Diving Record Book; MAC release (March 2024)",
    entries: mensSwimmingChampionship,
  },
  {
    id: "wswim-championship",
    sportId: "wswim",
    label: "Championship",
    kind: "meet",
    description: "Team champion at the MAC Women's Swimming & Diving Championships.",
    sourceNote:
      "MAC 2025–26 Women's Swimming & Diving Record Book; MAC and Akron releases (2026)",
    entries: womensSwimmingChampionship,
  },
  {
    id: "track-mindoor",
    sportId: "track",
    label: "Men's indoor",
    kind: "meet",
    description: "Team champion at the MAC Indoor Track & Field Championships.",
    sourceNote:
      "MAC 2024 Indoor Track & Field Record Book; MAC and school releases (2025–2026)",
    entries: trackMensIndoor,
  },
  {
    id: "track-windoor",
    sportId: "track",
    label: "Women's indoor",
    kind: "meet",
    description: "Team champion at the MAC Indoor Track & Field Championships.",
    sourceNote:
      "MAC 2024 Indoor Track & Field Record Book; MAC and school releases (2025–2026)",
    entries: trackWomensIndoor,
  },
  {
    id: "track-moutdoor",
    sportId: "track",
    label: "Men's outdoor",
    kind: "meet",
    description: "Team champion at the MAC Outdoor Track & Field Championships.",
    sourceNote:
      "MAC 2024 Men's Outdoor Track & Field Record Book; MAC releases (2024–2026)",
    entries: trackMensOutdoor,
  },
  {
    id: "track-woutdoor",
    sportId: "track",
    label: "Women's outdoor",
    kind: "meet",
    description: "Team champion at the MAC Outdoor Track & Field Championships.",
    sourceNote:
      "MAC 2024 Women's Outdoor Track & Field Record Book; MAC releases (2024–2026)",
    entries: trackWomensOutdoor,
  },
];
