# Talukder's Diagnostics — Project Plan

A booking website for a blood test lab. Customers browse tests and book a home visit or a lab visit. The lab admin manages prices, offers, bookings, reports and invoices. **No online payment**: customers pay at the visit.

**Budget: ₹0.** Every service used is on a free tier. A custom domain can be added later.

---

## 1. Goals

| # | Goal | How we know it's done |
|---|------|-----------------------|
| G1 | Admin can log in and **edit test prices, add new tests and packages, and run offers and discounts** | Admin changes a price and the public site shows it straight away |
| G2 | Customers can **book tests online** for a home collection or a lab visit, with a time slot | A booking made on a phone appears on the admin's bookings screen |
| G3 | Customers have a **dashboard with booking history**, reports and invoices | A customer logs in and sees past bookings, downloads a report, and opens an invoice |
| G4 | Admin can mark bookings **completed or remaining** and **generate an invoice** from a booking, with an optional discount | The invoice shows the discount line and can be printed or saved as PDF |
| G5 | Costs **nothing** to run | No credit card on any account |

## 2. Feature list

Market research (Tata 1mg, PharmEasy, Lal PathLabs, Apollo 24|7, Practo, Agilus) was used to decide what to add beyond the original request.

### Public website
- Home page: hero with test search, running offers banner, popular tests, health packages, how it works, why choose us, testimonials, contact and map
- Tests page: search, category filter, price with MRP crossed out and % off, add to cart
- Test detail: description, sample type, **preparation (fasting etc.)**, report time, parameters
- Health packages: bundles with the included tests listed and the savings shown
- Offers page: running offers and public coupon codes
- WhatsApp and call buttons everywhere
- Installable on phones (PWA manifest), mobile-first layout

### Customer
- **Register or log in with phone number + password**. SMS OTP costs money, so it isn't used.
- Cart → checkout:
  - Patient: self or a **family member**, or add one on the spot
  - **Home collection** (with address) or **lab visit**
  - Date and **preferred time** (no booking fee, no overbooking limit: a blood draw takes ~5 minutes, so the time is a preference; slots already past today can't be picked)
  - **Coupon code**
  - Optional **prescription photo upload** and a referring doctor field
  - Price summary: offer discount, coupon discount, and the home collection charge shown as **~~₹100~~ FREE** (like a delivery charge on shopping sites). The admin can switch it to "free above ₹X" or always charged.
- Dashboard:
  - Upcoming and past bookings with status tracking (Booked → Confirmed → Sample collected → Completed)
  - Cancel a booking (while it is still Booked or Confirmed)
  - **Download reports** (PDF uploaded by the lab)
  - **View and print invoices**
  - **Book again** with one click
  - Manage family members
  - Edit profile, change password

### Admin
- **Dashboard**: today's bookings, home collections today, pending (remaining), completed, revenue this month, recent bookings
- **Bookings**: filter by status, date and type; search by name, phone or booking number; "Remaining" quick filter
  - Change status (confirm, sample collected, **completed**, cancel)
  - Call or WhatsApp the patient in one tap, with a pre-written message
  - **Upload report PDF**
  - **Generate invoice**
  - Flags when a booked price differs from the current catalogue price
- **Walk-in / phone booking**: the admin creates a booking for someone without an account
- **Tests & packages**: add, edit, delete, show or hide, mark as popular, **bulk price change by %**
- **Offers & coupons**:
  - Automatic offers: % or flat off, on all items, all tests, all packages or selected items
  - Coupon codes: minimum order, maximum discount
  - Start and end dates, on/off switch, show on banner
- **Invoices**: list, filter by date and paid/unpaid, totals; mark paid with payment mode (Cash, UPI, Card)
- **Customers**: list and search, booking count, **reset a customer's password** (replaces forgot-password, since there is no SMS)
- **Settings**: lab name, phone, WhatsApp, address, timings, map, home collection fee (shown struck out when free), free rule (0 = always free, ₹X = free above X, blank = always charged), time slots, optional per-slot limit (0 = no limit, the default), pathologist name, registration number, invoice footer, testimonials

### Home collection team (collector app)
- New **collector** role. The admin creates a collector account (phone + password) and **assigns** home-collection bookings to them
- Phone-first `/collector` view: today's (and tomorrow's) assigned visits in **route order**, with patient name, address, landmark, slot, tests, fasting warnings and the amount to collect
- **Route**: one tap opens Google Maps directions through all of the day's stops in order (a plain maps link, with no API key or cost); each stop also has its own "Navigate" button
- At checkout, customers can tap **"Use my location"** (free browser GPS) so pins are exact; otherwise the typed address is used
- Per stop: call, WhatsApp "I'm on my way", **mark sample collected** (with time) and the cash/UPI collected. Collectors see only the bookings assigned to them
- Admin: assign or reassign collectors from the bookings list, drag to reorder a route, and see who collected what today

