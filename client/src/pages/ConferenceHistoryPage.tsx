import { MAC_NAVY, MAC_GREEN, MAC_GREEN_DARK } from "../theme/brand";
import PageHero from "../components/PageHero";
import { useEffect, useState } from "react";
import { Redirect, useSearch } from "wouter";
import {
  BookOpen,
  Trophy,
  TrendingUp,
  Sparkles,
  MapPin,
  ChevronDown,
  Landmark,
  Users,
} from "lucide-react";
import { sportIcons } from "../data/sportIcons";


interface Era {
  year: string;
  title: string;
  body: string;
}

const eras: Era[] = [
  {
    year: "1946",
    title: "Five schools start the league",
    body: "On February 24, 1946, five schools met in Columbus, Ohio and formed the Mid-American Conference: Ohio, Butler, Cincinnati, Wayne State, and Western Reserve. Ohio is the only founding school still in the MAC today. Dr. Earl Shoup of Western Reserve and Charles Mileham of Cincinnati led the organizing work. The first sport the league played was men's basketball.",
  },
  {
    year: "1947",
    title: "First football champion — and growth begins",
    body: "Cincinnati won the first official MAC football championship in 1947. The league also sent its first team to a bowl game that season: Cincinnati beat Virginia Tech 18–6 in the Sun Bowl on January 1, 1947. Miami (Ohio) and Western Michigan joined in 1947, Toledo in 1950, Kent State in 1951, and Bowling Green in 1952.",
  },
  {
    year: "1953–1969",
    title: "Early changes",
    body: "The early league changed often. Wayne State left in 1947, Butler in 1950, Cincinnati in 1953, and Western Reserve in 1955. Marshall joined in 1954, was removed in 1969, and later came back. By the end of this period, the MAC was a smaller league made up mostly of Ohio and Michigan schools.",
  },
  {
    year: "1971–1973",
    title: "A bigger league in the Midwest",
    body: "Central Michigan and Eastern Michigan joined in 1971. Ball State joined on May 22, 1973 as the 10th member, and Northern Illinois joined in 1973. The MAC was now a 10-school league across Ohio, Michigan, Indiana, and Illinois.",
  },
  {
    year: "1980",
    title: "Women's sports join the MAC",
    body: "The MAC added women's sports to the conference in 1980. That same year, the league played its first men's basketball tournament and its first volleyball tournament. Women's basketball played its first MAC tournament in 1982, and women's sports kept growing from there — softball and gymnastics followed in the early 1980s.",
  },
  {
    year: "1984–2000",
    title: "New home, Toledo and then Cleveland",
    body: "The conference office sat in Columbus for about 20 years, then moved to Toledo in 1984. In July 1999 it moved again, to Cleveland, where it is today. Akron joined in 1992. Marshall and Northern Illinois rejoined in 1997, and Buffalo joined in 1998. Marshall beat Toledo 34–13 in the first MAC Football Championship Game in 1997. The men's basketball tournament has been played in Cleveland since March 2000, with all teams on site from 2007.",
  },
  {
    year: "2000",
    title: "MACtion is born",
    body: "In 2000, ESPN began showing MAC football games on Tuesday and Wednesday nights. Fans started calling those midweek games “MACtion,” and the name stuck. Those night games helped put MAC schools on national television during the week, when most other conferences do not play.",
  },
  {
    year: "2002–2015",
    title: "Football-only members",
    body: "For a time, the MAC had more football teams than schools. Central Florida (UCF) played MAC football from 2002 to 2004, the league's first football-only member. Temple followed from 2007 to 2011, and Massachusetts (UMass) from 2012 to 2015. At its largest in those years, the league had 14 football programs.",
  },
  {
    year: "2012–2016",
    title: "Big moments on the field",
    body: "In the 2012 season, Northern Illinois became the first MAC team to play in a BCS bowl, the Orange Bowl. Quarterback Jordan Lynch then finished third in the Heisman Trophy voting in 2013 — still the best finish ever by a MAC player. In 2016, Western Michigan went 13–0, won the MAC title, and played in the Cotton Bowl, the league's first New Year's Six bowl game.",
  },
  {
    year: "2025–2026",
    title: "The MAC today",
    body: "Massachusetts became a full MAC member on July 1, 2025. Northern Illinois left on July 1, 2026. Sacramento State joined as a football-only member on July 1, 2026. For the 2026–27 school year, the MAC has 12 full members — Akron, Ball State, Bowling Green, Buffalo, Central Michigan, Eastern Michigan, Kent State, Miami (Ohio), Ohio, Toledo, Massachusetts, and Western Michigan — plus Sacramento State for football. The football title game is played at Ford Field in Detroit.",
  },
];

