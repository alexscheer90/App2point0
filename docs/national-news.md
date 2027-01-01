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
| Athlon Sports | Direct RSS: all sports (uses the current `/.rss/feed/...xml` path; the old `/rss` path redirects there) |
| FootballScoop | Direct RSS and Google News (coaching hires and staff changes) |
| 247Sports | Google News (coaching hires, recruiting and transfers) |
| On3 | Google News (coaching hires, recruiting and transfers) |

The server reads fixed Google News searches and the outlet RSS feeds. It never
takes a feed address or a search from a request. Stories from Google News keep
only these listed outlets; school sites, local newspapers, the MAC site and
other outlets are dropped. The searches cover:

- every full MAC member: Akron, Ball State, Bowling Green, Buffalo, Central
  Michigan, Eastern Michigan, Kent State, UMass, Miami (OH), Ohio, Toledo and
  Western Michigan, plus football affiliate Sacramento State;
- coaching hires, staff changes, transfers and recruiting at those schools;
- non-revenue sports (field hockey, lacrosse, gymnastics, wrestling, tennis,
  cross country, track and field, golf, swimming and diving, rowing).

Ambiguous searches use the team name: "Buffalo Bulls", "Buffalo football",
"Buffalo basketball", "Ohio Bobcats" and "Ohio University" replace a bare
"Buffalo" or "Ohio" search.

## Keyword filter

Every story must match a MAC keyword in its title (and, for outlet RSS
stories, its summary). The rules live in `matchMacStory()` in
`shared/nationalNews.ts`:

- Conference words: "Mid-American Conference", "Mid-American", "MACtion",
  "All-MAC", "MAC football", "MAC basketball", "MAC field hockey",
  "MAC women's tennis" and similar phrases. "MAC" alone is not used, because
  other leagues and brands use it.
- School names: all 12 full members. Unique nicknames (Zips, Chippewas, Golden
  Flashes, RedHawks, Minutemen, Minutewomen) also match. "Ohio" also matches
  "Ohio Bobcats", "Ohio University" and "Ohio" plus a sport; "Ohio State" does
  not match.
- Short place names ("Buffalo", "Toledo", "Bowling Green") count only when the
  same story has a sport word such as football, basketball, coach, coordinator,
  hire or MAC. "Buffalo Bills", "Buffalo Sabres", "Toledo Blade" and
  "Bowling Green High School" never match. "UMass Lowell", "UMass Boston",
  "UMass Dartmouth" and the UMass medical school are separate universities and
  never match UMass Amherst.
- **Affiliates:** active MAC affiliates are recognised in the sport where they
  compete in the MAC, using `MAC_AFFILIATE_MEMBERSHIPS` and its dates:
  Sacramento State (football), field hockey affiliates (App State, Bellarmine,
  James Madison, Longwood; Delaware starts in 2027–28), wrestling affiliates
  (Bloomsburg, Clarion, Edinboro, George Mason, Lock Haven, Rider, SIU
  Edwardsville), women's lacrosse affiliates (Detroit Mercy, Robert Morris,
  Youngstown State), men's tennis affiliates (Drake, Omaha, UIC) and rowing
  affiliates (Delaware, High Point, Temple; Sacramento State starts in 2027).
  A story about an affiliate in a different sport (for example James Madison
  football) does not match. Men's and women's tennis share the label "Tennis",
  so a tennis affiliate needs the story to name the gender.
- When a story names one school, the card uses that school's id. Conference-only
  stories use the id `national`. Affiliate stories stay visible when a reader
  narrows the feed to followed schools, because affiliates cannot be chosen in
  the app.
- Stories older than `NATIONAL_NEWS_MAX_AGE_DAYS` (60 days) are left out.
  Google News sometimes re-lists old ESPN score pages with today's date, so a
  score page whose title names a season older than last year is also dropped.

A story that names two schools gets the first school it matches. The sport is
classified from the earliest sport word, with Field Hockey separate from the
unsupported sport "Hockey". Basketball, swimming and diving, tennis and golf
record the named gender when the story has one, and otherwise map to both the
men's and women's sport ids. Cross country maps to `xc`, track and field to
`track`, and the other MAC sports to their own ids.

## Display

- National cards show the outlet name and outlet initials. The source line
  reads the outlet name, not a school name. The original author is kept when
  the outlet feed supplies one (`dc:creator` or `author`); Google News items
  do not include an author.
- Every national item has `external: true`. The story dialog shows a button
  to read the full story on the outlet's site. The in-app article reader only
  reads MAC school sites and By The Belt, so it is not used here.
- The share button shares the original outlet article URL for national items.
  School and By The Belt items share `/news/article?url=...` instead of the old
  broken `/news/<id>` path.
- National stories stay out of school feeds and All News.

## Cache, status and tests

The feed is cached for 10 minutes, saved as the `news:national` snapshot, and
keeps the last good list if the outlets fail. A fresh cache is returned
without a network call. An expired cache or a saved snapshot from an earlier
run is returned at once while a refresh runs in the background, so a slow or
failed provider never blocks saved stories. A partial refresh (one or more
sources failing) merges fresh stories with the previous list so stories from
the failed sources stay visible. An empty refresh never overwrites saved
stories. A full outage returns the same 503 answer as the school news feed.

The stale flag stays true after a failed refresh until a later refresh works.
The `national-news` background task checks all providers every 15 minutes with
a forced refresh. Each outlet feed and Google News search has its own status
entry, so a failing CBS feed cannot hide a working Yahoo feed. The status
endpoint is `GET /api/national-news/providers`.

`scripts/verify-national-news.ts` checks the keyword filter (kept and dropped
stories, short place names, UMass Lowell exclusion, outlet allowlist),
affiliate recognition and membership dates, non-revenue and gender-specific
sport classification, RSS parsing with bylines, Google News parsing, repeat
removal, a failing outlet, partial and empty refresh preservation, and the
`fetchNews("national")` route. `scripts/verify-news-experience.ts` also checks
that a fresh national cache answers without provider calls. Both need no
external network.
