# Talukder's Diagnostics: Blood Test Booking Website

A free-to-host website for a blood test lab:

- **Customers** browse tests and health packages, apply offers and coupons, and book a **home sample collection** or a **lab visit** with a time slot. They track bookings, and under **My tests** see every past test with its report, invoice and prescription.
- **The lab admin** edits prices, adds tests and packages, runs offers and coupons, manages bookings (completed or remaining), uploads reports, and generates **printable invoices with a discount section**.

Two labs: **Falakata** and **Jateswar** (West Bengal). No online payment: customers pay at the visit. Everything runs on free tiers (GitHub, Cloudflare Pages, Supabase).

> **Status:** in development. See **[PLAN.md](PLAN.md)** for the full phase-by-phase plan and progress.

## Features
| Customers | Admin |
|-----------|-------|
| Search the lab's ~400 tests in 22 categories, each with a short description | **Today**: every booking sorted by its one next step (confirm, sample taken, take payment, upload, send) |
| Health packages showing the savings | Add, edit or hide tests and packages; bulk price change |
| Automatic offers and coupon codes | Offers (%, flat, by item) and coupons (min order, cap, expiry) |
| Phone + password login | Booking page: the next-step button, the bill (made automatically), the report and WhatsApp in one place |
| Book for self or family, home or lab (Falakata or Jateswar), choose a slot | Walk-in / phone bookings |
| Prescription upload, at checkout or later | Invoices with extra discount; **advance + balance payments**; print/PDF; WhatsApp share |
| **My tests**: every past test with its report, invoice and prescription; book again | Customers list, password reset, lab settings |
| Free home collection (~~₹100~~ FREE), "Use my location" | **Collector app**: assigned home visits in route order, one-tap Google Maps route |
| Pick who referred you (doctor, pharmacy, lab or phlebotomist) | **Referrals**: report by doctor, pharmacy, lab or phlebotomist; samples drawn per staff member; incentive payments the admin decides (from profit) |
| "Rate us on Google" for each lab, after a completed visit | Google review links per lab, "Ask for a review" on WhatsApp, schema.org data for Google |
| Home page: reference-lab partner (**GD Labs**) with their published figures and accreditations; live **Google reviews** of the Falakata lab | Show or hide the partner section; Google reviews key; own testimonials as a fallback; **admin lists update live** (Supabase Realtime) |

Design: Apple-inspired and accessible: no WCAG 2.2 AA problems found by axe-core on any page, full keyboard use, 44 px tap targets, reduced motion. Home page shows its content in about 1.5 s on 4G. See [PLAN.md](PLAN.md#design-system).

## Tech
Plain HTML, CSS and JavaScript (no build step) · Supabase (Postgres, Auth, Storage, Row Level Security) · Cloudflare Pages · GitHub Actions keep-alive.

`js/config.js` points at the live Supabase project. Without keys (or with `npm run start:demo`) the site runs in **demo mode**, with fake data stored in the browser.

## Run locally
```bash
npm install
npm run start:demo # http://127.0.0.1:8080 (demo mode, fake data)
npm start          # http://127.0.0.1:8080 (the live database: real data)
```
Demo logins are shown in the yellow banner. Sample collectors: **9000000009 / collect123** (Falakata) and **9000000008 / collect123** (Jateswar).

## Tests
| Command | What it checks |
|---------|----------------|
| `npm test` | Price maths + demo backend (no setup needed) |
| `npm run test:e2e` | Every customer and admin page in a real browser (needs Edge or Chrome) |
| `npm run test:local` | Full backend against a local Supabase (needs Docker: `npx supabase start`) |
| `npm run test:local-ui` | Customer and admin flows in a real browser against the local Supabase |
| `npm run test:quality` | One patient's whole journey; accessibility (axe-core, WCAG 2.2 AA), layout at 360 px and desktop, and keyboard use on every page |
| `npm run perf` | Home page load time on a throttled 4G phone (first paint, largest paint, data size) |

GitHub Actions runs all of these on every push ([tests.yml](.github/workflows/tests.yml)).

## The test catalogue
The real price list (INR) lives in [tools/catalog-source.txt](tools/catalog-source.txt), one line per test with a short description. It is only the **starting** data: once the site is live, the lab changes prices and adds tests in the admin panel.

To change the starting data, edit that file, then run:
```bash
node tools/build-catalog.mjs   # writes js/catalog.js
npm run seed:sql               # writes supabase/seed.sql
```

## Using the admin panel
See [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md): the lab's daily workflow, bookings, invoices, prices, offers, collectors, referrals, staff incentives and settings.

## Go live
Follow [docs/SETUP.md](docs/SETUP.md): Supabase, Cloudflare Pages and the Google Business Profile for each lab.