const moments = [
  {
    date: "Jan 1, 1947",
    text: "Cincinnati beats Virginia Tech 18–6 in the Sun Bowl — the MAC's first bowl win.",
  },
  {
    date: "1955",
    text: "Western Michigan reaches the College World Series baseball final — still the league's best baseball finish at the time.",
  },
  {
    date: "1964",
    text: "Ohio men's basketball reaches the Elite Eight. The Bobcats beat Louisville in overtime, then No. 4 Kentucky 85–69, before losing to Michigan. Ohio and Kent State (2002) share the deepest men's run by a MAC team.",
  },
  {
    date: "1964",
    text: "Miami (Ohio)'s Bob Schul wins Olympic gold in the 5,000 meters in Tokyo. He is still the only American to win that event.",
  },
  {
    date: "1969–1971",
    text: "Toledo football wins 35 straight games — 11–0, 12–0, and 12–0 — with three straight MAC titles and three Tangerine Bowl wins. The streak ranks among the longest in college football history. It ended in 1972 at Tampa.",
  },
  {
    date: "1970",
    text: "Ohio baseball, led by future Hall of Famer Mike Schmidt, reaches the College World Series and beats USC 4–1 in Omaha.",
  },
  {
    date: "1976",
    text: "Eastern Michigan baseball reaches the College World Series final, losing to Arizona in the championship game.",
  },
  {
    date: "1978",
    text: "Miami (Ohio) men's basketball stuns defending national champion Marquette 84–81 in overtime in the NCAA Tournament.",
  },
  {
    date: "1987",
    text: "Eastern Michigan football, a 17-point underdog, beats San Jose State 30–27 in the California Bowl on a late touchdown pass.",
  },
  {
    date: "1990",
    text: "Ball State men's basketball reaches the Sweet 16, losing 69–67 to UNLV — the eventual national champion's closest game of the tournament.",
  },
  {
    date: "1999",
    text: "Marshall football finishes 13–0, wins the MAC title 34–30 over Western Michigan, and ends ranked No. 10 in the nation.",
  },
  {
    date: "1999",
    text: "Miami (Ohio) men's basketball reaches the Sweet 16 behind Wally Szczerbiak, who scores 43 points to beat Washington and 24 more to upset No. 2 seed Utah.",
  },
  {
    date: "2002",
    text: "Kent State men's basketball, a No. 10 seed, reaches the Elite Eight — beating Oklahoma State, Alabama, and Pittsburgh in overtime before losing to Indiana.",
  },
  {
    date: "Aug–Sept 2003",
    text: "MAC football beats four ranked teams: Northern Illinois over No. 15 Maryland 20–13 in overtime, Bowling Green over No. 16 Purdue 27–26, Marshall over No. 6 Kansas State 27–20, and Toledo over No. 9 Pittsburgh 35–31. Northern Illinois also beat Alabama 19–16 in Tuscaloosa.",
  },
  {
    date: "Dec 2003",
    text: "Miami (Ohio), led by quarterback Ben Roethlisberger, beats Louisville 49–28 in the GMAC Bowl after winning the MAC title 49–27 over Bowling Green.",
  },
  {
    date: "2007",
    text: "Bowling Green women's basketball reaches the Sweet 16 — the first MAC women's team to do it — beating No. 2 seed Vanderbilt 59–56.",
  },
  {
    date: "2008",
    text: "Toledo football beats Michigan 13–10 at Michigan Stadium — Michigan's first-ever loss to a MAC school. Toledo women's basketball has also beaten Michigan repeatedly, most recently in 2022 and 2023.",
  },
  {
    date: "2010",
    text: "Akron wins the NCAA men's soccer national championship, beating Michigan in the semifinal and Louisville 1–0 in the final while a MAC member.",
  },
  {
    date: "2011",
    text: "Toledo women's basketball wins the WNIT national postseason title, capped before a record crowd of 7,301 at Savage Arena.",
  },
  {
    date: "2012",
    text: "Ohio men's basketball reaches the Sweet 16 after upsetting Michigan 65–60, then loses to No. 1 seed North Carolina in overtime. The same spring, Kent State baseball reaches the College World Series.",
  },
  {
    date: "2013",
    text: "Northern Illinois plays in the Orange Bowl, and Jordan Lynch finishes third in Heisman voting.",
  },
  {
    date: "2016",
    text: "Western Michigan finishes 13–0 and plays in the Cotton Bowl.",
  },
  {
    date: "2018",
    text: "Buffalo men's basketball beats Arizona 89–68 in the NCAA Tournament.",
  },
  {
    date: "2018",
    text: "Two MAC women's teams reach the Sweet 16 in the same year: Central Michigan beats LSU and Ohio State, and Buffalo beats South Florida and Florida State. No MAC women's team has reached the Elite Eight.",
  },
  {
    date: "2021",
    text: "Ohio men's basketball, a No. 13 seed, beats defending national champion Virginia 62–58 in the NCAA Tournament.",
  },
  {
    date: "2023",
    text: "Toledo women's basketball, a No. 12 seed, upsets Iowa State 80–73 in the NCAA Tournament. In football, the MAC wins the Bowl Challenge Cup outright for the first time.",
  },
  {
    date: "April 5, 2025",
    text: "Buffalo wins the WNIT, beating Troy 88–84 at Alumni Arena. It is the program's first WNIT title and its 30th win of the season.",
  },
  {
    date: "April 12, 2025",
    text: "Western Michigan wins the NCAA men's hockey championship, 6–2 over Boston University — the program's first national title. The MAC does not sponsor hockey.",
  },
  {
    date: "April 2026",
    text: "Kent State wins its 27th straight MAC women's golf championship. Veronika Kedronová takes medalist at 203.",
  },
  {
    date: "May 2026",
    text: "UMass wins the first MAC women's rowing championship at Ford Lake in Ypsilanti, Michigan, taking all five races with 36 team points. The Minutewomen earn the MAC's first automatic NCAA rowing bid.",
  },
  {
    date: "Oct 2026",
    text: "Toledo women's cross country wins its sixth straight MAC title, a conference record, with 25 points.",
  },
  {
    date: "Nov 2026",
    text: "Miami (Ohio) beats UMass 2–1 in overtime for its ninth straight MAC field hockey tournament title.",
  },
  {
    date: "Dec 2026",
    text: "Toledo beats Buffalo 17–16 at Ford Field for its 13th MAC football championship.",
  },
];

