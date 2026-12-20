Mobile MACtion App quicksheet 	

- found a potential way to pull data from the ncaa.com website using code from this github: https://github.com/henrygd/ncaa-api 
- **NEED**: Live scoring not functioning/populating, could be an API issue. I like how I have the scoring bubbles set, but I need to change it up somehow to get scores to populate. Perhaps using the above API?
  
- **NEED**: standings only pulling data for conference games (which is accurate), want to also populate overall record

-**NEED**: Under each School page, need to work on importing stats (using Sidearm, perhaps NCAA website to get accurate stats? this is hidden for now. Wonder if the data from the api above can support this?)
    - Get all stats for all sports each school has, not just football, baseball, and basketball. The style/layout is good, just want to populate the data. Doesn’t need to be live data; it can update as the NCAA website updates. (Might need to reach out to Genius Sports and see what we can collaborate on for live data?)
    
- **NEED**: allow sorting by team/by player via dropdown (Similar to this: https://www.bergathletics.com/sports/baseball/stats)   
  
- **NEED**: if you designate a school as your favorite, all data for that school is immediately prioritized, and not have to adjust the dropdowns each time. If I pick Toledo, I want Toledo stuff prioritized. 

- **Sounds**: lyrics display well, can’t get songs to play, don’t have all songs yet, but need to work out the path and then drop the song files in the assets folders? Would like it to play natively in case of a bad signal area during tailgating, but flexible

- **Podcast page**: Eventually want to add other Mac-focused podcasts to be sorted from, and then you can listen to your favorite MAC podcast in the app. Prioritization of the MAC Sports Connection, which plays fine, thanks to the RSS feed. 

**GOOD SO FAR** (may need some tweaking, noted below) 
- Also, update each “Buy Tickets” link to be mapped to each school’s ticket outlet (currently hidden) 
    
- On the Affiliate pages, that’s all set. They redirect to their school’s webpages, don’t want to give them too much attention since they are only in the league for one or two sports.
    - **NEED** Add Sacramento State football ONLY, remove all Northern Illinois content from main teams page) 

- Schedule page, overall, is good. No changes here for the time being. Perhaps just some minor cleanup, but this looks fine overall. 

- News page, overall good. No changes here.

- Rivalries page, overall good. No changes here. (hidden for now)

- Eats page, overall good. No changes here. Evantually want to prioritize certain businesses (perhaps a "coaches choice") but no tweaks at this time  (hidden for now)

## Today, MACtion Live and #MSCnarios

- The app opens on **Today** (`/`): a personalized MAC homepage with a favorite-school next matchup, live games, highlights, news and links to the conference tools. The news feed is still one tap away.
- **MACtion Live** (`/live`) groups live games, today's schedule, today's results, close-game labels and real radio and watch options. It does not label upsets because the app has no rankings feed.
- **#MSCnarios** (`/scenarios`) projects a sport's order from current MAC standings and remaining conference games on the MAC calendar. It applies conference win percentage only. Official MAC tiebreakers, brackets and qualification rules are not applied, and the page says so.
- Scores and standings show when they were last checked. Settings shows feed health from `GET /api/status`.
- `POST /api/import` and `GET /api/import/standings/:sportId` are admin-only. Set `IMPORT_API_KEY` and send it as `x-import-key` or a Bearer token. In production they return 404 when no key is set.
- Native iOS Live Activities and Android ongoing score notifications are not built yet. Pinning a game shows an in-app card.
- Checks: `npm run check` (TypeScript), `npm run test:services` (followers, alert retry, URL allowlists), `npm run smoke` (API smoke test) and `npm run build`. CI runs typecheck, service checks and build on pushes to `main` and pull requests. The data refresh workflow is in `.github/workflows/refresh-data.yml`.

## NCAA data migration

See `docs/ncaa-data-migration.md` for a step-by-step guide to replacing ESPN data with NCAA data for live scoring, standings, and stats.

## Phone apps (Capacitor)

The same web build runs inside native shells for iOS and Android. The config is
in `capacitor.config.ts` (app id `com.mobilemaction.app`, name `Mobile MACtion`).

A phone build loads its files from the device, so it needs the public server
address when the web files are built:

```bash
VITE_API_BASE_URL=https://your-domain.example \
npm run cap:sync
```

`npm run cap:sync` runs `vite build` into `dist/public` (including the team
logos and images from `public/`) and copies the result into `ios/` and
`android/`.

- Android: open the project with `npm run cap:android` in Android Studio. The
  project targets API level 37.
- iOS: on a Mac with Xcode 26, run `npm run cap:ios`.
- When `CORS_ORIGINS` is set on the server, include the phone origins
  `capacitor://localhost` (iOS) and `https://localhost` (Android).
- `VITE_PUBLIC_WEB_URL` (optional) sets the website origin used for share
  links. When it is empty, the app uses `VITE_API_BASE_URL`, then the page
  origin.
- The support address defaults to `Mobilemaction@gmail.com`. Set
  `VITE_SUPPORT_EMAIL` at build time to bake a different address into the app.

### Store listing pages

The server also publishes plain HTML pages for app store listings:

- Privacy Policy and Terms of Use: `/privacy`
- Support: `/support`

The support address defaults to `Mobilemaction@gmail.com`. To use a different
address (for example, a secondary support email), set `SUPPORT_EMAIL` in the
server environment and `VITE_SUPPORT_EMAIL` at build time for the app. Both
pages read the same text as the in-app Privacy & Support page
(`shared/legal.ts`).

### Game-start alerts

Readers can turn on **Game-start alerts** in Settings. A push alert goes out
when a followed school starts a football, men's or women's basketball, baseball
or softball game. Tapping the alert opens the game and starts the radio call.

- Website alerts use Web Push and need no keys: the server creates a VAPID key
  pair on first start and keeps it in `data/push-store.json`.
- The Android app needs a Firebase `google-services.json` in `android/app/`
  and an FCM service account on the server.
- The iPhone app needs the Push Notifications capability in Xcode and an APNs
  key on the server.

See `docs/push-alerts.md` for the steps and the server environment variables.
