export interface PodcastLink {
  label: string;
  url: string;
  /** An in-app page, not an external podcast app link. */
  internal?: boolean;
}

/** "fan" = independent show run by fans; "school" = official school, conference or campus media show. */
export type PodcastCategory = "fan" | "school";

export interface MacPodcast {
  id: string;
  category: PodcastCategory;
  name: string;
  host: string;
  schoolLabel: string;
  schoolId?: string;
  description: string;
  note?: string;
  /** Some network feeds carry several shows; keep episodes that match this title text. */
  episodeTitleIncludes?: string;
  /** True for a show that has ended; it stays listed as an archive. */
  archived?: boolean;
  links: PodcastLink[];
}

/**
 * Real podcasts that cover the MAC or a MAC school. Fan shows and school
 * shows are kept in two separate lists. Links were checked on verified show
 * pages. Each list is sorted in ABC order on the Podcasts page.
 */
export const MAC_PODCASTS: MacPodcast[] = [
  {
    id: "bgsu-ziggycast",
    category: "school",
    name: "BGSU Ziggycast",
    host: "Bowling Green Athletics · The Varsity Podcast Network",
    schoolLabel: "Bowling Green",
    schoolId: "bowlinggreen",
    description:
      "Falcon coaches and team updates from BGSU, including the Falcon Coaches Show.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/bgsu-ziggycast",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/bgsu-ziggycast/id1436638525",
      },
      {
        label: "Official page",
        url: "https://bgsufalcons.com/podcasts",
      },
    ],
  },
  {
    id: "bobcattracks",
    category: "school",
    name: "BobcatTracks",
    host: "Ohio University Athletics · Gabe Genovesi",
    schoolLabel: "Ohio",
    schoolId: "ohio",
    description:
      "Interviews and stories about Ohio University student-athletes and their sports.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/bobcattracks",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/bobcattracks/id1423172487",
      },
      {
        label: "Spotify",
        url: "https://open.spotify.com/show/6qLhsTfOWIexaxEuXaq9En",
      },
      {
        label: "Show website",
        url: "https://art19.com/shows/bobcattracks",
      },
    ],
  },
  {
    id: "call-to-maction",
    category: "school",
    name: "Call To MACtion",
    host: "Jeremy Guy & Ryan Sosic · Mid-American Conference",
    schoolLabel: "MAC",
    description:
      "The MAC's official podcast with conference stories, guests and weekly topics.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/call-to-maction",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/call-to-maction/id1485136645",
      },
      {
        label: "MAC podcasts",
        url: "https://getsomemaction.com/podcasts",
      },
    ],
  },
  {
    id: "mac-sports-connection",
    category: "fan",
    name: "The MAC Sports Connection Podcast",
    host: "Alex Scheer & Graham Giles",
    schoolLabel: "MAC",
    description:
      "MAC news, recaps, predictions and interviews from the Podcast Voices of #MACtion.",
    note: "Archive · Final episode December 2025",
    archived: true,
    links: [
      {
        label: "Listen in app",
        url: "/podcast",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/the-mac-sports-connection-podcast/id1586930748",
      },
      {
        label: "Spotify",
        url: "https://open.spotify.com/show/2KggVGTxGxhvVt69WHHOSY",
      },
    ],
  },
  {
    id: "midnight-blue-gold-launchpad",
    category: "fan",
    name: "Midnight Blue & Gold Launchpad",
    host: "Rocket Ryan Brant, Rocketman and PJ Spiller",
    schoolLabel: "Toledo",
    schoolId: "toledo",
    description:
      "Toledo Rockets sports from football and basketball to the rest of the roster, hosted by Rocket fanatics.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/midnight-blue-gold-launchpad",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/midnight-blue-gold-launchpad/id1571062016",
      },
      {
        label: "Spotify",
        url: "https://open.spotify.com/show/5PMZKUeKyYxKCl67S9h1p7",
      },
      {
        label: "Show website",
        url: "https://midnightbluengoldlaunchpad.buzzsprout.com/",
      },
    ],
  },
  {
    id: "sportsbeat",
    category: "school",
    name: "SportsBeat",
    host: "WOUB Public Media · Ohio University",
    schoolLabel: "Ohio",
    schoolId: "ohio",
    description:
      "Student-run sports talk from WOUB, covering Ohio University, the MAC and more.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/sportsbeat",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/sportsbeat/id1653400188",
      },
      {
        label: "Spotify",
        url: "https://open.spotify.com/show/2zvRxi7gEjjsSCg3gBqlmR",
      },
    ],
  },
  {
    id: "this-week-in-ball-state-sports",
    category: "school",
    name: "This Week in Ball State Sports",
    host: "Mick Tidrow · Ball State Athletics",
    schoolLabel: "Ball State",
    schoolId: "ballstate",
    description:
      "Weekly conversations with Ball State coaches, staff, alumni and student-athletes.",
    episodeTitleIncludes: "This Week in Ball State Sports",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/this-week-in-ball-state-sports",
        internal: true,
      },
      {
        label: "Apple Podcasts",
        url: "https://podcasts.apple.com/us/podcast/this-week-in-ball-state-sports/id1434848295",
      },
      {
        label: "Official page",
        url: "https://ballstatesports.com/podcasts",
      },
    ],
  },
  {
    id: "ballstate-of-the-union-podcast",
    category: "fan",
    name: "Ball State of the Union",
    host: "Jonathon Clawson",
    schoolLabel: "Ball State",
    schoolId: "ballstate",
    description:
      "Ball State fan talk with game reactions, season recaps and listener voicemails.",
    links: [
      {
        label: "Listen in app",
        url: "/podcasts/ballstate-of-the-union-podcast",
        internal: true,
      },
      {
        label: "Show page",
        url: "https://podcasters.spotify.com/pod/show/jonathonclawson",
      },
    ],
  },
];