interface SportStory {
  /** Sport id, matches macSports.ts where possible */
  id: string;
  name: string;
  started: string;
  powers: string;
  moments: string[];
  former?: boolean;
  note?: string;
  coverage?: string;
}

const sportStories: SportStory[] = [
  {
    id: "football",
    name: "Football",
    started: "First MAC season 1947 — Cincinnati won the first title.",
    powers: "Miami (Ohio) leads with a MAC-record 17 titles; Toledo has 13.",
    moments: [
      "1947: Cincinnati beats Virginia Tech 18–6 in the Sun Bowl — the MAC's first bowl win.",
      "1969–1971: Toledo wins 35 straight games and three straight MAC titles under Frank Lauterbur, then John Murphy. The streak is one of the longest in college football history.",
      "1987: Eastern Michigan, a 17-point underdog, beats San Jose State 30–27 in the California Bowl.",
      "1999: Marshall, still a MAC school then, finishes 13–0, wins the MAC title, and ends ranked No. 10 in the nation.",
      "2003: Miami (Ohio), led by Ben Roethlisberger, wins the MAC title 49–27 over Bowling Green and the GMAC Bowl 49–28 over Louisville.",
      "2003: MAC teams beat four ranked opponents — Northern Illinois over No. 15 Maryland (20–13, OT), Bowling Green over No. 16 Purdue (27–26), Marshall over No. 6 Kansas State (27–20), and Toledo over No. 9 Pittsburgh (35–31). Northern Illinois also beat Alabama 19–16.",
      "2008: Toledo beats Michigan 13–10 at Michigan Stadium — Michigan's first-ever loss to a MAC school.",
      "2013: Northern Illinois plays in the Orange Bowl. Jordan Lynch finishes third in Heisman voting — the best ever by a MAC player.",
      "2016: Western Michigan goes 13–0, wins the MAC, and plays in the Cotton Bowl — the league's first New Year's Six game.",
      "2026: Toledo beats Buffalo 17–16 at Ford Field for its 13th MAC title. Connor Walendzak scores the winning touchdown with 2:51 left.",
    ],
  },
  {
    id: "mbball",
    name: "Men's Basketball",
    started: "The league's first sport — played from 1946. Butler and Cincinnati shared the first title in 1946–47.",
    powers: "Miami (Ohio) is the winningest program. Akron won three straight tournament titles in 2024, 2025, and 2026.",
    moments: [
      "1964: Ohio reaches the Elite Eight — beating Louisville in overtime and No. 4 Kentucky 85–69 before losing to Michigan. Kent State matched it in 2002, so the two share the league's deepest men's run.",
      "1978: Miami (Ohio) stuns defending national champion Marquette 84–81 in overtime.",
      "1990: Ball State reaches the Sweet 16 and loses 69–67 to UNLV, the eventual champion's closest tournament game.",
      "1999: Miami (Ohio), led by Wally Szczerbiak (43 points vs. Washington), reaches the Sweet 16.",
      "2002: Kent State, a No. 10 seed, beats Oklahoma State, Alabama, and Pittsburgh in overtime to reach the Elite Eight — one win from the Final Four.",
      "2012: Ohio, a No. 13 seed, upsets No. 4 Michigan 65–60 and reaches the Sweet 16.",
      "2018: Buffalo beats Arizona 89–68 in the NCAA Tournament — one of the league's famous first-round wins.",
      "2021: Ohio, a No. 13 seed, beats defending national champion Virginia 62–58.",
      "2026: Akron beats Toledo 79–76 for its third straight MAC tournament title. Shammah Scott hits the winning three with six seconds left.",
    ],
  },
  {
    id: "wbball",
    name: "Women's Basketball",
    started: "Women's sports joined the MAC in 1980. Miami won the first tournament in 1982, beating Northern Illinois 58–56.",
    powers: "Bowling Green has won 11 MAC tournament titles, the most in the league. Toledo is close behind with 9.",
    moments: [
      "1987–1990: Bowling Green wins four straight MAC tournament titles, part of its league-record 11.",
      "2007: Bowling Green becomes the first MAC women's team to reach the NCAA Sweet 16, beating No. 2 seed Vanderbilt 59–56 along the way.",
      "2011: Toledo wins the WNIT national postseason championship.",
      "2025: Buffalo wins the WNIT, beating Troy 88–84 at Alumni Arena — the program's first WNIT title and its 30th win of the season.",
      "2018: Central Michigan and Buffalo both reach the Sweet 16 — Central Michigan beats LSU and Ohio State, Buffalo beats South Florida and Florida State. Three MAC women's teams have now reached the Sweet 16; none has reached the Elite Eight.",
      "2023: Toledo, a No. 12 seed, upsets Iowa State 80–73 in the NCAA Tournament.",
      "2026: Miami (Ohio) beats Toledo 68–58 for its first MAC tournament title since 2008. Amber Tretter has 23 points and 10 rebounds.",
    ],
  },
  {
    id: "baseball",
    name: "Baseball",
    started: "First MAC champion in 1947 — Ohio.",
    powers: "Kent State has won the most MAC tournament titles (12). Ohio has the most regular-season titles (15).",
    moments: [
      "1955: Western Michigan reaches the College World Series final.",
      "1970: Ohio, led by Mike Schmidt, reaches the College World Series and beats USC 4–1.",
      "1976: Eastern Michigan reaches the College World Series final.",
      "2012: Kent State beats Oregon to reach the College World Series — the first MAC team there in four decades — then beats No. 1 Florida 5–4 in Omaha.",
      "2019: Central Michigan wins 19 straight games and beats Miami (Fla.) 6–5 in an NCAA regional.",
      "2026: Northern Illinois beats Toledo 5–1 for its first MAC baseball tournament title, in its final MAC season.",
    ],
  },
  {
    id: "softball",
    name: "Softball",
    started: "The MAC began sponsoring softball in 1982. Central Michigan won the first tournament that year.",
    powers: "Central Michigan is the historic power with a league-record 10 tournament titles. Miami (Ohio) won four straight titles from 2022 to 2025; Akron won its first in 2026.",
    moments: [
      "1987: Central Michigan reaches the Women's College World Series and finishes fifth in the nation.",
      "2026: Akron beats Western Michigan 3–1 for its first MAC tournament title.",
    ],
  },
  {
    id: "wvball",
    name: "Volleyball",
    started: "First MAC tournament in 1980 — Miami (Ohio) beat Central Michigan 3–2.",
    powers: "Ohio leads with 9 tournament titles. Ball State and Western Michigan have 8 each; Miami (Ohio) has 7.",
    moments: [
      "1983–1986: Western Michigan wins four straight MAC titles and 72 straight MAC matches. Its 99-match home win streak is third-best in NCAA history.",
      "1983: Western Michigan goes 32–1 and reaches an NCAA regional final.",
      "2023–2024: Western Michigan wins back-to-back MAC tournament titles.",
      "2026: Bowling Green sweeps Toledo 3–0 for its first MAC tournament title since 2022.",
    ],
  },
  {
    id: "wsoc",
    name: "Women's Soccer",
    started: "First MAC season in 1997 — Northern Illinois won the first regular-season and tournament titles.",
    powers: "Bowling Green holds the league record with 6 tournament titles, including four straight from 2018 to 2021. Western Michigan has won three straight regular-season and tournament doubles, 2024 to 2026.",
    moments: [
      "2013: Miami (Ohio) wins a MAC game in the NCAA Tournament, beating Tennessee.",
      "2018–2021: Bowling Green wins four straight MAC tournament titles.",
      "2023: Ohio, a No. 6 seed, wins its first MAC title and first NCAA bid.",
      "2026: Western Michigan beats UMass 2–0 for its third straight MAC tournament title and fourth straight regular-season title.",
    ],
  },
  {
    id: "fhockey",
    name: "Field Hockey",
    started: "League play began in 1981. The first MAC tournament was in 1983, won by Ball State.",
    powers: "Miami (Ohio) is the modern dynasty — nine straight MAC tournament titles from 2018 to 2026. UMass won the 2026 regular-season title. Kent State and Ball State were the early powers.",
    moments: [
      "1983–1986 and into the 1990s: Ball State dominates the early league with title after title.",
      "2013: Miami (Ohio) makes its first NCAA Tournament appearance.",
      "2025: Miami (Ohio) reaches its first Elite Eight, winning 2–1 at No. 4 Virginia.",
      "2026: Miami beats UMass 2–1 in overtime for its ninth straight MAC tournament title. Justina Intzes scores the winner at 64:22.",
    ],
  },
  {
    id: "wrestling",
    name: "Wrestling",
    started: "MAC wrestling championships began in 1952.",
    powers: "Central Michigan has won the most MAC team titles. Kent State won six straight from 1977 to 1982. Missouri, a MAC affiliate, won nine straight team titles from 2013 to 2021.",
    moments: [
      "1999: Casey Cunningham (Central Michigan) wins an NCAA title at 157 pounds.",
      "2008: Central Michigan finishes seventh at the NCAA Championships — the MAC's best team finish in decades.",
      "2011: Dustin Kilgore (Kent State) pins Oklahoma State's Clayton Foster to win the NCAA title at 197.",
      "2014–2017: Missouri's J'den Cox wins three NCAA titles at 197 — the MAC's first three-time NCAA champion.",
      "2026: Rider wins its first MAC championship with 102 points, edging Lock Haven by two.",
    ],
  },
  {
    id: "gym",
    name: "Gymnastics",
    started: "First sponsored by the MAC in 1981 — host Kent State won the first championship.",
    powers: "Central Michigan has won a league-best 20 MAC titles, including titles in 2022, 2023, 2025, and 2026. Kent State is next with 12.",
    moments: [
      "1999: Bowling Green's Marny Oestreng wins the NCAA floor exercise title (9.925) as a freshman.",
      "2019: Northern Illinois wins its first MAC championship at home.",
      "2026: Central Michigan wins its second straight MAC title and 20th overall. Luciana Alvarado-Reid wins the all-around.",
    ],
  },
  {
    id: "wlax",
    name: "Women's Lacrosse",
    started: "Sponsorship began in 2020–21. Robert Morris was the first champion in 2021; Central Michigan won the first tournament in 2022.",
    powers: "Robert Morris has been the most consistent program, reaching the first four title games. Akron won its first title in 2025, and UMass won in 2026.",
    moments: [
      "2022: Central Michigan wins the first MAC tournament, 20–10 over Robert Morris.",
      "2024: Robert Morris wins the tournament 14–10 over Detroit Mercy.",
      "2025: Akron wins its first MAC title in overtime, 11–10 at Robert Morris.",
      "2026: UMass beats Akron 15–3 for its first MAC tournament title, after going 7–0 in league play.",
    ],
  },
  {
    id: "mten",
    name: "Men's Tennis",
    started: "MAC records begin in 1947 — Cincinnati was the first champion.",
    powers: "Western Michigan and Ball State are the league's leading championship programs, with Miami (Ohio) close behind.",
    moments: [
      "1957–1963: Western Michigan wins seven straight MAC titles.",
      "1984–1993: Ball State wins 10 straight MAC titles.",
      "2026: Buffalo beats Northern Illinois 4–0 for its second straight MAC tournament title and fourth overall. The Bulls also win the regular season.",
    ],
  },
  {
    id: "wten",
    name: "Women's Tennis",
    started: "Regular-season records begin in 1981 — Miami (Ohio) was the first champion. Western Michigan won the first automatic NCAA bid in 1999.",
    powers: "Miami (Ohio) and Western Michigan lead the league historically.",
    moments: [
      "1981–1989: Miami (Ohio) wins nine straight regular-season titles.",
      "1999–2000: Western Michigan wins the first two automatic NCAA bids the MAC awarded in the sport.",
      "2026: Toledo beats Miami (Ohio) 4–2 for its second MAC tournament title, after winning its first in 2024.",
    ],
  },
  {
    id: "mgolf",
    name: "Men's Golf",
    started: "The MAC championship began in 1947 — Wayne State won the first event.",
    powers: "Kent State is the clear power, with 29 MAC titles and 19 NCAA Championship appearances.",
    moments: [
      "2008: Kent State finishes sixth at the NCAA Championship.",
      "2024: Ball State wins its first MAC title since 1986.",
      "2026: Miami (Ohio) wins its first MAC title since 2015 with a score of 880. Liam Nelson takes medalist at 217.",
    ],
  },
  {
    id: "wgolf",
    name: "Women's Golf",
    started: "The MAC championship began in 1999 — Kent State won the first event.",
    powers: "Kent State has won every MAC women's golf championship from 1999 through 2026 — a run of 27 straight titles.",
    moments: [
      "1999–2026: Kent State's run of 27 straight MAC titles.",
      "2026: Kent State shoots 831 (−9) at Firestone to win its 27th straight title. Veronika Kedronová takes medalist at 203 (−7).",
      "Kent State played at the NCAA Championship in 2001, 2003, 2006, and 2010.",
    ],
  },
  {
    id: "rowing",
    name: "Women's Rowing",
    started: "The MAC began sponsoring women's rowing in 2025–26. Six schools compete through 2026–27: full members UMass, Eastern Michigan, and Toledo, plus affiliate members Delaware, High Point, and Temple. Sacramento State joins as an affiliate member in 2027–28.",
    powers: "UMass won the inaugural MAC championship in 2026, taking all five races with 36 team points. Delaware was second (27) and Temple third (26).",
    moments: [
      "May 16, 2026: UMass wins the first MAC women's rowing championship at Ford Lake in Ypsilanti, Michigan, winning all five races. The Minutewomen earn the MAC's first automatic bid to the NCAA Division I Women's Rowing Championship.",
      "2027–28: Sacramento State joins MAC rowing as an affiliate member.",
    ],
  },
  {
    id: "wswim",
    name: "Women's Swimming & Diving",
    started: "Women's swimming began in 1981 — Bowling Green won the first title.",
    powers: "Akron has won 12 MAC titles since 2014, including five straight from 2022 to 2026. Miami (Ohio), Ohio, and Bowling Green also lead the early history.",
    moments: [
      "2021: Buffalo's first women's title ends Akron's seven-year streak.",
      "2023: Akron swimmers qualify for the NCAA Championships.",
      "2026: Akron wins its fifth straight MAC title — its 12th in 13 years.",
    ],
  },
  {
    id: "xc",
    name: "Cross Country",
    started: "The men's championship began in 1946 — Wayne State won the first meet. The women's began in 1981, won by Bowling Green.",
    powers: "Men: Eastern Michigan and Miami (Ohio). Women: Ohio, Toledo, and Bowling Green.",
    moments: [
      "1949–1956: Miami (Ohio) men win eight straight team titles.",
      "1987–1992: Ohio women win six straight titles.",
      "2010–2017: Eastern Michigan men win eight straight titles, including a perfect 15-point meet in 2016.",
      "2016: Eastern Michigan women finish ninth at the NCAA Championships.",
      "2001: Eastern Michigan's Boaz Cheboiywo wins the individual NCAA cross country title.",
      "2021–2026: Toledo women win six straight MAC titles — a conference record.",
      "2024–2026: Toledo men win three straight MAC titles.",
      "2026: Toledo women score 25 points, one point from the meet record. Akron's Mercy Jebitok wins the individual title.",
    ],
  },
  {
    id: "track",
    name: "Track & Field",
    started: "Men's outdoor records begin in 1947. Eastern Michigan won its first women's outdoor title in 1982.",
    powers: "Eastern Michigan leads the league for both men and women, with Akron and Kent State close behind in recent years.",
    moments: [
      "1964: Miami (Ohio)'s Bob Schul wins Olympic gold in the 5,000 meters in Tokyo — he is still the only American to win that event.",
      "1964: Eastern Michigan's Hayes Jones wins Olympic gold in the 110-meter hurdles.",
      "1976: Eastern Michigan's Hasely Crawford wins Olympic gold in the 100 meters.",
      "1985: Eastern Michigan's Earl Jones wins NCAA titles in the 800 meters indoors and outdoors.",
      "2000: Christi Smith (Akron) wins the NCAA heptathlon title.",
      "2002–2005: Eastern Michigan's Boaz Cheboiywo wins the 10,000 meters (2002), Jordan Desilets wins the steeplechase (2004), and Lela Nelson wins the heptathlon (2005).",
      "2008: Akron wins its first men's MAC outdoor title by one point and sweeps the men's and women's championships.",
      "2009–2014: Stevi Large (Akron, hammer, 2009), Annika Roloff (Akron, pole vault, 2014), and Matthias Tayala (Kent State, hammer, 2014) win NCAA titles.",
      "2014–2015: Akron's Shawn Barber wins three NCAA pole vault titles — 2014 indoor, 2015 indoor, and 2015 outdoor.",
      "2015–2017: Jonathan Jones (Buffalo, shot put, 2015), Clayton Murphy (Akron, 800 indoors and 1,500 outdoors, 2016), Danniel Thomas (Kent State, shot put, 2017), and Matt Ludwig (Akron, pole vault, 2017) win NCAA titles.",
      "2026: Akron wins the men's indoor title and Kent State wins the women's indoor title. Akron sweeps the outdoor titles, with the men winning their fourth straight.",
    ],
  },
  {
    id: "msoccer",
    name: "Men's Soccer",
    started: "The MAC began sponsoring men's soccer in 1993 — Akron won the first regular-season title. The first tournament was in 1994, won by Miami (Ohio).",
    powers: "Akron is the historic power with 21 regular-season titles and 15 tournament titles. Kentucky, Bowling Green, Northern Illinois, and Western Michigan also won titles.",
    former: true,
    note: "The MAC sponsored men's soccer through the 2022 season. Four full members still play the sport in other leagues. See Beyond the MAC under More for their current conferences.",
    coverage: "No 2026 MAC result — the MAC no longer sponsors this sport.",
    moments: [
      "2009: Akron is the NCAA runner-up.",
      "2010: Akron wins the NCAA men's soccer national championship, beating Louisville 1–0 in the final while a MAC member.",
      "2022: Western Michigan wins the last MAC men's soccer tournament title; Akron takes the final regular-season title.",
    ],
  },
  {
    id: "mswim",
    name: "Men's Swimming & Diving",
    started: "The men's championship dates back to 1957.",
    powers: "Eastern Michigan is the historic power. Ball State, Miami (Ohio) and Massachusetts now compete in the Missouri Valley Conference.",
    former: true,
    note: "The MAC no longer sponsors men's swimming and diving. See Beyond the MAC under More for the teams' current leagues.",
    coverage: "No 2026 MAC result — the MAC no longer sponsors this sport.",
    moments: [
      "1988–1996: Eastern Michigan wins eight straight MAC titles. Its 2003 team won the school's 23rd conference title.",
    ],
  },
];

