import { Rivalry } from "@shared/schema";

// This data would ideally come from an API, but for demo purposes
// we're hard-coding the Mid-American Conference football rivalries
export const macRivalries: Rivalry[] = [
  {
    id: "anniversary-award",
    name: "Anniversary Award",
    team1Id: "bowlinggreen",
    team2Id: "kentstate",
    series: {
      team1Wins: 63,
      team2Wins: 25,
      ties: 6
    },
    trophyName: "Anniversary Award",
    firstGame: "1920-11-06",
    description: "The Anniversary Award is presented to the winner of the football game between Kent State and Bowling Green. The award commemorates the founding of both institutions, which trace their roots back to 1910, with the award being inaugurated in 1985."
  },
  {
    id: "battle-for-the-bay-state",
    name: "Battle for the Bay State",
    team1Id: "massachusetts",
    team2Id: "boston-college",
    series: {
      team1Wins: 5,
      team2Wins: 22,
      ties: 0
    },
    firstGame: "1901-11-28",
    lastPlayed: "2021",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "regional",
    recordStatus: "complete",
    recordNote: "Massachusetts lists a 5–22 all-time record in 27 games through 2021 and dates the first game to 1901; older UMass releases date it to 1899 or 1900, and Boston College counts an 1899 game.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Football Record Book", url: "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf", verifiedAt: "2027-01-02" },
      { title: "UMass 2007: Battle for Massachusetts", url: "https://umassathletics.com/news/2007/9/24/battle_for_massachusetts_pits_unbeatens_umass_at_boston_college", verifiedAt: "2027-01-02" }
    ],
    description: "Though Boston College is not a MAC school, the in-state rivalry between Massachusetts and Boston College represents bragging rights for college football in Massachusetts. The two schools have played intermittently since their first meeting in 1901."
  },
  {
    id: "battle-of-i75",
    name: "Battle of I-75",
    team1Id: "toledo",
    team2Id: "bowlinggreen",
    series: {
      team1Wins: 44,
      team2Wins: 43,
      ties: 4
    },
    trophyName: "I-75 Trophy",
    firstGame: "1919-10-03",
    description: "The Battle of I-75 is played between the Toledo Rockets and the Bowling Green Falcons, named after Interstate 75 which connects the two schools, separating them by just 25 miles. The rivalry dates back to 1919 and is one of the most heated in the MAC.",
    lastGameId: "game1"
  },
  {
    id: "battle-of-the-bricks",
    name: "Battle of the Bricks",
    team1Id: "miamioh",
    team2Id: "ohio",
    series: {
      team1Wins: 55,
      team2Wins: 41,
      ties: 2
    },
    firstGame: "1908-11-28",
    recordNote: "The archive includes a 2020 scheduled game with no result; series totals and the series record count only the 98 played meetings through 2026.",
    description: "The Battle of the Bricks is contested between Miami University and Ohio University, two of the oldest universities in Ohio. The name references the brick architecture that both historic campuses share. The rivalry began in 1908 and is one of the oldest in the MAC."
  },
  {
    id: "flagship-cup",
    name: "Flagship Cup",
    team1Id: "buffalo",
    team2Id: "massachusetts",
    series: {
      team1Wins: 11,
      team2Wins: 6,
      ties: 0,
    },
    trophyName: "Flagship Cup",
    firstGame: "1964-10-03",
    lastPlayed: "2026",
    description:
      "The Flagship Cup is the annual football rivalry between Buffalo and Massachusetts, the flagship public universities of New York and Massachusetts. The series dates to 1964. The rivalry name and traveling trophy began in 2025, presented by Milton CAT. Buffalo won the first cup game 28–21 in 2025 and kept the cup with a 25–18 overtime win in 2026.",
  },
  {
    id: "wagon-wheel",
    name: "Battle for the Wagon Wheel",
    team1Id: "akron",
    team2Id: "kentstate",
    series: {
      team1Wins: 37,
      team2Wins: 30,
      ties: 2
    },
    trophyName: "Wagon Wheel",
    firstGame: "1923-11-09",
    recordNote: "All-time series uses the verified 69-game archive from 1923. Older listings showing 15–12 over 27 games are not the all-time total.",
    description: "The Battle for the Wagon Wheel is contested between Kent State and Akron. The trophy originated when Dr. Kenneth Clement found a small wooden wagon wheel in an Akron barn that is believed to have been part of the carriage that carried John R. Buchtel, the founder of what became the University of Akron."
  },
  {
    id: "red-bird-rivalry",
    name: "Red Bird Rivalry",
    team1Id: "ballstate",
    team2Id: "miamioh",
    series: {
      team1Wins: 13,
      team2Wins: 25,
      ties: 1
    },
    firstGame: "1931-10-03",
    description: "The Red Bird Rivalry is the annual football game between Ball State and Miami, named for the schools' mascots, the Cardinals and the RedHawks. The two have met since 1931, and in 2017 the MAC made it a protected cross-division series, one of only two in the conference alongside Toledo-Bowling Green."
  },
  {
    id: "michigan-mac",
    name: "Michigan MAC Trophy",
    team1Id: "centralmichigan",
    team2Id: "westernmichigan",
    team3Id: "easternmichigan",
    series: {
      team1Wins: 23, // CMU head-to-head wins since 2005
      team2Wins: 26, // WMU head-to-head wins since 2005
      team3Wins: 16, // EMU head-to-head wins since 2005
      ties: 0
    },
    trophyName: "Michigan MAC Trophy",
    firstGame: "1907-10-16",
    description: "The Michigan MAC Trophy is contested between Central Michigan, Eastern Michigan, and Western Michigan. The trophy was established in 2005 to be awarded to the Michigan-based MAC school with the best head-to-head record each year."
  },
  {
    id: "minuteman-musket",
    name: "Southwick Jug",
    team1Id: "massachusetts",
    team2Id: "connecticut",
    series: {
      team1Wins: 38,
      team2Wins: 39,
      ties: 2
    },
    trophyName: "Southwick Jug",
    firstGame: "1897-11-06",
    lastPlayed: "2026",
    sportId: "football",
    scope: "non-conference",
    status: "active",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "Massachusetts lists 38–39–2 in 79 games through 2026 in its 2026 record book.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Game Notes vs. UConn", url: "https://umassathletics.com/documents/2026/10/19/2026_FB_Game_Notes_UConn.pdf", verifiedAt: "2027-01-02" },
      { title: "UConn 2026 recap: Huskies roll past UMass", url: "https://uconnhuskies.com/news/2026/10/24/football-huskies-roll-past-umass", verifiedAt: "2027-01-02" },
      { title: "Hartford Courant 2024: Unpresented trophy not among UConn football takeaways from win at UMass", url: "https://www.courant.com/2024/12/01/un-presented-trophy-not-among-uconn-football-takeaways-from-win-at-umass", verifiedAt: "2027-01-02" },
      { title: "Hartford Courant 2026: Barstool Sports spotlight on Rentschler Field for UConn-UMass", url: "https://www.courant.com/2026/10/22/barstool-sports-spotlight-will-be-on-rentschler-field-for-uconn-umass-friday-night-how-to-watch", verifiedAt: "2027-01-02" }
    ],
    description: "The Massachusetts–UConn football rivalry is played for the Southwick Jug, an antique bean crock created in 2024 by the UMass Midnight Ride Collective and inspired by the Southwick Jog. UConn won 47–42 in 2024 but the jug was not presented, and both schools said it was not an official trophy at the time. The trophy resurfaced in 2026, and UConn kept it with a 35–16 win on October 23, 2026."
  },
  {
    id: "victory-bell",
    name: "Victory Bell",
    team1Id: "miamioh",
    team2Id: "cincinnati",
    series: {
      team1Wins: 60,
      team2Wins: 62,
      ties: 7
    },
    trophyName: "Victory Bell",
    firstGame: "1888-12-08",
    lastPlayed: "2026",
    sportId: "football",
    scope: "non-conference",
    status: "active",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "Cincinnati leads 62–60–7 in 129 meetings through 2026, per Miami's official series history.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Miami Football Opponent History: Cincinnati", url: "https://miamiredhawks.com/sports/football/opponent-history/university-of-cincinnati/32", verifiedAt: "2027-01-02" },
      { title: "Cincinnati 2026 recap: Bearcats claim Victory Bell", url: "https://gobearcats.com/news/2026/09/19/cincinnati-overcomes-21-point-deficit-claims-battle-for-the-victory-bell-with-35-31-win", verifiedAt: "2027-01-02" }
    ],
    description: "Although Cincinnati is not a MAC school, the Victory Bell game between Miami and Cincinnati is one of the oldest non-conference rivalries in college football, dating back to 1888. The bell itself was a gift from Miami's Chi Omega sorority in 1927."
  },
  {
    id: "victory-cannon",
    name: "Victory Cannon",
    team1Id: "centralmichigan",
    team2Id: "westernmichigan",
    series: {
      team1Wins: 40,
      team2Wins: 55,
      ties: 2
    },
    trophyName: "Victory Cannon",
    firstGame: "1907-10-16",
    description: "The Victory Cannon is awarded to the winner of the annual Central Michigan-Western Michigan football game. Established in 2008, the Victory Cannon is separate from the Michigan MAC Trophy and specifically celebrates this historic rivalry that dates back to 1907."
  },
  {
    id: "central-michigan-eastern-michigan",
    name: "Central Michigan–Eastern Michigan Rivalry",
    team1Id: "centralmichigan",
    team2Id: "easternmichigan",
    series: {
      team1Wins: 66,
      team2Wins: 32,
      ties: 6
    },
    firstGame: "1902-11-01",
    lastPlayed: "2026",
    sportId: "football",
    scope: "mac",
    status: "active",
    category: "regional",
    recordStatus: "complete",
    recordNote: "Central Michigan leads 66–32–6 in 104 all-time meetings through 2026. The series is the longest-running in MAC football. A new 49-inch trophy debuted for the 2026 game at Ford Field; a nickname has not been finalized.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Central Michigan Football Opponent History: Eastern Michigan", url: "https://cmuchippewas.com/sports/football/opponent-history/eastern-michigan/4", verifiedAt: "2027-01-02" },
      { title: "Eastern Michigan Football Opponent History: Central Michigan", url: "https://emueagles.com/sports/football/opponent-history/central-michigan/10", verifiedAt: "2027-01-02" },
      { title: "Eastern Michigan 2026 Game Notes vs. Western Michigan", url: "https://emueagles.com/documents/download/2026/11/12/26_FB_Notes_11_WMU.pdf", verifiedAt: "2027-01-02" },
      { title: "Eastern Michigan 2026: A new piece of history for a rivalry 124 years in the making", url: "https://emueagles.com/news/2026/11/4/football-a-new-piece-of-history-for-a-rivalry-124-years-in-the-making", verifiedAt: "2027-01-02" }
    ],
    description: "Central Michigan and Eastern Michigan have met in football since 1902 in the longest-running series in the MAC. The Chippewas lead 66–32–6 through 104 meetings, including a 35–7 win at Ford Field in 2026. The programs unveiled a new 49-inch trophy for that game, though its nickname has not been finalized."
  },
  {
    id: "ball-sac-rivalry",
    name: "Ball-Sac Rivalry",
    team1Id: "ballstate",
    team2Id: "sacramentostate",
    series: {
      team1Wins: 1,
      team2Wins: 0,
      ties: 0
    },
    firstGame: "2026-10-24",
    lastPlayed: "2026",
    sportId: "football",
    scope: "mac",
    status: "active",
    category: "regional",
    recordStatus: "complete",
    recordNote: "Ball State won the only meeting between the schools, 34–17 on October 24, 2026 at Scheumann Stadium in Muncie.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Ball State Football Opponent History: Sacramento State", url: "https://ballstatesports.com/sports/football/opponent-history/sacramento-state/317", verifiedAt: "2027-01-02" },
      { title: "Ball State 2026 recap: Cardinals stamp homecoming victory versus the Hornets", url: "https://ballstatesports.com/news/2026/10/24/football-ball-state-stamps-homecoming-victory-versus-the-hornets", verifiedAt: "2027-01-02" },
      { title: "Sacramento State 2026 recap: Football sees Ball State pull away in second half in 34-17 loss", url: "https://hornetsports.com/news/2026/10/25/football-football-sees-ball-state-pull-away-in-second-half-in-34-17-loss.aspx", verifiedAt: "2027-01-02" }
    ],
    description: "The Ball-Sac Rivalry is the MAC football series between Ball State and Sacramento State, named for the two school abbreviations. Ball State won the first meeting 34–17 on October 24, 2026 at Scheumann Stadium in Muncie."
  },
  {
    id: "akron-youngstown-state",
    name: "Steel Tire Rivalry",
    team1Id: "akron",
    team2Id: "youngstownstate",
    series: { team1Wins: 14, team2Wins: 19, ties: 2 },
    trophyName: "Steel Tire",
    firstGame: "1940-11-02",
    lastPlayed: "1995",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "Youngstown State leads 19–14–2 in 35 meetings (1940–1995), per Youngstown State's record book and Akron's media guide. The Steel Tire Trophy is named for Akron's rubber industry and Youngstown's steel industry. Some 1980s meetings were also Ohio Valley Conference games. A 2020 game was canceled and the series remains dormant.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Akron 2019: Akron to open 2020 season with Youngstown State", url: "https://gozips.com/news/2019/2/13/akron-to-open-2020-football-season-with-youngstown-state.aspx", verifiedAt: "2027-01-02" },
      { title: "Business Journal Daily 2019: Penguins renew rivalry with Akron for 2020 opener", url: "https://businessjournaldaily.com/penguins-renew-rivalry-with-akron-for-2020-football-opener", verifiedAt: "2027-01-02" },
      { title: "Akron 2020 Football Media Guide", url: "https://gozips.com/documents/download/2020/11/3/2020_Akron_FB_Guide_Complete.pdf", verifiedAt: "2027-01-02" },
      { title: "Youngstown State 2026 Football Record Book", url: "https://ysusports.com/documents/download/2026/7/24/2026_YSU_Football_Record_Book.pdf", verifiedAt: "2027-01-02" }
    ],
    description: "Akron and Youngstown State played for the Steel Tire Trophy, named for the rubber made in Akron and the steel made in Youngstown. The schools met 35 times from 1940 through 1995, mostly as non-conference opponents, with some Ohio Valley Conference meetings in the 1980s. A 2020 game was canceled and the series remains dormant."
  },
  {
    id: "kent-state-youngstown-state",
    name: "Schwebel Challenge Series",
    team1Id: "kentstate",
    team2Id: "youngstownstate",
    series: { team1Wins: 4, team2Wins: 6, ties: 0 },
    trophyName: "Schwebel Challenge Series Trophy",
    firstGame: "1947-11-21",
    lastPlayed: "2003",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "Youngstown State leads 6–4 in 10 meetings (1947–2003). The Schwebel Challenge Series trophy began in 1988; the trophy games were tied 4–4. Kent State's online series page lists only 2000 and 2003, so the complete total comes from Youngstown State's 2026 record book.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Kent State 2003: Kent State regains Schwebel Challenge Series trophy", url: "https://kentstatesports.com/news/2003/9/13/9_13_2003_2721", verifiedAt: "2027-01-02" },
      { title: "Youngstown State 2000: Penguins improve to 3-0 with 26-20 win at KSU", url: "https://ysusports.com/news/2000/9/16/9_16_2000_1347", verifiedAt: "2027-01-02" },
      { title: "Youngstown State 2026 Football Record Book", url: "https://ysusports.com/documents/download/2026/7/24/2026_YSU_Football_Record_Book.pdf", verifiedAt: "2027-01-02" }
    ],
    description: "Kent State and Youngstown State played for the Schwebel Challenge Series Trophy from 1988 through 2003. Kent State calls Youngstown State a Northeast Ohio rival and lists the Schwebel trophy with its traveling rivalry trophies. The overall football series began in 1947 and has not been played since 2003."
  },
  {
    id: "bowling-green-marshall",
    name: "Bowling Green–Marshall Rivalry",
    team1Id: "bowlinggreen",
    team2Id: "marshall",
    series: { team1Wins: 22, team2Wins: 8, ties: 0 },
    firstGame: "1954-11-06",
    lastPlayed: "2022",
    sportId: "football",
    scope: "non-conference",
    status: "intermittent",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Bowling Green leads 22–8 in 30 meetings through 2022. The next meeting is scheduled for Sept. 25, 2027, which will be the 31st meeting.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Marshall 2007: Marshall announces football series with Bowling Green", url: "https://herdzone.com/news/2007/4/23/Marshall_Announces_Football_Series_with_Bowling_Green", verifiedAt: "2027-01-02" },
      { title: "Marshall 2026 Football Record Book", url: "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" },
      { title: "Bowling Green 2027 game center", url: "http://bgsufalcons.com/game-center/25379", verifiedAt: "2027-01-02" }
    ],
    description: "Bowling Green and Marshall were MAC football rivals before Marshall left the conference after the 2004 season. Marshall calls the series 'the rivalry.' The schools are scheduled to meet again in 2027."
  },
  {
    id: "ball-state-indiana-state",
    name: "Blue Key Victory Bell",
    team1Id: "ballstate",
    team2Id: "indiana-state",
    series: { team1Wins: 39, team2Wins: 24, ties: 1 },
    trophyName: "Blue Key Victory Bell",
    firstGame: "1924-10-18",
    lastPlayed: "2023-09-16",
    sportId: "football",
    scope: "non-conference",
    status: "intermittent",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "Ball State leads 39–24–1 in 64 meetings through 2023. The Victory Bell was inaugurated in 1940. The next meeting is scheduled for 2028.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Ball State Football Opponent History: Indiana State", url: "https://ballstatesports.com/sports/football/opponent-history/indiana-state-university/108", verifiedAt: "2027-01-02" },
      { title: "Indiana State 2023 recap: Ball State tops Indiana State for Blue Key Victory Bell", url: "https://gosycamores.com/news/2023/9/16/football-ball-state-tops-indiana-state-in-the-battle-for-the-blue-key-victory-bell", verifiedAt: "2027-01-02" }
    ],
    description: "Ball State and Indiana State play for the Blue Key Victory Bell, a football trophy inaugurated in 1940. The in-state rivals first met in 1924 and have played intermittently in recent seasons."
  },
  {
    id: "ball-state-northern-illinois",
    name: "Bronze Stalk",
    team1Id: "ballstate",
    team2Id: "northernillinois",
    trophyName: "Bronze Stalk",
    firstGame: "1941-10-04",
    lastPlayed: "2025",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "trophy",
    recordStatus: "conflicting",
    recordNote: "Official totals conflict through 2025: Ball State lists 25–26–2 (53 games); Northern Illinois lists 26–26–2 (54 games). The Bronze Stalk was a MAC football rivalry through 2025. NIU football moved to the Mountain West and other sports moved to the Horizon League on July 1, 2026. No meeting is scheduled.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Ball State Football Opponent History: Northern Illinois", url: "https://ballstatesports.com/sports/football/opponent-history/northern-illinois/160", verifiedAt: "2027-01-02" },
      { title: "Northern Illinois Football Opponent History: Ball State", url: "https://niuhuskies.com/sports/football/opponent-history/ball-state-university/8", verifiedAt: "2027-01-02" }
    ],
    description: "Ball State and Northern Illinois played for the Bronze Stalk, a trophy in a former MAC football rivalry. The schools first met in 1941 and last played in 2025. The series is now cross-conference, and the all-time records disagree."
  },
  {
    id: "miami-marshall",
    name: "Miami–Marshall Rivalry",
    team1Id: "miamioh",
    team2Id: "marshall",
    series: { team1Wins: 30, team2Wins: 14, ties: 1 },
    firstGame: "1905-11-30",
    lastPlayed: "2018",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Miami leads 30–14–1 in 45 meetings through 2018, per Miami's complete series page. Miami and Marshall were MAC rivals before Marshall left the conference. Both schools described the series as a regional or former-conference rivalry.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Miami Football Opponent History: Marshall", url: "https://miamiredhawks.com/sports/football/opponent-history/marshall-university/88", verifiedAt: "2027-01-02" },
      { title: "Miami 2011: Miami announces football series extension with Marshall", url: "https://miamiredhawks.com/news/2011/8/9/Miami_Announces_Football_Series_Extension_With_Marshall", verifiedAt: "2027-01-02" }
    ],
    description: "Miami and Marshall first met in 1905 and played 45 times through 2018. The series was a MAC and regional football rivalry; it has not been played since 2018."
  },
  {
    id: "ohio-marshall",
    name: "Battle for the Bell",
    team1Id: "ohio",
    team2Id: "marshall",
    trophyName: "Battle for the Bell",
    firstGame: "1905-11-11",
    lastPlayed: "2019",
    sportId: "football",
    scope: "non-conference",
    status: "intermittent",
    category: "trophy",
    recordStatus: "conflicting",
    recordNote: "Official totals conflict after 60 meetings (1905–2019): Ohio's 2026 record book lists 33–21–6; Marshall's 2025 record book lists 34–21–5. The Battle for the Bell bronze riverboat trophy began in 1997. Ohio's online opponent page covers only 1969–2019. The next meeting is scheduled for 2027.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Ohio 2026 Football Record Book", url: "https://ohiobobcats.com/documents/download/2026/7/9/2025_Ohio_FB_Record_Book_-_UPDATED_5.13.26.pdf", verifiedAt: "2027-01-02" },
      { title: "Marshall 2025 Football Record Book", url: "https://s3.us-east-2.amazonaws.com/sidearm.nextgen.sites/herdzone.com/documents/2025/9/15/2025_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" },
      { title: "Marshall 2026 Football Record Book", url: "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" },
      { title: "Ohio 2019: Battle for the Bell preview", url: "https://ohiobobcats.com/news/2019/9/9/9_9_2019_2359", verifiedAt: "2027-01-02" }
    ],
    description: "Ohio and Marshall played for the Battle for the Bell, a bronze riverboat bell trophy introduced in 1997. The former MAC rivals first met in 1905, last played in 2019, and are scheduled to meet again in 2027."
  },
  {
    id: "toledo-marshall",
    name: "Toledo–Marshall Rivalry",
    team1Id: "toledo",
    team2Id: "marshall",
    series: { team1Wins: 22, team2Wins: 18, ties: 1 },
    firstGame: "1938-10-22",
    lastPlayed: "2003-09-12",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Toledo leads 22–18–1 in 41 meetings through 2003. The schools also met in four MAC championship games. A four-game series is scheduled for 2030–33.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Toledo 2026: Rockets announce four-game series with Marshall", url: "https://utrockets.com/news/2026/1/20/football-rockets-announce-four-game-series-with-marshall", verifiedAt: "2027-01-02" },
      { title: "Toledo Football Opponent History: Marshall", url: "https://utrockets.com/sports/football/opponent-history/marshall/50", verifiedAt: "2027-01-02" },
      { title: "Marshall 2026 Football Record Book", url: "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" }
    ],
    description: "Toledo and Marshall were old MAC football rivals. They met 41 times through 2003, including four MAC championship games, and are scheduled to renew the series in 2030."
  },
  {
    id: "western-michigan-marshall",
    name: "Western Michigan–Marshall Rivalry",
    team1Id: "westernmichigan",
    team2Id: "marshall",
    series: { team1Wins: 22, team2Wins: 13, ties: 0 },
    firstGame: "1954-10-02",
    lastPlayed: "2024",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Western Michigan leads 22–13 in 35 meetings through 2024, per Marshall's 2026 record book, which dates the first meeting to Oct. 2, 1954. A 2025 game was announced but not played, and the series is not scheduled.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Marshall 2025 Football Record Book", url: "https://s3.us-east-2.amazonaws.com/sidearm.nextgen.sites/herdzone.com/documents/2025/9/15/2025_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" },
      { title: "Marshall 2026 Football Record Book", url: "https://herdzone.com/documents/download/2026/7/31/2026_Marshall_Football_Record_Book.pdf", verifiedAt: "2027-01-02" },
      { title: "Marshall 2024: Marshall hosts Western Michigan", url: "https://herdzone.com/news/2024/9/26/marshall-football-hosts-western-michigan-on-saturday", verifiedAt: "2027-01-02" },
      { title: "Western Michigan 2025 football schedule", url: "https://wmubroncos.com/sports/football/schedule/2025", verifiedAt: "2027-01-02" }
    ],
    description: "Western Michigan and Marshall were MAC football rivals. They met 35 times through 2024, and the series is counted as a former-conference rivalry."
  },
  {
    id: "umass-new-hampshire",
    name: "Massachusetts–New Hampshire Rivalry",
    team1Id: "massachusetts",
    team2Id: "new-hampshire",
    series: { team1Wins: 43, team2Wins: 28, ties: 3 },
    firstGame: "1897-10-02",
    lastPlayed: "2011",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Massachusetts leads 43–28–3 in 74 meetings through 2011. The 2026 UMass record book's game-by-game results total 43–28–3 (matching Winsipedia), though its series summary prints 44–27–3. A 2008 UMass release called it 'New England's Best Football Rivalry.'",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Football Record Book", url: "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf", verifiedAt: "2027-01-02" },
      { title: "UMass 2008: New England's Best Football Rivalry", url: "https://umassathletics.com/news/2008/11/11/New_England_s_Best_Football_Rivalry_UMass_Vs_UNH_Saturday_At_Noon", verifiedAt: "2027-01-02" }
    ],
    description: "Massachusetts and New Hampshire were longtime Yankee Conference and CAA football rivals. The series began in 1897 and has not been played since 2011."
  },
  {
    id: "umass-maine",
    name: "Massachusetts–Maine Rivalry",
    team1Id: "massachusetts",
    team2Id: "maine",
    series: { team1Wins: 42, team2Wins: 18, ties: 1 },
    firstGame: "1909-09-25",
    lastPlayed: "2021",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "complete",
    recordNote: "Massachusetts leads 42–18–1 in 61 meetings through 2021, per the 2026 UMass record book. The 1993 game was a 17–13 Maine win on the field, but Maine forfeited it and UMass counts it as a victory.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Football Record Book", url: "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf", verifiedAt: "2027-01-02" },
      { title: "UMass 2013: Football hosts longtime rival Maine", url: "https://umassathletics.com/news/2013/9/4/Football_Hosts_Longtime_Rival_Maine_At_Gillette_Stadium_On_Saturday", verifiedAt: "2027-01-02" }
    ],
    description: "Massachusetts and Maine were longtime Yankee Conference and CAA football rivals. The series began in 1909 and has not been played since 2021."
  },
  {
    id: "umass-rhode-island",
    name: "Massachusetts–Rhode Island Rivalry",
    team1Id: "massachusetts",
    team2Id: "rhode-island",
    firstGame: "1903-10-14",
    lastPlayed: "2021",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "former-conference",
    recordStatus: "conflicting",
    recordNote: "Official totals conflict: the 2026 UMass record book lists 48–37–2 in 87 games, while Rhode Island's 2021 preview listed 48–37–3 in 89 games. The schools agree the series began in 1903. UMass calls Rhode Island a rival; the series has not been played since 2021.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Football Record Book", url: "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf", verifiedAt: "2027-01-02" },
      { title: "Rhode Island 2021: Football heads to Massachusetts", url: "https://gorhody.com/news/2021/11/3/football-heads-to-massachusetts-saturday.aspx", verifiedAt: "2027-01-02" }
    ],
    description: "Massachusetts and Rhode Island were longtime Yankee Conference and CAA football rivals. They first met in 1903 and last played in 2021. The schools' all-time records do not agree."
  },
  {
    id: "umass-holy-cross",
    name: "Massachusetts–Holy Cross Rivalry",
    team1Id: "massachusetts",
    team2Id: "holy-cross",
    series: { team1Wins: 24, team2Wins: 21, ties: 5 },
    firstGame: "1897-09-25",
    lastPlayed: "2011",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "regional",
    recordStatus: "complete",
    recordNote: "Massachusetts leads 24–21–5 in 50 meetings through 2011, per the 2026 UMass record book. Massachusetts announced the renewal of the football rivalry in 2006; the series has not been played since 2011.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "UMass 2026 Football Record Book", url: "https://umassathletics.com/documents/download/2026/6/18/2026_Football_RecordBook.pdf", verifiedAt: "2027-01-02" },
      { title: "UMass 2006: UMass to renew football rivalry with Holy Cross", url: "https://umassathletics.com/news/2006/8/7/UMass_To_Renew_Football_Rivalry_With_Holy_Cross", verifiedAt: "2027-01-02" }
    ],
    description: "Massachusetts and Holy Cross began their football series in 1897 and met 50 times through 2011. Massachusetts renewed the regional rivalry in 2006."
  },
  {
    id: "causeway-classic",
    name: "Causeway Classic",
    team1Id: "sacramentostate",
    team2Id: "uc-davis",
    series: { team1Wins: 23, team2Wins: 49, ties: 0 },
    trophyName: "Causeway Classic Trophy",
    firstGame: "1954-10-09",
    lastPlayed: "2025",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "trophy",
    recordStatus: "complete",
    recordNote: "UC Davis leads 49–23 in 72 all-time meetings through 2025, per Sacramento State's official series history. The total includes a Division II playoff game in 1988. No meeting is scheduled for 2026 or 2027. The game became non-conference when Sacramento State joined MAC football in 2026.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Sacramento State Football Opponent History: UC Davis", url: "https://hornetsports.com/sports/football/opponent-history/uc-davis/20", verifiedAt: "2027-01-02" },
      { title: "UC Davis 2025 recap: Aggies secure Causeway Classic", url: "https://ucdavisaggies.com/news/2025/11/22/football-no-15-uc-davis-secures-causeway-classic-with-late-rally.aspx", verifiedAt: "2027-01-02" },
      { title: "UC Davis 2017: Football crosses Causeway for annual rivalry game", url: "https://ucdavisaggies.com/news/2017/11/15/Football_crosses_Causeway_for_annual_rivalry_game", verifiedAt: "2027-01-02" }
    ],
    description: "The Causeway Classic is the football rivalry between Sacramento State and UC Davis, named for the Yolo Causeway that links Sacramento and Davis. UC Davis holds the Causeway Classic Trophy after winning 31–27 in 2025. The game is now non-conference for MAC football member Sacramento State, and no future meeting is scheduled."
  },
  {
    id: "sacramento-state-cal-poly",
    name: "Sacramento State–Cal Poly Rivalry",
    team1Id: "sacramentostate",
    team2Id: "cal-poly",
    series: { team1Wins: 21, team2Wins: 23, ties: 0 },
    firstGame: "1967-09-23",
    lastPlayed: "2025",
    sportId: "football",
    scope: "non-conference",
    status: "dormant",
    category: "regional",
    recordStatus: "complete",
    recordNote: "Cal Poly leads 23–21 in 44 meetings through 2025, per Sacramento State's official series history. Sacramento State calls Cal Poly a longtime rival. No Cal Poly–Sacramento State trophy name is verified; the Battle for the Golden Horseshoe is Cal Poly vs. UC Davis. No future meeting is announced.",
    verifiedAt: "2027-01-02",
    sources: [
      { title: "Sacramento State Football Opponent History: Cal Poly", url: "https://hornetsports.com/sports/football/opponent-history/cal-poly/197", verifiedAt: "2027-01-02" },
      { title: "Sacramento State 2025: Five facts for football vs. Cal Poly", url: "https://hornetsports.com/news/2025/9/26/football-five-facts-for-football-vs-cal-poly.aspx", verifiedAt: "2027-01-02" }
    ],
    description: "Sacramento State calls Cal Poly a longtime football rival. The regional series began in 1967 and includes many Big Sky conference games. Cal Poly leads 23–21 in 44 meetings through 2025, and no future game is scheduled."
  }
];