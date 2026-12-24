# CLAUDE.md

Guidance for working in this repo. See `README.md` for the product overview and deploy steps.

## Layout

- `public/index.html` – the whole frontend: CSS in `<style>` blocks, all logic in one `<script>` block. No build step, no framework. Served as static files by Vercel (`vercel.json` sets `outputDirectory: public`).
- `api/*.js` – Vercel Node functions (ESM, `export default handler(req, res)`). `lib/supabase.js` holds shared server helpers. Files outside `public/` are never served.
- `supabase/schema.sql` – the database. If you add a table or policy, add it here (idempotent: `if not exists` / `drop policy if exists`).
- `GreenLight.html` – the original claude.ai Artifact prototype (uses `window.claude`). Kept for reference only; don't edit it for app changes.
- `GreenLight PRD.docx` – source of truth for features, rules and acceptance criteria. Read it (unzip `word/document.xml`) before changing behaviour. On Windows, set `PYTHONIOENCODING=utf8` when printing its text.
- No tests and no git repo yet. `npm run dev` runs the local server (`scripts/dev.js`).

## Frontend code map (`public/index.html`)

Everything lives inside one `{ ... }` block in the script. Code is deliberately terse: one-letter globals, long single-line functions, template strings for HTML. Keep that style when editing; don't reformat or split into files unless asked.

- **Helpers** (top): `$` getElementById, `esc` HTML escape, `iso`/`D`/`today`/`add`/`addM`/`days`/`fd` date utils (dates are `YYYY-MM-DD` strings, parsed at noon to dodge timezone shifts), `n0`/`rm` number and RM formatting, `uid`, `pl` pluraliser.
- **Data tables**:
  - `Z` – the five zones.
  - `C` – checks: `id, z(zone), name, must(1=must pass), how[], fix, cam(camera subject or ''), bm(Bahasa Malaysia name for the bengkel message), only` (space-separated flags: `ev` = hidden for EVs, `evonly` = EVs only, `car` = cars only, `moto` = motorcycles only; filtered by `fit()`/`list()`). Zones are `Z` for cars and `ZM` for motorcycles (`[id, name, short name]`, same ids), chosen by `Zs()`.
  - `M` – service items `[id, name, car km, car months, motorcycle km, motorcycle months]` (0 = not used, km -1 = not for that type; `mi()`/`has()` pick by type). `Mn` maps id → name.
  - `L` – warning lights `[name, colour class, svg paths, severity, meaning, what to do]`.
  - `FU`, `TR`, `NCD`, `GR` – fuel types, transmissions, NCD steps, fuel grades (`GR` keys match the data.gov.my `fuelprice` fields).
  - `SUBJ`/`SUBJM` (`subjs()`), `NEED`/`NEEDM`, `SAFE`/`SAFEM`/`ETH` – camera subjects, bengkel search terms for cars/motorcycles (search text is BM), Home safety and road-manner tips. `I` + `ic(name)` – UI icons.
