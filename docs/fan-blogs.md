# Fan blogs and podcasts (MACtion Media)

MACtion Media shows fan-made and school-made content from outside sites. It
has two sections: **Fan Media** (Fan Blogs at `/blogs` and Fan Podcasts at
`/podcasts?group=fan`) and **School Media** (School Podcasts at
`/podcasts?group=school`). Fan shows and school shows are never mixed in one
list. The Podcasts page (`/podcasts`) shows the two lists in ABC order, one
after the other.

## Fan blogs

### Sources

Only real blogs with public RSS feeds are listed in
`shared/fanBlogs.ts`:

| Blog | Platform | Feed | School |
| --- | --- | --- | --- |
| Ball State of the Union | Substack | `ballstateoftheunion.substack.com/feed` | Ball State |
| BG Football Talk | Medium | `medium.com/feed/@bgfootballtalk` | Bowling Green |

There is no placeholder or starter blog. To add a blog, add its public feed
address, post link hosts and image hosts to `FAN_BLOG_SOURCE_CONFIGS`.

A live check on January 1, 2027 found both feeds answering HTTP 200 but
currently dormant: the latest Ball State of the Union post was September 29,
2026 and the latest BG Football Talk post was November 19, 2026. The blog
cards show the latest post date, and a source with no new post for more than
60 days is marked **No new posts since `<date>`** so readers know it is
outdated rather than broken.

### How posts are read

- The server reads only the public RSS feed each blog publishes. It does not
  scrape article pages, sign in, or bypass a paywall.
- The feed's HTML is turned into simple blocks: paragraphs, headings, lists,
  quotes and images. Scripts, forms, buttons, iframes and subscription or
  promo text are removed.
- The in-app reader shows a preview, not a full copy of the post. The preview
  stops at about 1,200 words and every post shows the author, the source, the
  publish time and a **Read on `<platform>`** button that opens the original
  post. The author comes from `dc:creator`, `author` or `itunes:author` when
  present, and falls back to the blog name.
- Posts are sorted by publication date and only the newest six per blog are
  listed. The shared post page has a share button for the in-app
  `/blogs/<source>/<slug>` link.
- Images must use HTTPS and come from the source's allowed image hosts
  (`imageHosts`). Other images are dropped. Substack CDN images and Medium
  images are allowed; tracking pixels such as Medium's `/_/` paths are
  dropped.
- Post links must use HTTPS and come from the source's allowed article hosts.
  Tracking query parameters are removed. The full original address is kept
  with each saved post.

### Permissions and attribution

- Each blog publishes its RSS feed so others can read its posts. The app uses
  only that feed: the text, images and link the blog itself puts in the feed.
- Copyright in each post and its images stays with the blog and its author.
  Every card and reader page names the blog and links to the original post.
  The app does not claim the content as its own.
- Posts from the feed are shown as a short preview with a link to the
  original. The full story opens on the blog's own site.
- If an author asks for a post or blog to be removed, the blog can be removed
  from `FAN_BLOG_SOURCE_CONFIGS` and its saved posts deleted from the
  `fan_blog_posts` table. Removal requests go to the support address.
- This note describes how the app handles content. It is not legal advice;
  check each blog's own terms before a store release.

### Source status and stale data

`GET /api/fan-blogs` returns one status for each blog in `sourceStatus`:

- `live` — the post list came from a fresh feed read. `lastSuccessAt` is the
  read time.
- `stale` — saved posts are shown while the feed is being checked or after a
  failed refresh. The app names the blog that failed and shows when it last
  updated.
- `unavailable` — the feed did not answer and no saved posts exist. The blog
  is named in `unavailableSources` too.

The older feed fields (`sources`, `posts`, `stale`, `unavailableSources`)
stay the same. `sourceStatus` is added beside them. A blog's cached posts are
kept for 10 minutes before the next feed read. When the memory cache expires,
requests return the saved posts at once and refresh in the background. On a
cold start, saved posts from the archive appear first and the feed refreshes
in the background. A failed refresh waits 60 seconds before the next try and
keeps the last good posts. The `fan-blogs` background task forces a refresh
every 15 minutes.

On the page, a source with no posts and an unavailable feed says so in plain
language. When saved posts remain available, no technical error is shown; the
post dates and latest-post line identify old content.

### Saved posts and old links

When a feed loads, every post is saved in the `fan_blog_posts` table of the
durable SQLite store (`data/mobile-maction.sqlite`). Each row keeps the post
as it came from the feed, its original URL, the source and the saved time.

- `GET /api/fan-blogs/:sourceId/:slug` reads the live feed first. If the post
  has rotated out of the feed, or the feed is down, the route returns the
  saved copy with `archived: true`. The original URL is unchanged, so shared
  links keep working.
- The archive keeps the newest 200 posts per source, and any post from the
  last 12 months. Older rows are pruned when a feed loads.
- When the database is not available, a bounded in-memory archive (400
  posts) does the same job for the current run.

### Endpoints and tests

- `GET /api/fan-blogs` — sources, source status, latest post summaries, and
  the stale and unavailable lists.
- `GET /api/fan-blogs/:sourceId/:slug` — one post with its blocks, or 404.

`npx tsx scripts/verify-fan-blogs.ts` checks RSS parsing, block cleaning,
the preview limit, allowed image hosts, per-source status, archive fallback
with the database and with the memory fallback, cache-first cold starts, the
two API routes, and the podcast list data. `scripts/verify-news-experience.ts`
also checks the standard RSS author fallback. Both need no external network.

For the API route checks, the test starts the real server on port 3112 with a
temporary database. It uses a dev-only test setting,
`FAN_BLOG_TEST_FIXTURES`, that points to a JSON file mapping feed URLs to
sample RSS text. The setting is ignored when `NODE_ENV` is `production`.

## Podcasts

`client/src/data/macPodcasts.ts` lists real MAC podcasts in ABC order. Every
show has a `category`: `fan` for independent fan shows, or `school` for
official school, conference or campus media shows. The Podcasts page
(`/podcasts`) shows **Fan Podcasts** and **School Podcasts** as two separate
lists and marks ended shows as **Archived**. **The MAC Sports Connection
Podcast** ended in December 2025. It stays listed as a fan archive and keeps
its in-app archive page at `/podcast`.

All 16 external podcast links were checked on December 24, 2026 with a
browser user agent and redirects followed. Every link answered HTTP 200. The
Apple Podcasts link for This Week in Ball State Sports redirects to the same
show under its current name, **Ball State Sports Network**. The **Ball State
of the Union** fan podcast feed (`https://anchor.fm/s/ff2439e8/podcast/rss`)
was added on December 29, 2026 and answered HTTP 200 with 85 episodes.

Every listed show has an in-app page at `/podcasts/<id>` (the MAC Sports
Connection archive stays at `/podcast`). Each page reads the show's public RSS
feed and plays its episodes with the device audio player. The server only
fetches the eight feeds in `shared/podcasts.ts`; it never fetches a URL from
the request. `GET /api/podcasts/:id/feed` serves one show and the older
`GET /api/fetch-podcast-rss` route still serves the MAC Sports Connection feed.
Feeds are cached for 10 minutes; if a provider fails, the last saved copy is
served. The Ball State Sports Network feed carries many shows, so its page
keeps the episodes whose titles include **This Week in Ball State Sports**.
`scripts/verify-fan-blogs.ts` checks that every listed show has an allowed
feed and an in-app link.