### Referrals & staff incentives
One **Referrals** page in the admin panel with three tabs:
- **Referrers**: doctors, pharmacies, other labs and **phlebotomists** who send patients: name, place, phone. Starts with Radha Rani Medical (pharmacy) and Sourav Shil (phlebotomist)
- **No incentive maths** (lab's decision, Dec 2026): incentives depend on profit, so the reports show counts and money billed, and the admin records whatever amount they decide. `referrers.incentive_pct` and `profiles.incentive_per_sample` remain in the database, unused
- **Referral report**: by referrer, type and period: bookings, patients, billed amount (paid invoices, excluding the home charge), not paid yet and paid to them. Record payments of a chosen amount (not for doctors); print and export to CSV. Names that customers typed (not on the list) are grouped so the admin can link them to a referrer or add them to the list
- **Staff incentives**: samples drawn by each collector or technician account. Bookings record **who drew the blood** (`drawn_by`): a collector's home visit fills it in when they mark it collected; for lab visits the admin picks it on the walk-in form or in the booking. Empty means the owner drew it. The tab shows samples and paid, and payments are recorded like referrers'
- Checkout and walk-in forms pick the referrer from a list grouped into Doctors, Pharmacies, Labs and Phlebotomists, with "Someone else" for a typed name
- ⚠️ India's NMC ethics rules bar doctors from taking commission for referrals, so doctors have no Record payment button; for them the report is plain referral tracking

### Google Business profile & reviews
- Settings for the **Google review link** and the Google Maps place link, **per lab** (each lab has its own Business Profile)
- "Rate us on Google" button on the home page (testimonials), footer and contact page, and in the customer's booking once it is completed
- The admin's "Report ready" WhatsApp template ends with the review link; a one-tap **"Ask for review"** on completed bookings
- `MedicalBusiness` structured data (schema.org JSON-LD) with address, phone, email and map link, for better Google search and Maps results
- `docs/SETUP.md` covers creating and verifying the free Google Business Profile and copying its review link
- Live Google reviews are **not** embedded (that needs the paid Places API); the site keeps its own testimonials

### Invoice
- Lab letterhead, invoice number, booking number, patient details, referring doctor
- Line items with offer prices
- Discount section: offer discount, coupon, and an **extra discount from the admin** (₹ or %) with a reason
- Home collection charge, grand total, paid/unpaid, payment mode
- **Print / save as PDF**, **share on WhatsApp**
- Note: diagnostic services are GST-exempt in India, so no GST lines

## 3. Free technology stack

| Need | Service | Free limit | Notes |
|------|---------|-----------|-------|
| Code hosting | **GitHub** (public repo) | Unlimited | This repository |
| Website hosting | **Cloudflare Pages** | Unlimited bandwidth | Free `*.pages.dev` address; auto-deploys on every push to `main` |
| Database + login + file storage | **Supabase** (on the lab owner's own account) | 500 MB DB, 1 GB files, 50k users | Pauses after 7 days of inactivity, so a keep-alive job is included |
| Keep-alive | **GitHub Actions** cron | 2,000 min/month | Pings Supabase every 3 days |
| WhatsApp | `wa.me` click-to-chat links | Free | Messages are pre-filled; the admin taps send |
| Fonts and icons | System fonts, inline SVG | Free | No external dependencies |

**Website code:** plain HTML, CSS and JavaScript (ES modules), with **no build step**. Anyone can edit a file and push. Supabase's JS client loads from a CDN.

**Demo mode:** while no Supabase keys are set in `js/config.js`, the site runs fully in the browser with fake data (localStorage). This is used to preview and test everything before the real database exists.

## 4. Architecture

```
Browser (customer / admin)
   │  static files (HTML/CSS/JS)  ←── Cloudflare Pages ←── GitHub (push to main)
   │
   └── supabase-js ──► Supabase
                         ├─ Auth (phone+password, stored as <91phone>@phone.<domain>)
                         ├─ Postgres + Row Level Security (who can read/write what)
                         ├─ RPC functions (coupon lookup, slot counts, cancel, password reset)
                         └─ Storage buckets: reports/, prescriptions/ (private, signed URLs)
```

### Folder layout
```
index.html               app shell (single page, hash routing: #/tests, #/admin …)
css/styles.css           all styling (mobile-first, print styles for invoice)
js/config.js             ← the only file to edit when going live (Supabase URL + anon key)
js/app.js                router, header/footer, page loading
js/store.js              global state: user, settings, catalogue, offers, cart
js/ui.js                 safe HTML templating, formatting, toasts, modals
js/pricing.js            offer / coupon / home-charge / invoice maths (one source of truth)
js/seed.js               fake data (tests, packages, offers, settings, demo users)
js/api/index.js          picks demo or live backend
js/api/demo.js           demo backend (localStorage)
js/api/supabase.js       live backend (Supabase)
js/pages/*.js            public + customer pages
js/pages/admin/*.js      admin pages
js/vendor/supabase.js    pinned copy of the Supabase client (npm run vendor)
supabase/migrations/…_init.sql  the database: tables, security rules, server-side pricing, functions, storage
supabase/migrations/…_labs_collectors.sql  labs, collector role, routes, "mark collected"
supabase/migrations/…_referrals.sql  referrers, payouts, who drew the blood, staff incentive rate
supabase/migrations/…_part_payments.sql  payments list on invoices (advance + balance), add_invoice_payment()
supabase/migrations/…_my_tests.sql  attach_prescription(): customers add a prescription to a past booking
supabase/migrations/…_report_after_payment.sql  a report only once the invoice is fully paid; completed only by uploading it
supabase/migrations/…_ghosted.sql  customer ghosted: close unpaid, write off, blacklist, reopen
supabase/migrations/…_no_show.sql  no-show before the visit: advance kept, optional blacklist; payments are final
supabase/migrations/…_partner_lab.sql  GD Labs partner details in settings, for databases seeded before them
supabase/migrations/…_phlebotomist_referrers.sql  referrers can be phlebotomists
supabase/seed.sql        starting catalogue, offers, settings (generated from js/seed.js)
supabase/config.jsonc    local Supabase (Docker) config used for testing
tools/gen-seed-sql.mjs   generates seed.sql   (npm run seed:sql)
tools/test-local.mjs     runs the live tests against local Supabase (npm run test:local)
tests/unit.test.mjs      pricing + demo backend tests (npm test)
tests/live.test.mjs      full backend tests against real Supabase, incl. attack tests
tests/e2e.test.mjs       browser tests in Edge/Chrome (npm run test:e2e)
tests/quality.test.mjs   whole journey, accessibility, layout, keyboard (npm run test:quality)
tools/perf.mjs           load time on a throttled 4G phone (npm run perf)
tools/serve.mjs          tiny local web server (npm start)
tools/screenshots.mjs    phone screenshots for design review
.github/workflows/       keep-alive cron
docs/SETUP.md            step-by-step go-live guide (Supabase + Cloudflare) for the lab owner
docs/ADMIN-GUIDE.md      how to use the admin panel (written)
```

### Data model (Supabase)
| Table | Key fields |
|-------|-----------|
| `profiles` | id (= auth user), name, phone, gender, dob, address, **role** (customer/admin/collector), lab_id, incentive_per_sample |
| `family_members` | user_id, name, relation, gender, age |
| `items` | type (test/package), code, name, category, price, mrp, sample_type, preparation, report_time, includes[], popular, active |
| `offers` | title, discount_type (percent/flat), value, applies_to, item_ids[], **coupon_code** (empty = automatic), min_order, max_discount, start/end date, active, show_banner |
| `bookings` | booking_no (TD1001…), user_id, patient details, collection_type, address, slot_date, slot_time, lat/lng, **collector_id, route_order, collected_at, amount_collected**, **referrer_id, drawn_by**, items (snapshot), subtotal, offer_discount, coupon_code, coupon_discount, home_charge, total, **status**, referred_by, report_path, prescription_path, invoice_id |
| `referrers` | **kind** (doctor/pharmacy/lab/phlebotomist), name, place, phone, incentive_pct (unused), active |
| `payouts` | referrer_id **or** staff_id, period from/to, amount, paid_on, mode, note |
| `invoices` | invoice_no (INV-YYMM-0001), booking_id, patient snapshot, items, discounts, **extra_discount (₹/%) + note**, home_charge, total, payment_status, payment_mode |
| `settings` | single row of JSON: lab info, fees, slots, testimonials |

### Security rules (Row Level Security)
- Anyone can read active tests, packages, public offers and settings
- Customers can read and write **only their own** profile, family members, bookings, invoices and files
- Customers **cannot** change their own role, edit a booking after placing it (only cancel it), or see other people's coupon codes or data
- **Server-side pricing**: for customer bookings the database recalculates every price from the catalogue, offers, coupon and home-collection rule. It also checks the date range, the address and the optional slot limit, so prices can't be faked from the browser.
- **Collectors** can read only the bookings assigned to them, and can only change those to "sample collected" (with time and amount). They cannot see prices in the catalogue editor, other bookings, customers or reports
- Referrers' incentive %, phone numbers and all payouts are admin-only; customers see only names and places in the checkout picker. A booking can only name an active referrer from the list, and customers can't say who drew the blood
- Staff can't change their own per-sample rate, role, phone or lab
- Only admins can edit the catalogue, offers, settings, booking status, invoices and reports
- The `service_role` key is **never** used in the website or committed to this repo. Only the public `anon` key goes in `config.js`, which is safe by design.

### Design system
Apple-inspired, applied with the `audit-suite` design plugins (emil-design-engineering, make-interfaces-feel-better, Vercel web interface guidelines):
- System font stack (SF on Apple devices), near-black ink `#1d1d1f` on `#f5f5f7`, one teal brand colour, frosted sticky header, segmented control for tabs
- Depth from layered transparent **shadows instead of borders**; concentric radii; `tabular-nums` on all prices; balanced headings
- Motion: ease-out, 150–250 ms, `scale(.97)` on press, staggered hero entrance; **everything disabled under `prefers-reduced-motion`**; hover effects only on mouse devices; no `transition: all`
- Touch: 44 px tap targets, 16 px inputs (no iOS zoom), safe-area insets, `touch-action: manipulation`, modals don't scroll the page behind them
- Accessibility: skip link, visible focus rings, `aria-live` toasts, labelled icon buttons, focus returns to the opener when a dialog closes
- Fixed z-index scale; long lists use `content-visibility` to stay fast on low-end phones
- **Header and footer (redesign):** the header has the logo (transparent, no tile), plain text links with the current page underlined, the phone number on wide screens, cart, Log in and a Book a test button; over the home hero it takes the hero's colour. The frosted glass is a layer behind the header so the phone menu can cover the screen. The phone menu is a sheet with big links, the account below and call/WhatsApp buttons at the bottom. The footer is deep teal like the hero: about and contact buttons, Explore / Your account / Contact lists, a card per lab with directions, and the registration number.
- **Home page (redesign):** solid colours only, no neon, glows or gradient text. A deep-teal hero with faint ECG-paper squares and a heartbeat trace behind the report card, a thin ring with one dot travelling round it, the card leaning a little toward the mouse, the hero numbers counting up once; the header takes the hero's colour while over it. Interactive, following Emil Kowalski's rules (motion only answers what the user does; no scroll fade-ups; the entrance plays once per visit): live search suggestions under the hero search (an ARIA combobox: arrow keys, Enter, Escape), a "What would you like to check?" picker (tabs with arrow keys; add tests to the cart right there), a FAQ whose answers come from the settings, and swipeable rows of packages and tests on phones. Whole test cards open the test. Category icons drawn for thyroid, kidney, vitamins, infections, genes, bones, lungs, pills, cancer markers and pregnancy. Under reduced motion all of it stands still and fades only. Checked against the UI/UX Pro Max rules: the empty search box lists recent searches (this device only, at most 4, with a “Clear recent searches” option, since a family phone is shared) and the most-booked tests; the phone swipe rows also have previous / next buttons; the concern picked last stays selected for the visit; adding to the cart names the test and the cart total, bumps the cart badge and gives a short vibration on phones; toasts sit above the cart bar, and the WhatsApp bubble hides while the suggestions are open. Redesigned again as a booking desk (UI/UX Pro Max pattern: hero, proof, offer, a short path to book): the hero's right side is a real “Book a home visit” form (pick one of the popular checkups, the total follows, Continue adds it to the cart); a proof strip under the hero (years, patients, 24 h reports, and GD Labs, which links to gd-lab.com); most-booked tests became the first tab of the concern picker; a three-step “How it works” line; offers as coupons with a Copy button; a category grid with counts; the FAQ beside its heading; lab cards and the header say whether the labs are open now (read from the daily timings, India time); the footer opens with a “Not sure which test you need?” call / WhatsApp band; and on phones a bottom dock (Call, WhatsApp, Book a test or the cart) replaces the chat bubble and the cart bar on browsing pages. On phones the hero is shorter: a smaller headline and one swipeable row of quick chips, so the booking card's heading and first checkup show on the first screen. **Inside our labs** gallery: the owner's own photos from Admin → Settings → Lab photos (stored in a public `site` bucket, shrunk in the browser before upload), with a link to each lab's Google Maps page. Until there are any, it shows four AI-made sample pictures, each marked “Illustration”. Google Maps photos are not copied, since Google's terms don't allow storing them. The dashboard flags packages with no tests listed and links to them, and the package editor lists the tests already chosen first. Tightened after a review: the phone proof strip is one row of three figures; the GD Labs section is one compact card (two figures and the accreditation names); only one item is the Bestseller, chosen with a star in Admin → Tests & packages (it asks before moving the label; stored as `settings.bestseller_id`); sale notes use the same green as the discount; shorter concern labels keep the picker on one line; the desktop headline fits two lines; coupons show the title and one line of terms; the labs (map, open now, address, directions, a tab per lab) sit beside the FAQ instead of a separate section; on phones the category grid shows the main seven and All, with the name under the icon. Motion pass (Emil Kowalski's rules): Add → Added and the dock's cart line change with a 200 ms blur crossfade (Web Animations, opacity only under reduced motion), and Add / Added keep one width so the price beside them never moves; the two hero chips come in once and then stay still (no endless float beside the form); the booking card enters in 400 ms with no delay; switching labs fades the panel; the hero Search button says “Searching…” while the results load. Scroll animations, chosen by the owner (each band its own entrance, played once, plus scroll-linked touches), replacing the earlier no-scroll-reveal rule: the proof figures and GD Labs figures count up; the concern tabs slide in one by one; coupons draw their tear line and stamp the badge; package cards rise and the old price is crossed out in front of you; the How it works line fills as you scroll and each step lights up when reached; lab photos are revealed with a wipe and drift a little inside their frames; accreditation tags pop in; category tiles ripple diagonally; the labs card slides in beside the questions. On desktop the hero's words fade as you scroll away while the booking card stays solid and lags slightly. All under 0.75 s, small distances, ease-out; nothing is hidden unless the page script runs; reduced motion turns every entrance into a fade and switches the scroll-linked effects off; browsers without scroll-driven animations get a timed version of the How it works line. Each card, tile and heading starts its own entrance when a quarter of it is on screen (not when its section first touches the bottom edge, which on phones played the animation before anything could be seen); several arriving together are staggered in reading order; the rest of a sideways rail shows with the first card. The heartbeat trace runs under the hero search on the left, where the booking card no longer covers it. **Book with a prescription** (all four big Indian lab sites, Healthians, Redcliffe, Orange Health and Tata 1mg, put it on the first phone screen): the first hero chip, *Have a prescription?*, and a button in the footer help band open checkout without tests (`#/checkout?rx=1`): the prescription is the first, required step; the side panel says what happens next; the cart is kept for another booking. The database accepts a booking with no tests only with the customer's own uploaded prescription, priced at ₹0 with no home charge or coupon (migration 12). The dashboard lists them (*prescription bookings to read*), the booking page says what to do, and **Set the tests** (or **Change tests**, until the invoice exists) prices the tests from the catalogue like checkout. Customer pages, the WhatsApp messages and the collector's list say *From your prescription* until then. Motion pass on the booking path: removing a test from the cart slides the rows below up into its place (FLIP, 240 ms ease-out) and a new total crossfades (cart coupon, checkout home ↔ lab); fields that appear from a choice (someone else, address, lab address) fade in with a 4 px drop in 180 ms; a new day's time slots fade in; the chosen prescription is shown back as a thumbnail with its size. Kept still on purpose: the admin test pickers (used many times a day; speed first). Reduced motion keeps the fades and drops the movement. The phone dock gained **Reports** (to My tests & reports, through login if needed), since returning patients mostly come back for a report (Redcliffe and Tata 1mg keep Reports in their bottom bar); its Book button reads “Free home visit” so it fits a 360 px phone. On laptops the hero chips stay on one row: the prescription action and the main searches (four from 960 px, five from 1200 px); phones still swipe through all of them. **Referred by is staff-only** (owner's decision): checkout no longer asks it, and the database drops any referrer or typed name sent with an online booking (migration 13; demo mode the same). Staff set it on the walk-in form or inside the booking, where the picker has **+ Add a new referrer…**: the referrer dialog opens (prefilled with a typed name if the booking has one), saves them to the list and links them; cancelling puts the previous choice back.

## 5. Phases

Each phase ends with a commit to `main` and a short check against its acceptance criteria.

### Phase 0: Planning & repository ✅
- [x] Research competitors and free hosting
- [x] Agree scope: India (₹), home collection, phone + password login, all features, placeholder branding and fake data
- [x] Write this plan
- [x] Create the public GitHub repo with description and topics

### Phase 1: Foundation (core code, no UI yet) ✅
- [x] `config.js`: demo/live switch
- [x] `ui.js`: auto-escaping HTML templates (prevents XSS), currency and date formats, toasts, modals, confirm dialogs
- [x] `pricing.js`: automatic offers (best offer wins), coupons (min order, max cap, expiry), home collection fee and free-above amount, invoice extra discount
- [x] `seed.js`: ~70 tests across 14 categories with realistic Indian prices (since replaced by the lab's real list, see below), 10 health packages, 5 offers/coupons, lab settings, 11 demo customers, ~40 bookings spread over the last 45 days and the next 6
- [x] `api/demo.js`: full demo backend, including generated sample report PDFs
- [x] `api/supabase.js`: live backend with the same functions
- [x] `store.js`: global state and cart

**Done when:** pricing maths gives the correct totals for sample carts, and the demo backend can create, read and update every object type.
✔ Verified by `npm test` (15 unit tests covering pricing, permissions, and the booking and invoice flows). The tests caught and fixed one bug: customers could set their own booking status.

### Phase 2: Public website ✅
- [x] App shell: header (logo, nav, cart count, login/user menu), footer, mobile menu, demo-mode banner, hash router with page-ready marker
- [x] Home page: hero with search and quick chips, offer banners, popular packages, most-booked tests, categories, how it works, testimonials, contact and map
- [x] Tests listing: smart search (understands words like "sugar", "cholesterol", "fever"), type tabs, category chips, sort; shareable URLs
- [x] Test / package detail page: sample, report time, preparation, fasting warning, included tests with savings, "also in these packages", related tests
- [x] Packages page with audience filter (Women, Seniors, Diabetes…)
- [x] Offers page: auto offers, public coupons with copy button; secret coupons stay hidden
- [x] Contact page (map, timings, call/WhatsApp)
- [x] Floating WhatsApp button; sticky "View cart" bar
- [x] Placeholder logo (SVG) + PNG app icons (`tools/make-icons.mjs`), PWA manifest
- [x] **Home collection shown as ~~₹100~~ FREE** everywhere (owner's request)
- [x] **Whole-rupee prices**: discounts are rounded to whole rupees in both the browser and the database, so prices never show as ₹1,999.20

**Done when:** a visitor on a phone can find "Thyroid", see the offer price and add it to the cart.
✔ `npm run test:e2e`: 15 browser tests (including accessibility and reduced-motion checks) (Microsoft Edge) covering every page on desktop and a 375 px phone, with checks for JS errors and horizontal overflow. `tools/screenshots.mjs` captures phone screenshots for design review. Issues found and fixed during review: hero/footer text touching the screen edge on phones, 3 px overflow on the offers page, the WhatsApp button covering card buttons, a listener leak on the offers page, and the price/Add button too far down on phones.

### Phase 3: Customer login & booking ✅
- [x] Register / login (phone + password, validation for Indian mobile numbers, show/hide password, "forgot password" via WhatsApp to the lab)
- [x] Cart page with live price summary, "already included in package" hints, coupon box with tap-to-apply public coupons (remembered across reloads and the login detour)
- [x] Checkout: patient (self / family / new, optionally saved to family), home or lab, address (optionally saved), date strip (today to +14 days), preferred-time grid (past times disabled; no overbooking limit by default), coupon, prescription upload, referring doctor, notes
- [x] Booking confirmation screen with booking number, fasting reminder and a WhatsApp message to the lab
- [x] Redirect back to checkout after login (only in-app redirects are allowed)

**Done when:** a new user registers, books a home collection with a coupon, and sees the confirmation.
✔ `npm run test:e2e` (18 tests) runs the full flow on a phone-sized browser: package + included test → overlap hint → invalid and valid coupon → register → checkout validation → booking for a new family member → confirmation → saved data checked (pending status, coupon, free home collection, family member, address). Also verified on the **real local Supabase**: sign-up, hidden coupon, prescription upload and server-side pricing. `npm test` adds slot-time tests (past slots today can't be booked).

### Phase 4: Customer dashboard ✅
- [x] My bookings: summary tiles, upcoming / past tabs (missed, never-collected bookings move to past), status timeline
- [x] Booking detail: items, amounts, cancel (with confirmation), download report, view prescription, view invoice (paid/unpaid, extra discount), book again, WhatsApp the lab about this booking
- [x] Family members (add / edit / delete)
- [x] Profile (name, gender, date of birth, email, address; phone is the login ID and changed only by the lab) and change password (current password checked first)

**Done when:** a customer can see the full history, download a report, and open an invoice.
✔ `npm run test:e2e` (21 tests) covers tabs, report download, invoice, cancel, book again, family CRUD, profile and password. `npm run test:local-ui` (new) runs the customer flows in a real browser against the **local Supabase**: register → hidden coupon → checkout priced by the server (₹425) with prescription upload → dashboard → cancel → family → profile → password change → login with the new password.
Code review (engineering plugin) found and fixed: a retry after "slot is full" saved the new family member twice and re-uploaded the prescription; stale unconfirmed bookings stayed under "Upcoming"; the report tab kept a link back to the site (`window.opener`); an invalid coupon could only be removed from the cart; duplicated patient helpers (now `js/people.js`). Noted for later: only the browser blocks booking a time slot that has already passed today.

### Phase 5: Admin panel ✅
- [x] Admin-only route guard (`#/admin/*`; the database enforces the same rules through RLS)
- [x] Dashboard: stats, "Needs attention" (to confirm, waiting for report, missed), today's visits, latest bookings with one-tap next step
- [x] Bookings list: status chips with counts (incl. "Remaining" = not completed or cancelled), when / type filters, search by name, phone or booking no., quick status change, filters kept in the URL
- [x] Booking detail: status steps and buttons (restore, undo completed, cancel with confirmation), WhatsApp templates (confirmation, collector on the way, report ready), report upload with "mark completed" in the same save, prescription view, admin notes, price-change warning, Google Maps link
- [x] New walk-in / phone booking: phone lookup fills the customer's details and links the booking to their dashboard; "Walk-in" time
- [x] Tests & packages manager: inline price/MRP edit, show/hide, popular, add/edit form (packages pick their included tests and show what they cost separately), duplicate-name check, delete blocked while a test is in a package, bulk % price change with rounding
- [x] Offers & coupons manager: live / scheduled / expired badges, on/off switch, validation (code format, unique code, ≤ 100 %, end after start)
- [x] Customers list: search, booking counts and value, WhatsApp, new booking, password reset (random temporary password sent by WhatsApp)
- [x] Settings editor: lab info, home collection fee and free rule, slots, optional slot limit (0 = no limit), days ahead, pathologist, report footer, testimonials
- [x] How-to for the lab: [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md)

**Done when:** the admin can change a price, launch an offer, take a walk-in booking and mark it completed.
✔ `tests/admin.test.mjs` (11 browser tests, demo mode) covers each screen end to end, including the customer side (a hidden test disappears, a new coupon works at checkout, a reset password logs in). `npm run test:local-ui` now also runs the admin against the **real local Supabase** (12 flows): admin login, walk-in linked to the customer, status change, bookings search, price edit saved through RLS, password reset RPC. GitHub Actions (`.github/workflows/tests.yml`) runs every suite on each push, including a Supabase in Docker.
Code review and tech-debt pass (engineering plugins) found and fixed: hosted Supabase returns at most 1000 rows per request, so admin lists would silently drop older bookings (now paged with `fetchAll`, unit tested); dialogs stayed open after navigating and blocked clicks; a test could be added twice under the same name; "No fasting needed" showed a Fasting tag (`needsFasting`, in `js/items.js`); report upload and "mark completed" were two separate saves; settings accepted an invalid email; the status filter changed shared state while counting. Noted for later: admin lists load all rows into the browser (fine for many thousands of bookings; move counts to SQL if it ever gets slow).

### Phase 6: Invoices ✅
- [x] "Create invoice" dialog on the booking page: charged price per line, add tests done at the visit, home charge, extra discount (₹ or %) with a required reason, payment status and mode (required when paid), live total
- [x] The invoice keeps its own copy of the lines, so editing prices never changes the customer's booking
- [x] Printable invoice page `#/invoice/:id` (A4 letterhead, amount in words in Indian numbering, paid/unpaid stamp) that saves as PDF via the browser
- [x] WhatsApp share of the invoice summary (with a link when the patient has an account)
- [x] Invoices list: this month / last month / 30 days / all / custom dates, paid/unpaid filter, search, totals (billed, collected, due, discounts), mark paid, CSV export for the accountant
- [x] Edit an invoice; delete an unpaid one made by mistake (paid invoices can't be deleted; numbers are never reused)
- [x] Dashboard: "completed bookings without an invoice" and "unpaid invoices" under Needs attention
- [x] Customer can view and print their own invoice

**Done when:** an invoice with an extra discount prints correctly on A4 and on a phone.
✔ Checked with a printed A4 PDF and a 375 px phone screenshot. Tests: unit (amount in words, invoice lines, periods, India-time dates, WhatsApp text, demo create/edit/delete rules), `admin.test.mjs` (create with an edited price, an added test, discount and payment; list filters, mark paid, CSV; delete and re-bill; another customer can't open it), `test:local` (same rules against Postgres + RLS) and `test:local-ui` (invoice made in the browser on the real database; the customer sees only their own).
Review fixes: `render()` printed commas between list items (also visible in the walk-in search results); invoice totals could go negative with a large coupon; "collected this month" used UTC instead of India dates; two admins creating the same invoice now get a clear message.

### Phase 6A: Two labs, collector app & routes ✅
- [x] Migration: `collector` role, booking columns (collector_id, route_order, lat/lng, collected_at, amount_collected), RLS and a trigger so collectors can only mark their own stops collected
- [x] Admin: create collector accounts; assign/reassign from the bookings list and booking detail; reorder a day's route
- [x] `/collector` view (phone-first, installable): today/tomorrow tabs, stops in order, call / WhatsApp / Navigate, "Mark collected" with amount and payment mode
- [x] "Open full route" in Google Maps (multi-stop directions link, no API key)
- [x] "Use my location" at checkout (browser geolocation, optional)
- [x] Live tests: a collector cannot read unassigned bookings, change prices or set any status other than "sample collected"

- [x] Two labs (Falakata, Jateswar): lab cards with maps and directions on the contact page, lab choice at checkout and walk-in, labs editor in Settings (exact map pins / Maps API can come later)

**Done when:** the admin assigns three home visits, the collector opens the route on a phone, and marking a stop collected shows up on the admin dashboard.

### Phase 6B: Referrals & staff incentives ✅
- [x] Migration `20261224000000_referrals.sql`: `referrers` (doctor/pharmacy/lab), `payouts` (to a referrer or a staff member), `bookings.referrer_id` and `drawn_by`, `profiles.incentive_per_sample`; admin-only RLS; `public_referrers()` returns names only; a trigger accepts only listed, active referrers and copies the name; collectors are recorded as the one who drew the blood
- [x] Admin **Referrals** page with three tabs: Referral report, Staff incentives, Referrers (add, edit, hide; incentive % with an NMC warning for doctors)
- [x] Referrer picker (Doctors / Pharmacies / Labs / someone else) at checkout and walk-in; change it in the booking
- [x] "Sample drawn by" on the walk-in form and booking detail; filled in automatically for collectors' home visits
- [x] Reports by period and type: billed from paid invoices (without home charge), incentive due, payments, balance; print and CSV; link typed names to a referrer
- [x] Tests: unit (report maths, typed-name grouping, staff counts), browser (picker, report, payments, staff tab, phone layout), live (customers can't read referrers or set `drawn_by`, staff can't raise their own rate)

**Done when:** the report for last month matches the paid invoices of referred bookings, and a customer cannot see any incentive %. ✔

### Phase 6C: Google Business profile & reviews ✅
- [x] Settings → Labs: Google review link and Maps place link for each lab (https only)
- [x] "Rate us on Google" on home, footer, contact page (per lab card, with "Photos & reviews") and completed bookings (shown only when a link is set)
- [x] "Ask for a Google review" WhatsApp template for the admin; review link at the end of the "Report ready" message
- [x] schema.org `MedicalBusiness` JSON-LD, one per lab, built from settings
- [x] `docs/SETUP.md` section: create and verify the free Google Business Profile, copy the review link

**Done when:** a completed booking shows the review button, and Google's Rich Results Test accepts the structured data (check after go-live, when the site has a public address).

### Phase 6D: Reports, part payments & My tests ✅
Feedback from the lab: there was no place to upload reports per patient or for patients to see them all; and the patient usually pays an advance at the blood draw and the rest when collecting the report.
- [x] Migration `20261225000000_part_payments.sql`: `invoices.payments` (date, method, note, amount) and `amount_paid`; status **unpaid / partial / paid** derived by a trigger, which refuses overpaying, future dates and bad amounts; existing paid invoices become one payment; `add_invoice_payment()` (admin only) adds a payment atomically
- [x] Invoice form: **Paid now** (advance, full amount or nothing; pre-filled from a collector's home visit); **Record payment** for the balance, from the booking, invoice page or invoices list; notes fill in ("Advance at blood draw", "Balance at report pickup")
- [x] Invoice page: Part paid stamp, each payment printed, Paid and Balance due; WhatsApp text and customer views show the balance; dashboard counts money by the date it came in
- [x] Admin **Reports** page: samples waiting for a report with upload from the list, uploaded reports with search, view and replace; "report ready" WhatsApp with the balance due; reminder on the booking page to collect the balance before handing over the report
- [x] **No report until the bill is fully paid** (lab rule): the upload is replaced by "Collect the balance" / "Create the invoice" on the booking and Reports pages; the database refuses `report_path` on a booking whose invoice isn't paid (migration `20261227000000_report_after_payment.sql`, trigger `report_needs_payment`). Referral and pharmacy incentives count only fully paid invoices.
- [x] **No "Mark completed"**: a booking is completed only by uploading its report; "Upload report" replaces the button and stays disabled until the invoice is fully paid. The database refuses `completed` without a report and a paid invoice, and refuses creating a booking as completed.
- [x] **Customer ghosted**: close a collected-but-unpaid booking as *Closed – unpaid*; the advance stays, the rest is written off (`invoices.written_off`); the number can go on a **blacklist** (no online booking, warning on walk-ins); **Reopen** undoes everything; Customers page lists and removes blacklisted numbers (migration `20261228000000_ghosted.sql`: `ghost_booking()`, `reopen_booking()`, `check_blacklist` trigger, admin-only `blacklist` table)
- [x] **No-show + tidier closing actions** (after research: Square refunds or keeps a deposit when an appointment is marked a no-show; QuickBooks writes off only the unpaid part of a part-paid invoice; clinics flag repeat no-shows rather than the first): a new **No-show** status for a booking nobody came for (before the sample), with the advance **kept as a no-show charge** (default) or **refunded** (taken off the invoice; payments can't be negative); the rest is written off; the lab notes record it (migration `20270104000000_no_show.sql`: `no_show_booking()`, `reopen_booking()` also reopens a no-show to *Confirmed*). The booking page's big button is always the next real step (Create invoice / Record payment · ₹… due instead of a greyed-out Upload report); **Didn’t show up…**, **Didn’t pay…** and **Cancel booking** sit under it as small links. Both closing dialogs show the number's history (*First time*, or *2nd time* with links), and **Blacklist** is ticked by default only for repeats or when nothing was paid after a draw. Blacklist warnings say *missed a booking* when nothing is owed. Bookings filters **No-show** and **Unpaid**.
- [x] **Payments are final; simpler admin**: no refunds (a no-show keeps any advance; a recorded payment can't be removed or changed and a paid invoice can't be deleted, checked by the database too). Admin pages drop the shop links and site footer; the menu starts with New booking, then the day's work, then Setup; the dashboard is **Today** (four numbers, To do, today's visits); list rows always show the real next step (Create invoice, ₹… due, Upload report), never a greyed-out button; a booking shows only the WhatsApp message for its step, the rest folded.
- [x] **One queue, one next step** (design in [docs/ADMIN-DESIGN.md](docs/ADMIN-DESIGN.md)): the menu is five places (Today, Home visits, Money, Patients, Setup; Referrals, Offers and Settings become tabs). **Today** replaces the dashboard, bookings and reports pages: tabs by next step (Confirm, Collect, Set tests, Take payment, Upload, Send, All) with counts, each row ending in its step's button. Every booking has one next step worked out in one place (`js/stage.js`): Confirm → Sample taken (who drew it and what was paid) → Take ₹… → Upload report → Send on WhatsApp → Done. **No separate invoice step**: the bill makes itself from the booking when money is first taken, or at upload; **Edit bill** stays for special prices and extra tests. The booking page is one sheet: header with the step button and the step's WhatsApp, the bill and report side by side, everything else folded under Details. Migration `20270105000000_simple_admin.sql` adds `report_sent_at` (customers can't set it).
- [x] **Money: profit, expenses, rent & salaries, service fees** (design in [docs/MONEY-DESIGN.md](docs/MONEY-DESIGN.md)): every Money tab opens with *Received − Expenses − Rent & salaries − Service fees = Profit* (cash basis, by the day money moved). **Expenses** (categories, CSV; **+ Add cost** on a booking shows its margin). **Rent & salaries**: lines set up once, Pay each month, advances, overdue flag (also on Today). **Service fees** replace referral incentives: only for work done, ₹ per sample drawn (staff, phlebotomists) or collected (a pharmacy collection point, *Taken by a partner* on the booking); never a % of the bill and never anything to doctors or labs (NMC), enforced by the database; the referral report is a count only. Migration `20270106000000_money.sql`.
- [x] **Confirm dialog with Referred by**: confirming a booking (booking page, bookings list, dashboard) opens a check of the patient, visit, tests and total with the **Referred by** picker (list, someone else, or + Add a new referrer…, prefilled from a typed name)
- [x] **Home page redesign + GD Labs partner**: new hero (gradient, a picture of a booking, a report and a WhatsApp message, built in CSS), a "Why book with us" strip under it, and a **reference-lab partner** section. It covers GD Labs' published network figures, quality points and accreditations in our own words, credits them and links to gd-lab.com, and uses no logo (the lab is a GD franchise, so the name is fine; a logo can be added if GD sends one). Stored in `settings.partner` and shown or hidden from Admin → Settings. The testimonials section hides when empty.
- [x] **Live admin lists** (Supabase Realtime, free tier): the dashboard, Bookings, Reports, Invoices, Routes and booking pages redraw off-screen and swap in (same scroll and focus) when a booking or invoice changes; "New booking: name" toast; a Refresh pill instead while typing or in a dialog. RLS applies to the events (migration `20261231000000_realtime.sql` adds the tables to the `supabase_realtime` publication). Demo mode uses changes from other tabs
- [x] **Google reviews** of the Falakata lab on the home page via the official Places API (New): free ID-only Text Search (place ID cached), then Place Details for the rating and up to 5 reviews, loaded when the section nears the screen, author credits and a Google Maps credit; falls back to the lab's own testimonials, else a "Rate us on Google" invitation. Key and optional place ID in Admin → Settings; quota cap of 30/day keeps it free (docs/SETUP.md). Made-up demo testimonials removed. Reviews are never scraped or copied (Google's terms)
- [x] Admins see the public site without the shop: no cart or customer pages; "Book for a patient" opens New booking with the test added
- [x] Customer **My tests** tab: every past test as an order card (date, total, patient, tests) with **Download report**, **Invoice** and **Prescription**; add or replace a prescription later (migration `20261226000000_my_tests.sql`, `attach_prescription()`); staff can attach one from the booking page
- [x] Tests: unit (payment maths and notes, demo rules, prescription ownership), browser (advance then balance on an invoice, record payment from the list, Reports page upload and WhatsApp, My tests with download, invoice and prescription upload), live (trigger refuses bad payments even with the service key, customers can't add payments, prescription only on own bookings), axe on the new pages

**Done when:** the lab bills an advance at the blood draw, uploads the report from the Reports page, records the balance at pickup, and the patient finds the report, invoice and prescription together under My tests. ✔

### Phase 7: Supabase backend ✅
- [x] Migration `supabase/migrations/20261222000000_init.sql`: tables, sequences (booking and invoice numbers), triggers (auto-create profile, protect role/phone, **server-side price recalculation**), RLS policies, RPCs (`get_coupon`, `slot_counts`, `cancel_booking`, `admin_reset_password`), private storage buckets with type and size limits, and their policies
- [x] `seed.sql`: catalogue, offers and settings, generated from `seed.js`
- [x] GitHub Actions keep-alive workflow (`.github/workflows/keep-alive.yml`)
- [x] Tested against a **real local Supabase stack** (Docker, same services as the hosted version)

**Done when:** every API works against real Supabase, and a customer account cannot read another customer's booking.
✔ `npm run test:local`: **40 live tests** covering every API function as a guest, two customers and the admin. Includes **direct-API attack tests** (raw requests that bypass the website: faking prices or status, reading or editing others' data, uploading into others' folders, calling the admin password reset). The suite passes on fresh and reused databases, and with both the classic anon key and the new publishable key format. A deliberately opened security hole was caught by 5 tests, which shows the tests work.
Bugs found and fixed during this phase:
1. A customer could set their own booking status, for example to "completed" (fixed in code and blocked by database rules)
2. The role-protection trigger would also have blocked the "make admin" SQL step (fixed: it only restricts logged-in customers)
3. Admin walk-in bookings could be saved as online bookings if the profile wasn't loaded yet (fixed)
4. Customer-supplied prices were trusted (fixed: the database now recalculates them; demo mode does the same)

### Phase 8: Testing & polish ✅
- [x] Browser tests (Playwright + Edge/Chrome, demo mode): one patient's whole journey in a single test (register → book → admin confirms, collects, uploads the report, bills it paid → patient downloads the report and sees the paid invoice), plus the existing tests for price changes and offer/coupon maths (`npm run test:quality`, `npm run test:e2e`)
- [x] Every page checked at **360 px** and **1280 px** as guest, customer, admin and collector: nothing scrolls sideways (automated), and screenshots reviewed by eye
- [x] Security in live mode: the 52 live tests include direct-API attacks: reading others' data, making yourself admin, faking prices or status, setting who drew the blood, raising your own incentive (all fail)
- [x] Accessibility: **axe-core finds no WCAG 2.2 A/AA problems** on any page at either size. Fixed: text contrast (pink tags and codes, WhatsApp buttons, counts, dimmed finished visits), links inside sentences now underlined, button names that match their visible text, an invalid ARIA role, dialogs keep Tab inside and Escape closes only the top one, the phone and account menus give focus back when closed
- [x] Performance, measured with `npm run perf` (home page, first visit, phone CPU 4× slower, live mode):

  | | First paint | Largest paint | Test cards shown |
  |---|---|---|---|
  | Before, 4G | 1.7 s | n/a | 4.0 s |
  | **After, 4G** | **0.55 s** | **1.45 s** | **2.1 s** |
  | After, slow 4G | 0.75 s | 2.5 s | 3.2 s |

  Largest paint is inside Google's "good" limit (2.5 s) on 4G. What changed: the Supabase client is a pinned copy served with the site (was ~11 files from a CDN, unpinned `@2`); every start-up file is preloaded at once; visitors who aren't signed in get the catalogue straight away, while the client loads; the first page's code loads alongside the data; the header is in the HTML, so the first paint isn't blank; home sections below the first screen are laid out only when reached; star ratings are icons (star characters needed a slow font fallback); system font first in the font list. The original "under 1 s" target holds for the first paint; the full page needs the data from Supabase, so ~1.5 s is the realistic figure

**Done when:** all tests pass in CI and the site is usable by keyboard and on a small phone. ✔

### Phase 8A: Costs window & stock ✅
- [x] After each report upload, a costs window: who took the sample (lab staff, or a phlebotomist / pharmacy partner paid per sample via Service fees), materials used (suggested from the tests: EDTA for haematology and HbA1c, citrate for clotting, fluoride for sugar, serum for the rest, urine/stool/sputum containers, needle and swab for blood, rapid kits by test), and an optional charge from another lab. **Later** is allowed; Today counts reports this month without costs
- [x] Doctors and referrers are never paid (NMC rules): no "doctor booking charge" or "referral charge", referrals are only counted
- [x] Money → Stock: count per item per lab (a ledger of purchases, uses and corrections), Low badge and a reminder on Today, Buy stock records a Materials & kits expense, corrections can be undone, items can be added and edited
- [x] Database: `inventory_items`, `inventory_moves`, `bookings.costs_checked_at`, RPCs `save_booking_costs` and `restock`; admin only (RLS), customers can't call them (live tests)

### Phase 8B: Phlebotomists ✅
- [x] The admin adds phlebotomists (Home visits → Add phlebotomist): each gets a login, shown with their name
- [x] At confirm: **Who will take the sample?** Me, a phlebotomist (sees it in their app) or a pharmacy collection point (no login)
- [x] The fee for whoever took the sample is typed on each booking in the costs window, with the booking's profit shown; Service fees adds them up and pays them
- [x] Phlebotomist app: **My visits** and **My earnings** (samples, fee for each, paid, due). They see only their assigned visits, through `my_visits()` and `my_earnings()`: no lab notes, referrer, prescription, report or bills
- [x] Passwords need at least 8 characters (sign-up, change password, admin reset, database)

### Phase 9: Go-live & handover
Done together with the lab owner, using **his** accounts.
- [ ] `docs/SETUP.md`, step by step with what to click:
  1. Create a free Supabase account and project (region: Mumbai)
  2. SQL editor → run every file in `supabase/migrations/` in name order (the list is in [docs/SETUP.md](docs/SETUP.md)), then `supabase/seed.sql`
  3. Authentication → Email provider → turn **off** "Confirm email" (leave "Secure password change" off too; the site checks the current password itself)
  4. Copy the Project URL and anon key into `js/config.js` and push
  5. Register on the site with the owner's phone, then run one SQL line to make it **admin**
  6. Cloudflare Pages → connect the GitHub repo → deploy (no build command)
  7. GitHub → Settings → Secrets → add `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the keep-alive job
- [x] `docs/ADMIN-GUIDE.md`: daily workflow (written with Phase 5; invoices, collectors, referrals and reviews added with Phases 6–6C)
- [x] Real price list: 399 tests in 22 categories and 30 packages (INR), each with a short description shown under its name (`tools/catalog-source.txt` → `node tools/build-catalog.mjs` → `npm run seed:sql`). Spelling fixed; one exact duplicate (Toxoplasma IgM) dropped; no MRP on the list, so no strike-through prices; report times and package contents are blank until the lab fills them in (the site hides them, and package pages offer "ask us on WhatsApp for the test list")
- [ ] Confirm with the lab: what each package contains; report times; near-duplicates with different prices (e.g. two Peripheral Blood Smear prices, several urine protein/albumin ratios); the "GD" names and 2022 festival package names; fasting advice for packages
- [ ] Replace the sample offers (winter sale, vitamin week, FIRST100, SENIOR15) with the lab's own
- [ ] Replace placeholders: real lab name, logo, address, phone, pathologist, registration number
- [ ] Go-live checklist and a test booking end to end, including a quick look on the owner's and a collector's own phones

### Phase 10: Later (optional, may cost money)
| Idea | Cost |
|------|------|
| Custom domain (e.g. `talukderdiagnostics.in`), connected to Cloudflare Pages | ~₹600–900/yr |
| Automatic WhatsApp messages (booking confirmed, report ready) via the WhatsApp Business API | Per-message fees |
| SMS OTP login / forgot password | ~₹0.15–0.25 per SMS |
| Online payment (Razorpay / UPI) | ~2% per transaction |
| Live collector GPS tracking for customers ("collector is 5 min away") | Free tier possible, more dev work |
| Supabase Pro (no pausing, daily backups) once the business grows | $25/month |

## 6. Risks & how they're handled

| Risk | Mitigation |
|------|-----------|
| Supabase free project pauses after 7 days of no use | GitHub Actions ping every 3 days; real daily use also keeps it awake |
| Forgotten passwords (no SMS) | Admin resets the password from the Customers page |
| Customer tampers with prices in the browser | No money is taken online; the admin reviews the invoice; booking detail flags price mismatches |
| File storage fills up (1 GB is about 3–5k PDF reports) | Show usage in the guide; old reports can be archived or deleted |
| No automatic backups on the free tier | Monthly manual export (CSV / SQL dump) explained in the admin guide |
| Public repo | No secrets in code. The anon key is public by design; the service key is never committed |
| Patient data privacy | Private storage buckets, signed links that expire after 10 minutes, strict RLS |

## 7. Accounts & ownership

| Account | Owner |
|---------|-------|
| GitHub repo | Developer (can be transferred to the lab owner later) |
| Supabase project | **Lab owner** (his own free account) |
| Cloudflare Pages | Lab owner (recommended) or developer |
| Domain (later) | Lab owner |