- **State**: `S` (persisted; shape defined by `blank()`; there is no sample data). Per-vehicle data (`VK` = car, trip, checks, logs, issues, plan, spend, trips) lives in `S.vehicles[i]` (`{id, ...}`, empty one from `nv()`); `S.active` is the shown vehicle. `mkS()` adds accessors so `S.car`, `S.trip`, … read and write the active vehicle (`V()`), so rule code keeps using `S.car`. Always build `S` with `mkS(...)`. `inV(v, fn)` runs `fn` with another vehicle active (used by `reminders()`). `isM()` = motorcycle, `kind()` = 'car' or 'motorcycle'. Drivers, goals, shops, favs and remind are shared. `mig()` moves old single-car data (top-level `car`, `trip`, …) into `vehicles`. UI globals `tab, zone, how, subj, shot, res, busy, err, need, area, cur, sseg`, and account globals `cfg` (from `/api/config`), `sb` (Supabase client or null), `me` (user id), `email`, `ready`, `left` (photo checks left).
- **Persistence**: `save(...keys)` writes all of `S` to `localStorage['greenlight-1']`, queues the named top-level keys (any `VK` key queues `vehicles`), then calls `render()`. `flush()` upserts queued keys to `user_data` when signed in and `ready`; a queued `VK` key, `photo` or `photosrc` deletes that old row. `pull()` runs after sign-in: if `localStorage['greenlight-owner']` belongs to another user, the local copy and photos are wiped first; then account data replaces local data (old per-car rows are migrated and deleted), and an empty account receives the local data only if it has a vehicle. Always call `save` with the keys you changed. When adding a new top-level key to `S`, add it to `blank()` – it syncs automatically. A new per-vehicle key goes in `VK` and `nv()`.
- **Vehicle photos** (outside `S` because of their size, but synced): cropped 1280x720 JPEG in `PH[id]` / `localStorage['greenlight-car-photo:<id>']`, original (max 1600px) in `localStorage['greenlight-car-photo-src:<id>']`; `pic()` is the active one. They sync as `user_data` rows `photo:<id>` and `photosrc:<id>`: queue them with `q['photo:'+id]=q['photosrc:'+id]=1;flush()`; `flush()` deletes a row whose value is empty. `prune()` drops photos of removed vehicles. `setCarPhoto` resizes, then `crop(src)` opens the crop dialog (drag, slider, pinch, wheel, arrow keys).
- **Receipt and paper photos** (Supabase Storage, private bucket `files`, path `<user id>/<file id>.jpg`, policies in `schema.sql`): `rc` on `S.logs` / `S.spend` entries, `car.rtPic` / `car.insPic`. `shrink()` resizes, `up()` uploads, `furl()` gets a signed URL, `viewf` opens it in the separate `<dialog id="pv">` (so it can sit over a form). Receipts upload when the form is saved (`rcHtml`/`rcView`/`rcSave`, state `rcp`/`fpend`); paper photos upload at once (`docadd`, `#fimg`). `gc(paths, ms)` deletes files nothing points to (after the Undo time on delete); `erasenow` empties the user's folder. No grant or licence photos: they show the IC number.
- **Favourite places**: `S.favs` `{id, name, addr, lat, lng, map}` (shared, Settings → `vFavs`, form `fav`). `favChips()` in the trip form fills From/To with the name; when calling `/api/route`, `geo()` swaps the name for the address, `at()` sends the pin as `fromAt`/`toAt` and `lk()` sends the Google Maps link as `fromLink`/`toLink` (only without a pin). The server prefers pin, then link (`fromLink()`: Google hosts only, follows short-link redirects, reads the coordinates or the place name), then Nominatim. The pin field (`locHtml`/`locRow`, actions `shophere`/`shopclr`) is shared with the bengkel form.
- **Device-only storage** (never synced): fuel price cache `localStorage['greenlight-fuel']` (`FUEL`), Home tip counter `localStorage['greenlight-tips']` (`tipN`).
- **Rules**: `st(c)` check status (`'' | ok | bad | ask | old`), `tripKm`, `end` (return or departure date), `odo` (estimated mileage), `plan`, `due(id)` (service status `over | trip | soon | ok | none`), `dues`, `verdict()` (returns `{h, p, b, a, l, w}` = heading, text, blockers, ask-bengkel, left-to-do, warnings), `zs(zone)`, `exp(date, soonDays)` expiry tag, `grade()`, `price()`.
- **Navigation**: three tabs (`TABS`: home, service, settings) in the bottom bar; every page is in `PG` (`page → [tab, title]`) and `views`. Home: `vHome` (vehicle card, tips carousel from `tipsList()`, check card, trip card, tiles), `vCheck` (verdict hero, `vSvg()` = `carSvg`/`motoSvg`, zones and checklist), `vTrip` (trip plan, traffic tips, R&R), `vPast` (`trips`), `vCost` (toll, parking and fuel price rates), `vScan` (camera, problems), `vLights`, `vGoal`. Service: `vSvc` (mileage, attention, menu), `vFuel`, `vInt` (`log`, intervals), `vHist` (service history), `vShop` (Search / My trusted segments plus the BM message). Settings: `vSet` (vehicle, papers, vehicles, Breakdown, account), `vCar`, `vGarage`, plus `vAuth`. `A.tab` pushes a history entry for sub-pages so the phone back button works; `A.back` goes back. The app bar (`#bar`) shows the logo or a back button and title, plus the vehicle chip (`vpick` sheet, `pickv` switches). Helpers `mrow` (menu row), `vlist` (vehicle list), `thumb`, `checkRow`, `papers`, `msg()` (BM bengkel message), `pList()`, `sosHtml()`. `render()` rebuilds `#bar`, `#nav` and `#main` and restores focus and chip/tip scroll.
- **Sign-in gate**: an account is required. `render()` shows a Loading screen until `known` (first auth event), then `vAuth` whenever `me` is empty (or `am==='reset'`), and hides the tab bar and vehicle chip on that page. `/api/config` is cached in `localStorage['greenlight-cfg']` so a signed-in user can open the app offline.
- **Forms**: `F[name](arg)` returns `{t: title, f: fields, s: save fn (may be async), b?: button label, x?: extra HTML after the buttons}`. Field = `[key, label, type, value, {req, min, max, step, ph, h, o, ac}]` (`ac` = autocomplete). `s` returns a string to show an error. A field of type `'html'` puts its label (raw HTML) in the form, e.g. the trip form's Work out distance button. Opened with `openForm(name, arg)` into the single `<dialog id="dlg">`.
- **Login page** (`#login`, `vAuth`): mode `am` = `in | up | forgot | reset | sent | sentreset`, typed email kept in `aem`, `back` = the tab to return to. Open it with a button `data-a="login" data-v="in|up"`. The `#auth` form is submitted by `auth()`, which maps Supabase errors to plain English with `aMsg()`. A password-reset link fires `PASSWORD_RECOVERY`, which opens the page in `reset` mode.
- **Actions**: one delegated click listener dispatches `data-a`, `data-i`, `data-v` to `A[action](i, v, el)`. To add a button, give it `data-a` and add a handler to `A`.
- **Fuel and spending**: `S.spend` entries `{id, date, type, rm, odo, litres, full, note}` (types in `SP`), forms `fill` and `cost`, `kmpl()` (real km/l from consecutive full tanks, last 5), `spendHtml()` (Service tab, under Mileage). Service costs come from `S.logs` and show in its Recent list (`svRow`) next to `spRow` entries.
- **Reminders**: `reminders()` lists upcoming dates (road tax, insurance, licences, `dues()` dates, trip day); `rsync()` (called by `save()` and `pull()`) stores them in `S.remind.items` and queues the row when they change. `S.remind.on` is the user's email setting. The emails themselves come from `api/reminders.js`.
- **Trip route**: action `route` calls `/api/route`, fills the distance and keeps `{km, mins}` in `rt`; the trip form saves `S.trip.mins` only if the distance and places are unchanged. `hm(mins)` formats driving time. `S.trip.toll` is one way.
- **R&R stops**: `public/rr.json` (from OpenStreetMap, `[lat, lng, 1 R&R | 0 lay-by, name, toilets]`, cached offline by `sw.js`) is matched on the device to `S.trip.path` (the light route line saved by Work out distance) in `stopsOn()`: within 2 km (R&R) or 1 km (lay-by), on the left side of the road, dropping stops whose name says the other direction, merging duplicates within 3 km. `stopsHtml()` marks the stop nearest each 2 hours of driving. To refresh the data, re-run an Overpass query for `highway=services` and `highway=rest_area` in Malaysia.
- **Masjid and surau**: `prayHtml()` on the Trip page, action `pray` calls `/api/mosques`, `along()` projects each onto `S.trip.path`; stored in `S.trip.pray {k: psig(path), l}` so it works offline and goes stale when the route changes.
- **Home tips**: `tipsList()` shows reminders, a festive tip, and one each of `SAFE`/`SAFEM`, `CARE`/`CAREM` (`[text, only]`, filtered with `fit()`) and `ETH`. `tipN` picks them: it goes up by one on each fresh open (`nextTip()`) and when the app comes back to the screen after 30+ minutes hidden (`visibilitychange`), so every tip shows once before any repeats.
- **Traffic tips**: `FEST` holds estimated festival dates (update yearly); `tipsHtml()` gives festive, Friday, Sunday-return and EV tips.
- **Server calls**: `authed()` returns the `Authorization: Bearer` header for the current session. `search()` → `/api/places`; `analyse()` → `/api/photo-check` (photo resized to 1280px JPEG by `setShot`, sent as base64). Both require sign-in and show a sign-in button in their error note.
- **Startup**: `start()` renders from the URL hash; then `/api/config` is fetched, the Supabase client is created and `onAuthStateChange` drives `me`/`pull()`. The service worker (`public/sw.js`) caches the shell for offline use; bump its `CACHE` name when you change cached file names.

