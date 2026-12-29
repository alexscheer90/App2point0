# National media news

The News page has a separate **National Media** feed for national outlets that
write about the MAC. It is not part of the school news list or All News. The
reader picks "National Media" in the News dropdown
(`/api/news?schoolId=national`).

## Outlets

The outlets are listed in `shared/nationalNews.ts`:

| Outlet | How the server reads it |
| --- | --- |
| ESPN | Google News search (ESPN blocks direct server reads with 403) |
| AP News | Google News search |
| CBS Sports | Direct RSS: college football and college basketball |
| Yahoo Sports | Direct RSS: college football |
| Athlon Sports | Direct RSS: all sports |
| FootballScoop | Direct RSS and Google News (coaching hires and staff changes) |
| 247Sports | Google News (coaching hires, recruiting and transfers) |
| On3 | Google News (coaching hires, recruiting and transfers) |

The server reads three fixed Google News searches and the outlet RSS feeds. It
never takes a feed address or a search from a request. Stories from Google
News keep only these listed outlets; school sites, local newspapers, the MAC
site and other outlets are dropped. The third search looks for coaching hires,
staff changes, transfers and recruiting at MAC schools, because general sports
searches often miss those stories (for example, Toledo hiring an offensive
coordinator).

## Keyword filter

Every story must match a MAC keyword in its title (and, for outlet RSS
stories, its summary). The rules live in `matchMacStory()` in
`shared/nationalNews.ts`:

- Conference words: "Mid-American Conference", "Mid-American", "MACtion",
  "All-MAC", "MAC football", "MAC basketball", "MAC championship",
  "MAC tournament", "MAC media day" and similar phrases. "MAC" alone is not
  used, because other leagues and brands use it.
- School names: Akron, Ball State, Bowling Green, Buffalo, Central Michigan,
  Eastern Michigan, Kent State, Miami (OH), Ohio University, Toledo, UMass,
  Western Michigan. Unique nicknames (Zips, Chippewas, Golden Flashes,
  RedHawks, Minutemen) also match.
- Short place names ("Buffalo", "Toledo", "Bowling Green") count only when the
  same story has a sport word such as football, basketball, coach, coordinator,
  hire or MAC. "Buffalo Bills", "Buffalo Sabres" and "Toledo Blade" never
  match.
- When a story names one school, the card uses that school's logo and the
  story follows that school in the following filter. Conference-only stories
  use the id `national`.
- Stories older than `NATIONAL_NEWS_MAX_AGE_DAYS` (60 days) are left out.
  Google News sometimes re-lists old ESPN score pages with today's date, so a
  score page whose title names a season older than last year is also dropped.

A story that names two schools gets the first school it matches. The sport is
also set (Football, Basketball, Baseball and so on) when the story says it.

## Display

- National cards show the outlet name and outlet initials. The source line
  reads the outlet name, not a school name.
- Every national item has `external: true`. The story dialog shows a button
  to read the full story on the outlet's site. The in-app article reader only
  reads MAC school sites and By The Belt, so it is not used here. Google News
  links redirect to the outlet's article in the browser.
- National stories stay out of school feeds and All News.

## Cache, status and tests

The feed is cached for 10 minutes, saved as the `news:national` snapshot, and
keeps the last good list if the outlets fail. A full outage returns the same
503 answer as the school news feed. `scripts/verify-national-news.ts` checks
the keyword filter (kept and dropped stories, short place names, outlet
allowlist), RSS parsing, Google News parsing, repeat removal, a failing
outlet, and the `fetchNews("national")` route. It needs no external network.
