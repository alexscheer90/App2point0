export interface FanBlogSection {
  heading?: string;
  paragraphs: string[];
}

export interface FanBlogPost {
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  schoolId?: string;
  schoolLabel: string;
  publishedAt: string;
  readMinutes: number;
  tags: string[];
  sections: FanBlogSection[];
}

/**
 * Fan blog posts hosted in the app. The starter posts use facts already
 * verified in the conference history on the Conference History page.
 */
export const FAN_BLOG_POSTS: FanBlogPost[] = [
  {
    slug: "why-tuesday-night-maction-works",
    title: "Why Tuesday Night MACtion Still Works",
    excerpt:
      "Midweek football gave the MAC a national stage in 2000. It is still the easiest way to fall for the conference.",
    author: "Mobile MACtion Fan Blog",
    schoolLabel: "MAC",
    publishedAt: "2026-12-18",
    readMinutes: 3,
    tags: ["Football", "MACtion"],
    sections: [
      {
        paragraphs: [
          "In 2000, ESPN began showing MAC football games on Tuesday and Wednesday nights. Fans started calling those midweek games “MACtion,” and the name stuck.",
          "Tuesday night football is an easy habit. The game is on, the conference is on display, and there is usually no other college football to pull your eyes away. You can learn a team, a mascot, a stadium, and a rivalry in one evening.",
        ],
      },
      {
        heading: "The games have a history",
        paragraphs: [
          "MACtion is not just a schedule trick. Toledo won 35 straight football games from 1969 to 1971, with three straight MAC titles and three Tangerine Bowl wins. Miami (Ohio) leads the conference with 17 football titles. Toledo has 13 after its 17–16 win over Buffalo at Ford Field in 2026.",
          "Western Michigan went 13–0 in 2016 and played in the Cotton Bowl. Northern Illinois played in the Orange Bowl after the 2012 season. Jordan Lynch finished third in the 2013 Heisman Trophy vote, the best finish by a MAC player.",
        ],
      },
      {
        heading: "Why it still works",
        paragraphs: [
          "Midweek games put MAC schools on national television when the rest of the sport is quiet. For a fan, that is the joy of it. The conference gets the stage to itself, and every game means something in the standings.",
          "So make a Tuesday night a football night. Pick a team, open the scores, and watch a conference that knows how to make the most of the spotlight.",
        ],
      },
    ],
  },
  {
    slug: "toledo-35-game-streak-still-stands-alone",
    title: "Toledo's 35-Game Streak Still Stands Alone",
    excerpt:
      "From 1969 to 1971, the Rockets won every game on the schedule and three straight MAC titles. The run is still one of college football's best.",
    author: "Mobile MACtion Fan Blog",
    schoolId: "toledo",
    schoolLabel: "Toledo",
    publishedAt: "2026-12-15",
    readMinutes: 3,
    tags: ["Football", "Toledo"],
    sections: [
      {
        paragraphs: [
          "The number is hard to believe: 35 straight wins. Toledo went 11–0 in 1969, 12–0 in 1970, and 12–0 in 1971. That is three perfect seasons in a row, three straight MAC titles, and three Tangerine Bowl wins.",
          "The streak ranks among the longest in college football history. It finally ended in 1972 at Tampa.",
        ],
      },
      {
        heading: "A standard for the conference",
        paragraphs: [
          "Miami (Ohio) still leads the MAC with 17 football championships, but Toledo is next with 13. The Rockets added another in 2026, beating Buffalo 17–16 at Ford Field. Connor Walendzak scored the winning touchdown with 2:51 left.",
          "The 1969–1971 run is why Toledo fans talk about football history with such pride. It was not one great team. It was three great teams that never slipped.",
        ],
      },
      {
        heading: "Why it matters now",
        paragraphs: [
          "Every MAC program sells hope in the summer. Toledo fans can point to a standard that few programs anywhere have matched.",
          "The next time the Rockets take the field, remember the number: 35. It is still the bar.",
        ],
      },
    ],
  },
  {
    slug: "mac-moments-every-new-fan-should-know",
    title: "Five MAC Moments Every New Fan Should Know",
    excerpt:
      "An Olympic gold, a College World Series run, a national soccer title, and a perfect football season. Start here.",
    author: "Mobile MACtion Fan Blog",
    schoolLabel: "MAC",
    publishedAt: "2026-12-10",
    readMinutes: 4,
    tags: ["History", "MACtion"],
    sections: [
      {
        paragraphs: [
          "The MAC is not just a football conference. Its history includes some of the best moments in college sports. If you are new to the conference, these five are a good place to start.",
        ],
      },
      {
        heading: "1. Bob Schul wins Olympic gold (1964)",
        paragraphs: [
          "Miami (Ohio)'s Bob Schul won the 5,000 meters at the Tokyo Olympics in 1964. He is still the only American to win that event.",
        ],
      },
      {
        heading: "2. Ohio baseball reaches the College World Series (1970)",
        paragraphs: [
          "Ohio baseball, led by future Hall of Famer Mike Schmidt, reached the College World Series in Omaha and beat USC 4–1.",
        ],
      },
      {
        heading: "3. Akron wins the national soccer title (2010)",
        paragraphs: [
          "Akron won the NCAA men's soccer championship while a MAC member. The Zips beat Michigan in the semifinal and Louisville 1–0 in the final.",
        ],
      },
      {
        heading: "4. Western Michigan's perfect season (2016)",
        paragraphs: [
          "Western Michigan finished 13–0, won the MAC championship, and played in the Cotton Bowl. It was the league's first New Year's Six bowl game.",
        ],
      },
      {
        heading: "5. Toledo wins another MAC title (2026)",
        paragraphs: [
          "Toledo beat Buffalo 17–16 at Ford Field for its 13th MAC football championship. Connor Walendzak scored the winning touchdown with 2:51 left.",
        ],
      },
      {
        heading: "One more to know",
        paragraphs: [
          "In 2025, Buffalo won the WNIT, beating Troy 88–84 at Alumni Arena. It was the program's first WNIT title and its 30th win of the season.",
        ],
      },
    ],
  },
  {
    slug: "mac-basketball-in-march-is-worth-your-attention",
    title: "MAC Basketball in March Is Worth Your Attention",
    excerpt:
      "From Cleveland to the first weekend of the NCAA Tournament, MAC basketball has a habit of making noise.",
    author: "Mobile MACtion Fan Blog",
    schoolLabel: "MAC",
    publishedAt: "2026-12-06",
    readMinutes: 3,
    tags: ["Basketball", "March"],
    sections: [
      {
        paragraphs: [
          "The MAC men's basketball tournament has been played in Cleveland since March 2000, with all teams on site since 2007. It is a true conference event: everyone in one city, with a spot in the NCAA Tournament on the line.",
        ],
      },
      {
        heading: "March runs to remember",
        paragraphs: [
          "Ohio reached the Elite Eight in 1964. Miami (Ohio) reached the Sweet 16 in 1999 behind Wally Szczerbiak, who scored 43 points in a win over Washington. Kent State reached the Elite Eight in 2002 as a No. 10 seed.",
          "More recently, Buffalo beat Arizona 89–68 in the 2018 NCAA Tournament, and Ohio upset defending champion Virginia 62–58 in 2021. In 2026, Akron beat Toledo 79–76 for its third straight MAC tournament title. Shammah Scott hit the winning three with six seconds left.",
        ],
      },
      {
        heading: "The women's side has its own history",
        paragraphs: [
          "Bowling Green became the first MAC women's team to reach the NCAA Sweet 16 in 2007. Toledo won the WNIT in 2011, and Buffalo won the WNIT in 2025. In 2026, Miami (Ohio) beat Toledo 68–58 for the MAC tournament title, with Amber Tretter scoring 23 points and grabbing 10 rebounds.",
        ],
      },
      {
        heading: "Why watch in March",
        paragraphs: [
          "The MAC tournament is four days of close games and big crowds in Cleveland. Then the winners go to the NCAA Tournament, where MAC teams have made a habit of playing past the first weekend.",
          "If you only watch one week of MAC basketball, make it the week in Cleveland.",
        ],
      },
    ],
  },
];

export function getFanBlogPost(slug: string): FanBlogPost | undefined {
  return FAN_BLOG_POSTS.find((post) => post.slug === slug);
}

export function latestFanBlogPosts(limit?: number): FanBlogPost[] {
  const sorted = [...FAN_BLOG_POSTS].sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt),
  );
  return typeof limit === "number" ? sorted.slice(0, limit) : sorted;
}
