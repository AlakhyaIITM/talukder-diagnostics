# Technical guide

How to run, launch and change the Talukder's Diagnostics app. For what the app is, see the [main README](../README.md).

- [Stack](#stack)
- [Run it in two minutes](#run-it-in-two-minutes)
- [Run the full backend locally](#run-the-full-backend-locally)
- [Launch it](#launch-it)
- [Project layout](#project-layout)
- [How it fits together](#how-it-fits-together)
- [Database](#database)
- [Security model](#security-model)
- [Tests](#tests)
- [Common changes](#common-changes)
- [Troubleshooting](#troubleshooting)

## Stack

| Part | What is used |
|---|---|
| Frontend | Plain HTML, CSS and JavaScript modules. No framework and **no build step** |
| Backend | [Supabase](https://supabase.com): Postgres 17, Auth, Storage, Realtime, one Edge Function |
| Hosting | Cloudflare Pages, deployed from `main` |
| Notifications | Web Push, sent by the `send-push` Edge Function |
| Automation | GitHub Actions: tests on every push, and a ping every 3 days so the free database doesn't pause |

The frontend lives at the root of the repo because Cloudflare Pages serves the root as it is. This folder, `supabase/`, is the backend.

## Run it in two minutes

You need [Node.js](https://nodejs.org) 22 (the version the automated tests use).

```bash
git clone https://github.com/AlakhyaIITM/talukder-diagnostics.git
cd talukder-diagnostics
npm install
npm run start:demo
```

Open <http://127.0.0.1:8080>. **Demo mode** uses made-up data kept only in your browser, so you can click anything.

| Sign in as | Phone | Password |
|---|---|---|
| Lab admin | `9999999999` | `admin123` |
| Patient | `9876543210` | `demo123` |
| Phlebotomist, Falakata | `9000000009` | `collect123` |
| Phlebotomist, Jateswar | `9000000008` | `collect123` |

These logins exist only in demo mode.

> [!WARNING]
> `npm start` (without `:demo`) opens the same site on the **live database**, with real patients and real bookings. Use it only when you mean to.

## Run the full backend locally

This gives you a real Supabase on your own computer, separate from the live one. You need Docker running.

```bash
npx supabase start     # starts Postgres, Auth, Storage and the rest
npm run test:local     # rebuilds the local database, then tests it
npm run test:local-ui  # patient and admin flows in a browser against it
npx supabase stop      # when you are done
```

`test:local` resets the **local** database from `migrations/` and `seed.sql` each time.

## Launch it

The complete click-by-click guide is [docs/SETUP.md](../docs/SETUP.md). In short:

1. **Database.** Create a Supabase project and run the migrations and `seed.sql` in the order SETUP.md gives.
2. **Sign-in.** In Supabase Auth, turn "Confirm email" off and set the minimum password length to 8.
3. **Keys.** Put the project URL and the publishable (anon) key in [`js/config.js`](../js/config.js). Put the same project address in [`_headers`](../_headers), or the browser will block the connection.
4. **Website.** In Cloudflare Pages, connect the repo. Framework preset **None**, build command **empty**, output directory `/`.
5. **Address.** Add your domain in Cloudflare, then set it as the Site URL in Supabase Auth.
6. **First admin.** Create an account on the site, then give it the admin role with the SQL in SETUP.md.
7. **Optional.** Phone notifications and the Google rating each have their own section in SETUP.md.

After that, **every push to `main` goes live**. Work on a branch and let the tests pass first.

### Keys and secrets

| Value | Where it goes | Public? |
|---|---|---|
| Supabase URL and publishable key | `js/config.js` | Yes, by design. The database rules protect the data |
| Notification public key (`PUSH_PUBLIC_KEY`) | `js/config.js` | Yes |
| Notification private key (`VAPID_PRIVATE_KEY`) | Supabase → Edge Functions → Secrets | **No** |
| Supabase `service_role` key | Nowhere in this repo | **Never** |
| Google Maps key | Admin → Setup → Settings → Google | Visible in the browser, so restrict it to the site's address |

## Project layout

```text
index.html            the single page every screen is drawn into
css/styles.css        all styles
js/
  app.js              router, header, footer
  config.js           public keys and settings
  store.js            shared state: profile, cart, catalogue, settings
  api/
    supabase.js       the real backend
    demo.js           the demo backend (browser storage)
  pages/              patient and phlebotomist screens
  pages/admin/        lab screens
  pricing.js          price, offer and coupon maths
sw.js                 offline copy of the app (never stores patient data)
_headers, _redirects  Cloudflare: security headers, and repo files kept off the site
supabase/
  migrations/         every database change, in date order
  functions/send-push sends phone notifications
  seed.sql            starting tests, offers and settings
tests/, tools/        automated tests and helper scripts
docs/                 setup guide, admin guide, design notes
```

## How it fits together

```mermaid
flowchart LR
  P[Patient] --> W
  L[Lab admin] --> W
  C[Phlebotomist] --> W
  W["Website<br/>Cloudflare Pages"] --> A["Auth"]
  W --> D["Postgres<br/>access rules on every table"]
  W --> S["Private storage<br/>reports, prescriptions"]
  D --> F["send-push<br/>Edge Function"]
  F --> N["Phone notification"]
```

- The browser talks to Supabase directly. There is no separate server to run.
- `js/api/supabase.js` and `js/api/demo.js` offer the same functions, so a screen doesn't know which one it is using. **A new backend function has to be added to both.**
- Pages are loaded when they are opened. Addresses use `#/`, such as `#/tests` or `#/admin`.

### A booking's life

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Booked
  Booked --> Confirmed
  Confirmed --> Collected: sample taken
  Collected --> Completed: paid in full, report uploaded
  Booked --> Cancelled
  Confirmed --> Cancelled
  Confirmed --> NoShow: did not come
```

The database enforces this. For example, a report can't be attached until the bill is fully paid.

## Database

| Area | Tables |
|---|---|
| People | `profiles`, `family_members`, `blacklist` |
| Catalogue | `items` (tests and packages), `offers`, `settings` |
| Work | `bookings`, `invoices` |
| Money | `expenses`, `recurring_costs`, `referrers`, `payouts` |
| Stock | `inventory_items`, `inventory_moves` |
| Notifications | `notifications`, `push_subscriptions`, `push_config` |

Patients read their own records through two views, `my_bookings` and `my_invoices`, which leave out the lab's internal notes and fees.

Storage has three buckets: `reports` and `prescriptions` are private, and `site` (photos for the home page) is public.

**To change the database,** add a new file to `migrations/` with a later date than the last one. Don't edit a file that has already run. Test it with `npm run test:local`.

## Security model

- **Row Level Security** on the tables: the database checks who is asking, whatever the page shows.
- **Roles:** patient, collector (phlebotomist) and admin. Only an admin can change a role.
- **Prices are worked out in the database.** A price, discount or booking number sent by a browser is not trusted.
- **Reports and prescriptions** open through signed links that expire after 10 minutes.
- **Limits** on open bookings, bookings per day and prescription uploads for each account.
- **Passwords** are hashed by Supabase Auth. Changing one needs the current password.
- **Consent** is saved for each sign-up and online booking in `consents`, with the policy version (`js/legal.js`). Change the version when the text in `js/pages/legal.js` changes.
- **Data requests** are in `privacy_requests`, written only by database functions. `erase_account` deletes a patient's login when they asked for it.
- **Security headers** in `_headers`: only the site's own scripts can run, and other sites can't frame it.

Found a security problem? Please don't open a public issue. Write to talukders.diagnostics@gmail.com.

## Tests

| Command | What it checks | Needs |
|---|---|---|
| `npm test` | Prices, payments and the demo backend | Node |
| `npm run test:e2e` | Patient and admin pages in a real browser | Chrome or Edge |
| `npm run test:quality` | A full patient journey, accessibility (WCAG 2.2 AA), layout and keyboard use | Chrome or Edge |
| `npm run test:local` | Database rules, functions and storage | Docker |
| `npm run test:local-ui` | The main flows against the local backend | Docker, Chrome or Edge |
| `npm run perf` | Home page speed on a slow 4G phone | Chrome or Edge |

GitHub Actions runs them on every push to `main` and on every pull request: see [tests.yml](../.github/workflows/tests.yml).

## Common changes

**Prices, tests, offers, photos, opening hours:** use the admin panel. No code needed. See the [admin guide](../docs/ADMIN-GUIDE.md).

**The starting catalogue** (only for a new database): edit [`tools/catalog-source.txt`](../tools/catalog-source.txt), then

```bash
node tools/build-catalog.mjs   # writes js/catalog.js
npm run seed:sql               # writes supabase/seed.sql
```

**The Supabase library** is kept in `js/vendor/`. After updating it in `package.json`, run `npm run vendor`.

## Troubleshooting

| Problem | Try |
|---|---|
| The live site shows a yellow **Demo mode** bar | The two Supabase values in `js/config.js` are empty |
| The site loads but shows no data | The project address in `_headers` must match `js/config.js` |
| "relation … does not exist" | A migration was missed. Run the list in SETUP.md again, in order |
| The free database has paused | Supabase → **Restore project**, then check the keep-alive secrets in GitHub |
| Browser tests won't start | Install Google Chrome or Microsoft Edge |

More background: [PLAN.md](../PLAN.md) (how it was built), [admin design](../docs/ADMIN-DESIGN.md) and [money design](../docs/MONEY-DESIGN.md).