function SportCard({ sport, open, onToggle }: { sport: SportStory; open: boolean; onToggle: () => void }) {
  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 p-3.5 text-left"
      >
        <span className="text-2xl leading-none shrink-0" aria-hidden="true">
          {sportIcons[sport.id] ?? "🏆"}
        </span>
        <span className="flex-1 min-w-0 font-semibold text-sm" style={{ color: MAC_NAVY }}>
          {sport.name}
        </span>
        {sport.former && (
          <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
            Former
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="px-3.5 pb-3.5 pt-1 border-t border-gray-100">
          {sport.note && (
            <p className="text-sm text-gray-700 leading-relaxed mb-2 rounded-md border border-gray-200 bg-gray-50 p-2.5">
              {sport.note}
            </p>
          )}
          <p className="text-sm text-gray-700 leading-relaxed mb-2">
            <strong style={{ color: MAC_NAVY }}>How it started: </strong>
            {sport.started}
          </p>
          <p className="text-sm text-gray-700 leading-relaxed mb-3">
            <strong style={{ color: MAC_NAVY }}>Historic powers: </strong>
            {sport.powers}
          </p>
          <ul className="space-y-1.5">
            {sport.moments.map((moment) => (
              <li key={moment} className="text-sm text-gray-700 leading-relaxed flex gap-2">
                <span className="shrink-0 mt-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: MAC_GREEN }} />
                <span>{moment}</span>
              </li>
            ))}
          </ul>
          {sport.coverage && (
            <p className="mt-2 text-xs font-medium text-gray-500">{sport.coverage}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The sport-by-sport championship section, shared with Championship History. */
export function SportStories() {
  const [openSport, setOpenSport] = useState<string | null>(null);
  return (
    <>
      <h2 id="championships" className="font-semibold text-lg mb-1 flex items-center gap-2" style={{ color: MAC_NAVY }}>
        <Trophy className="h-5 w-5" style={{ color: MAC_GREEN }} /> Every sport, every era
      </h2>
      <p className="text-sm text-muted-foreground mb-3 leading-relaxed">
        Tap a sport to see how it started, which schools have owned it, and the moments fans still talk about.
      </p>
      <div className="grid gap-2.5 mb-8 sm:grid-cols-2">
        {sportStories
          .filter((sport) => !sport.former)
          .map((sport) => (
            <SportCard
              key={sport.id}
              sport={sport}
              open={openSport === sport.id}
              onToggle={() => setOpenSport(openSport === sport.id ? "" : sport.id)}
            />
          ))}
      </div>
      <h3 className="font-semibold text-base mb-1 flex items-center gap-2" style={{ color: MAC_NAVY }}>
        Former MAC sports
      </h3>
      <p className="text-sm text-muted-foreground mb-3 leading-relaxed">
        Sports the MAC sponsored in the past. Their championship history stays here for the record.
      </p>
      <div className="grid gap-2.5 mb-8 sm:grid-cols-2">
        {sportStories
          .filter((sport) => sport.former)
          .map((sport) => (
            <SportCard
              key={sport.id}
              sport={sport}
              open={openSport === sport.id}
              onToggle={() => setOpenSport(openSport === sport.id ? "" : sport.id)}
            />
          ))}
      </div>
    </>
  );
}

export default function ConferenceHistoryPage() {
  const search = useSearch();
  const section = new URLSearchParams(search).get("section");

  // Links from MAC Legacy open a specific part of this page. The old
  // Championship Archives link now opens the dedicated Championship History page.
  useEffect(() => {
    if (!section || section === "championships") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(section)?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [section]);

  if (section === "championships") {
    return <Redirect to="/championship-history" replace />;
  }

  return (
    <div className="pb-6">
      <PageHero
        kicker="MAC legacy"
        title="Conference History"
        watermark="HISTORY"
      />
      <div className="p-4">

      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-4 mb-4">
        <h2 className="font-semibold text-base mb-2 flex items-center gap-2" style={{ color: MAC_NAVY }}>
          <MapPin className="h-4 w-4" style={{ color: MAC_GREEN }} /> Where the league has lived
        </h2>
        <p className="text-sm text-gray-700 leading-relaxed">
          The MAC office started in <strong>Columbus, Ohio</strong>, stayed there for about 20 years, and moved to{" "}
          <strong>Toledo</strong> in 1984. It has been in <strong>Cleveland</strong> since July 1999. The league takes its
          name from its home region in the middle of the country — the Mid-American Conference.
        </p>
      </div>

      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-4 mb-4">
        <h2 className="font-semibold text-base mb-2 flex items-center gap-2" style={{ color: MAC_NAVY }}>
          <Landmark className="h-4 w-4" style={{ color: MAC_GREEN }} /> On the national stage
        </h2>
        <p className="text-sm text-gray-700 leading-relaxed">
          The MAC has brought NCAA championships to Cleveland. The city hosted the 2015 NCAA Division I Men's
          Basketball Midwest Regional and the 2018 NCAA Wrestling Championships, where the wrestling event set NCAA
          three-day and single-session attendance records. Rocket Mortgage FieldHouse also hosted the 2024 Women's
          Final Four, the 2025 NCAA Men's Basketball first and second rounds, and the 2026 NCAA Wrestling
          Championships. The conference was chosen to host the 2026 NCAA Women's Bowling Championship after hosting
          it in 2012, 2014, and 2019.
        </p>
      </div>

      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-4 mb-6">
        <h2 className="font-semibold text-base mb-2 flex items-center gap-2" style={{ color: MAC_NAVY }}>
          <Users className="h-4 w-4" style={{ color: MAC_GREEN }} /> Leadership and programs
        </h2>
        <p className="text-sm text-gray-700 leading-relaxed">
          Dr. Jon A. Steinbrecher became the MAC's eighth commissioner in March 2009. The conference runs a league-wide
          mental health program with a bi-annual summit and a mental health awareness week on each campus, a diversity
          and inclusion program that supports minority candidates for coaching and administrative roles, and the MAC
          Academic Consortium for faculty and staff across member schools.
        </p>
      </div>

      <SportStories />

      <h2 className="font-semibold text-lg mb-3 flex items-center gap-2" style={{ color: MAC_NAVY }}>
        <TrendingUp className="h-5 w-5" style={{ color: MAC_GREEN }} /> Year by year
      </h2>
      <ol className="space-y-4 mb-8">
        {eras.map((era) => (
          <li key={era.year} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold text-white"
                style={{ backgroundColor: MAC_GREEN }}
              >
                {era.year}
              </span>
              <span className="w-px flex-1 bg-gray-200 mt-1" />
            </div>
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3.5 mb-1 flex-1">
              <h3 className="font-semibold text-sm mb-1" style={{ color: MAC_NAVY }}>{era.title}</h3>
              <p className="text-sm text-gray-700 leading-relaxed">{era.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 id="moments" className="font-semibold text-lg mb-3 flex items-center gap-2" style={{ color: MAC_NAVY }}>
        <Sparkles className="h-5 w-5" style={{ color: MAC_GREEN }} /> Moments fans remember
      </h2>
      <div className="bg-white rounded-lg shadow-md border border-gray-200 divide-y divide-gray-100 mb-6">
        {moments.map((moment, index) => (
          <div key={`${moment.date}-${index}`} className="p-3.5 flex gap-3">
            <span className="shrink-0 text-xs font-bold w-24 pt-0.5" style={{ color: MAC_GREEN_DARK }}>
              {moment.date}
            </span>
            <p className="text-sm text-gray-700 leading-relaxed">{moment.text}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-4 flex gap-3">
        <Sparkles className="h-5 w-5 shrink-0 mt-0.5" style={{ color: MAC_GREEN }} />
        <div className="space-y-2 text-sm text-gray-700 leading-relaxed">
          <p>
            The MAC has never had a Heisman Trophy winner, but Jordan Lynch's third-place finish in 2013 is the best ever by a
            MAC player.
          </p>
          <p>The league's football championship game has been played in Detroit since 2004.</p>
          <p>The men's basketball tournament has been played in Cleveland since 2000.</p>
          <p>
            No MAC school has won a team national title in football, basketball, baseball, softball, or volleyball — the
            league's story is famous runs, dynasties, and upsets.
          </p>
        </div>
      </div>

      <p className="text-xs text-muted-foreground mt-6 leading-relaxed">
        Last updated December 2026. All 19 current sports have a verified 2026 result. Men's soccer and men's swimming and diving have no 2026 MAC result because the MAC no longer sponsors them. Sources: the MAC's own history pages and record books at getsomemaction.com, MAC releases, and school athletics sites.
      </p>
      </div>
    </div>
  );
}