## Server (`api/`)

- Every function that costs money (`places`, `photo-check`) checks the user's Supabase access token with `getUser(req)` first. There is no service-role key anywhere: server database calls run as the user via `rest(path, token)`, so row-level security applies.
- `photo-check` counts this month's `photo_checks` rows, inserts one, then calls Claude (`@anthropic-ai/sdk`, `client.beta.messages.create`, model `claude-opus-5-5`, effort `medium`, `fallbacks: 'default'` with beta `server-side-fallback-2026-07-01`, JSON-schema output). It treats a `refusal` stop reason or unparseable output as "Can't tell". Keep the system prompt rules in sync with the product rules below.
- `route` also asks Google Routes (`computeRoutes` with `extraComputations: TOLLS`, same `GOOGLE_PLACES_KEY`) for the car toll and returns `tolls` (true/false) and `toll` (RM, or null when unknown). Skipped for motorcycles or without the key.
- `mosques` takes the saved route line and asks Overpass for `amenity=place_of_worship` + `religion=muslim` within 1.5 km. Signed-in users only; never log the line.
- `places` restricts results to Malaysia, or biases within 15 km of a location sent by the page. Never log or store the location.
- `route` geocodes with Nominatim (Malaysia only, one request at a time, identifying User-Agent as their policy requires) and routes with the public OSRM server. Signed-in users only; never log the places.
- `reminders` runs from Vercel Cron (`vercel.json`) and only with `Authorization: Bearer $CRON_SECRET`. It reads users through the `security definer` function `reminder_list(key)`, which checks the SHA-256 of the key against `private.app_secret` (no service-role key). It sends at 30, 14, 7, 1 and 0 days, one email per user, via Resend (`fetch`, no SDK). Never log addresses.
- Env vars: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GOOGLE_PLACES_KEY`, `ANTHROPIC_API_KEY`, `PHOTO_CHECKS_PER_MONTH`, `RESEND_API_KEY`, `REMINDER_FROM`, `CRON_SECRET`, optional `APP_URL`. Missing keys turn features off (`/api/config` reports which are on); they must not crash a function.

## Product rules to protect

These come from the PRD. Don't weaken them without being asked:

- The trip result is rule-based and deterministic. AI can add a problem; it must never clear one or mark a check as passed.
- One failed must-pass check, an open "Stop driving" problem, an overdue engine-oil service, or road tax/insurance expiring before return always gives "Don't go yet".
- A must-pass check passed more than 7 days before departure counts as not done.
- A repair does not clear the result by itself; the user re-does the check.
- The camera never says "Pass" – the best answer is "Nothing obvious in this photo". Low confidence becomes "Can't tell" (a "Stop driving" stays even at low confidence, erring safe).
- Warning-light guide and breakdown numbers (999, PLUSLine 1800-88-0000) must work offline.
- Bonnet checks show the engine-off / cold-engine safety note first.
- EVs: hide oil, belts and oil service (also spark plug and air filter, `NOEV`); show the charging-plan check.
- Motorcycles: no spare, wipers, washer, air-cond, triangle or toll checks; add chain, horn, mirrors, brake light (`mstop`), throttle and clutch, fork seals, side stand, helmet, raincoat and riding gear; motorcycle service intervals (plus air filter, CVT belt, fork oil); no airbag light (`L` row flag `car`); Chain instead of Wiper as a camera subject.
- Driver licences: if every listed driver's licence has expired by departure, the result is "Don't go yet". A licence expiring before the return date is only a warning.
- Never collect IC numbers. The plate, chassis and engine numbers are optional.

## UI conventions

- Colours are CSS tokens on `:root` using `light-dark()`. Logo colours: deep green gradient (`--grad`, `--glow`; `--road` #04622a for flat uses) with a lime gradient on `.main`; the app bar is the dark green gradient, cards (`.sec`, `.menu`, `.tile`) sit on `--card` over the `--bg` page, and the check hero (`.hero`) is a light mint gradient (dark in dark mode). Header logo `public/logo.png` and app icons `public/icon-*.png` come from the fleet logo picture (green background). `--sun` only for the single main action per screen (`.main`). Red/amber/green (`--bad`/`--warn`/`--ok`) only for results.
- Fonts: Barlow and Barlow Semi Condensed from Google Fonts.
- Touch targets ≥ 44px; mobile-first app layout: sticky app bar, bottom tab bar, dialogs as bottom sheets on phones. From 900px the tab bar becomes a left side menu, `.page` is 820px wide (`.page.full` 1100px for Home and Check) and `.duo` / `.two` split into two columns. Respect `env(safe-area-inset-*)`.
- Copy is plain, short English for non-mechanics; Malaysian terms (bengkel, balik kampung, road tax, JPJ, RM) are used as-is. Text sent to a bengkel is in Bahasa Malaysia.
- Escape any user-entered or server-returned text with `esc()` before putting it in HTML.
- Accessibility: keep `aria-pressed`, `aria-current`, `aria-live`, focus restore in `render()`, and `prefers-reduced-motion`.

## Testing changes

No automated tests. Run `npm run dev` and check at phone width and desktop width, in light and dark mode:

- Signed out: only the login page shows (no nav or header buttons). Sign up, confirm the email, sign in: an empty account starts with "Add my car"; every verdict state can be reached; Electric changes the checklist; forms validate; the Bengkel message updates from failed checks. Sign out returns to the login page and clears the device copy.
- Signed in (needs Supabase values in `.env`): create an account, edit the car, reload in another browser and sign in – the data appears. Delete all my data clears the rows.
- Photo check and bengkel search with keys set; without keys they show a clear "not set up" message.
- Offline (DevTools → Network → Offline, after one load): the app still opens and the checklist works.
