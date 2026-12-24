# GreenLight

GreenLight tells a Malaysian driver with no mechanical knowledge whether their car is ready for a long trip (balik kampung, festive travel), what to fix first, and where to fix it.

It is a web app (installable on phones, works offline) with accounts and a cloud database, hosted free on **Vercel** with **Supabase** for login and data.

| Path | What it is |
|---|---|
| `public/index.html` | The whole app: HTML, CSS and vanilla JS in one file. No build step. |
| `public/sw.js`, `manifest.webmanifest`, `logo.png`, `icon-*.png` | Offline cache and "Add to Home Screen" support. |
| `public/vendor/` | Supabase JS client (pinned, self-hosted so it works offline). |
| `api/config.js` | Public settings for the page (Supabase URL and anon key, which features are on). |
| `api/places.js` | Bengkel search through Google Places API (New). Key stays on the server. |
| `api/route.js` | Trip distance, driving time and a light route line from OpenStreetMap (Nominatim + OSRM). Free, no key. With the Google key and the Routes API enabled, it also estimates the one-way toll. |
| `api/mosques.js` | Masjid and surau near the route line from OpenStreetMap (Overpass API). Free, no key. |
| `public/rr.json` | R&R stops and lay-bys in Malaysia from OpenStreetMap (© OpenStreetMap contributors, ODbL), matched to the route on the device. |
| `api/reminders.js` | Daily reminder emails through Resend, run by Vercel Cron at 08:00 Malaysia time. |
| `api/photo-check.js` | AI photo check through Claude, with a monthly limit per user. |
| `lib/supabase.js` | Server helpers: verify the user's token, call the database as that user. |
| `supabase/schema.sql` | Database tables and row-level security. Run once in Supabase. |
| `scripts/dev.js` | Local server (`npm run dev`) that behaves like Vercel. |
| `GreenLight PRD.docx` | Product requirements. |
| `GreenLight.html` | The original single-file claude.ai prototype, kept for reference. Not deployed. |

## What the app does

Built like a phone app: three tabs in a bottom bar, **Home**, **Service** and **Settings**, with pages under each and a vehicle switcher in the top bar. Several vehicles (cars and motorcycles) can be added; each has its own checks, trips, services and spending.

- **Home**: tips (reminders, festive traffic, safety, road manners), car or motorcycle check, trip (plan and history), toll, parking and fuel price rates, camera check, warning light guide, goals.
- **Service**: mileage, fuel and spending; service intervals; service history; bengkel (search and my trusted bengkel).
- **Settings**: vehicle (photo, road tax, insurance, grant, licences), add or switch vehicle, breakdown help, email reminders, delete my data, sign out.

In detail:

1. **Trip** – set up the trip, then a tappable car drawing walks through five zones of checks (tyres, under the bonnet, lights and wipers, short test drive, boot and papers), each with "How to check" steps and OK / Problem / Not sure. A banner gives the go/no-go result. The trip plan shows distance, driving time, rest stops, fuel and cost (this week's official price from data.gov.my).
   Under the trip plan: **Traffic tips** (festive rush around Hari Raya, CNY, Deepavali and Christmas, Friday and Sunday traffic) and **R&R stops on the way** (on your side of the road, with the ones about every 2 hours marked).
2. **Camera** – photograph a warning light, tyre, leak, engine bay, wiper or body damage; Claude returns a severity, what it saw, what it may mean and what to do. Offline warning-light guide. Open and fixed problems.
3. **Service** – service history and early warnings predicted from mileage and time; editable intervals; copy history.
   **Fuel** tab – mileage, plus **fuel and spending**: log fill-ups and other costs (tolls, parking, car wash, road tax, insurance), see this month's and the last 6 months' spending, and your real km per litre from full tanks.
4. **Bengkel** – workshop search (Google Places) with distance, rating, open now, Call, Directions and Save as trusted; Google Maps fallback link; trusted workshops (breakdown help is in the header's Breakdown button).
5. **Goals** – savings goals for accessories, with a "service first" warning.
6. **History** – past trips with the total distance.

**My vehicle** (Settings): photo (pick the part to show by dragging and zooming), details, grant (geran: plate, chassis, engine number, registration, loan), road tax and insurance (insurer, policy, NCD, helpline), drivers and licences, remove this vehicle.

**Login page** (`/#login`): sign in, create an account, forgot password and set a new password from the reset email. Everyone must have an account to use the app; until signed in, only the login page shows.

### How the trip result is decided

Fixed rules, not AI. AI can add a problem but never clear one. First match wins:

1. **Don't go yet** – a must-pass check failed, a "Stop driving" problem is open, engine oil service is overdue, road tax or insurance expires before the return date, or no listed driver has a valid licence on the departure date.
2. **See a bengkel first** – a must-pass check is marked "Not sure".
3. **N safety items left** – a must-pass check is not done, or was passed more than 7 days before departure.
4. **Ready, with things to watch** – only warnings remain.
5. **Ready to go** – nothing is open.

The must-pass / warns-only split still needs a qualified mechanic's sign-off.

## Accounts, data and privacy

- **An account is required.** A copy of the signed-in user's data is kept on the device (`localStorage['greenlight-1']`) so the app opens offline; signing out clears it.
- **With an account** (email and password) each section of the app (`vehicles`, `goals`, `shops`, `drivers`, `remind`, …) is one row in `user_data`; all per-vehicle data is in `vehicles`. Row-level security means a user can only read and write their own rows. Signing in on a new device loads the account's data; first sign-in on a device with a car uploads it.
- **Not stored:** photos sent to the photo check, location used for bengkel search, IC numbers. Vehicle photos are saved to the account (rows `photo:<id>` and `photosrc:<id>` in `user_data`).
- **Sent to other services:** the From and To places when you tap Work out distance (OpenStreetMap), and your email address with reminder text (Resend).
- **Delete all my data** removes the user's rows and everything on the device. Deleting the login itself is done from the Supabase dashboard (Authentication → Users).
- Before a public launch, add a privacy notice and consent text under PDPA 2010 (have a lawyer check the wording).

## Deploy (free)

You need free accounts at [supabase.com](https://supabase.com) and [vercel.com](https://vercel.com). The two API keys are optional and can be added later.

### 1. Supabase

1. Create a project (choose the Singapore region for Malaysian users).
2. **SQL Editor → New query**: paste `supabase/schema.sql` and run it. It also creates the private Storage bucket `files` for receipt, road tax and insurance photos. Re-run it after updating: it is safe to run again.
3. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**.
4. After the first Vercel deploy: **Authentication → URL Configuration**, set **Site URL** to your Vercel address (for example `https://greenlight-xxxx.vercel.app`) and add it under Redirect URLs. Confirmation and password-reset emails link there.

The free plan's built-in email sender only sends a few emails per hour. For real users, set up custom SMTP under Authentication → Emails.

### 2. Vercel

```bash
npx vercel login
npx vercel --prod          # first run creates the project and gives you the address
npx vercel env add SUPABASE_URL production
npx vercel env add SUPABASE_ANON_KEY production
npx vercel env add GOOGLE_PLACES_KEY production       # optional, secret
npx vercel env add ANTHROPIC_API_KEY production       # optional, secret
npx vercel env add PHOTO_CHECKS_PER_MONTH production  # optional, default 20
npx vercel env add RESEND_API_KEY production          # optional, secret: email reminders
npx vercel env add REMINDER_FROM production           # optional, e.g. GreenLight <reminders@your-domain.my>
npx vercel env add CRON_SECRET production             # random string, needed for reminders
npx vercel --prod          # redeploy so the settings take effect
```

- **Email reminders:** create a free [Resend](https://resend.com) API key. Until you verify your own domain in Resend, it only delivers to your Resend account's address. Set `CRON_SECRET` to a long random string, then in the Supabase SQL Editor store its SHA-256: `insert into private.app_secret (name, hash) values ('cron', '<sha256 hex>') on conflict (name) do update set hash = excluded.hash;`. Test it from Vercel → Settings → Cron Jobs → Run.
- **Google Places key:** Google Cloud → enable Places API (New) → create an API key restricted to that API. Set a daily quota in Google Cloud to cap spending. The requested fields (phone, rating, opening hours) are billed at the Text Search Enterprise rate. To get toll estimates on trips, also enable the **Routes API** on the same key (toll info is billed at the Compute Routes Pro rate). If Google has no toll price for a route, the app says so and the user types it.
- **Anthropic key:** from [console.anthropic.com](https://console.anthropic.com). The photo check uses `claude-opus-5-5` at medium effort, with server-side refusal fallback on. Each check is paid per use; `PHOTO_CHECKS_PER_MONTH` caps it per user.

## Run locally

```bash
npm install
cp .env.example .env     # fill in the values
npm run dev              # http://localhost:3000
```

`npm run dev` serves `public/` and runs `api/*.js` the way Vercel does, without needing a Vercel login. Node 20.6 or newer.

## Not built yet

From the PRD: push reminders, full Bahasa Malaysia interface, several cars, family sharing, receipt scanning, OBD adapter, and workshop booking.

## Open questions

Business model; final free photo-check limit; which mechanic approves the rules; motorcycles; trademark check on the name "GreenLight".
