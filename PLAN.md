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
  - Date and **time slot**, with slot capacity limits for home collection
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
- **Settings**: lab name, phone, WhatsApp, address, timings, map, home collection fee (shown struck out when free), free rule (0 = always free, ₹X = free above X, blank = always charged), time slots and capacity, pathologist name, registration number, invoice footer, testimonials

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
supabase/migrations/…_init.sql  the database: tables, security rules, server-side pricing, functions, storage
supabase/seed.sql        starting catalogue, offers, settings (generated from js/seed.js)
supabase/config.jsonc    local Supabase (Docker) config used for testing
tools/gen-seed-sql.mjs   generates seed.sql   (npm run seed:sql)
tools/test-local.mjs     runs the live tests against local Supabase (npm run test:local)
tests/unit.test.mjs      pricing + demo backend tests (npm test)
tests/live.test.mjs      full backend tests against real Supabase, incl. attack tests
tests/e2e.test.mjs       browser tests in Edge/Chrome (npm run test:e2e)
tools/serve.mjs          tiny local web server (npm start)
tools/screenshots.mjs    phone screenshots for design review
.github/workflows/       keep-alive cron
docs/SETUP.md            step-by-step go-live guide (Supabase + Cloudflare) for the lab owner
docs/ADMIN-GUIDE.md      how to use the admin panel
```

### Data model (Supabase)
| Table | Key fields |
|-------|-----------|
| `profiles` | id (= auth user), name, phone, gender, dob, address, **role** (customer/admin) |
| `family_members` | user_id, name, relation, gender, age |
| `items` | type (test/package), code, name, category, price, mrp, sample_type, preparation, report_time, includes[], popular, active |
| `offers` | title, discount_type (percent/flat), value, applies_to, item_ids[], **coupon_code** (empty = automatic), min_order, max_discount, start/end date, active, show_banner |
| `bookings` | booking_no (TD1001…), user_id, patient details, collection_type, address, slot_date, slot_time, items (snapshot), subtotal, offer_discount, coupon_code, coupon_discount, home_charge, total, **status**, referred_by, report_path, prescription_path, invoice_id |
| `invoices` | invoice_no (INV-YYMM-0001), booking_id, patient snapshot, items, discounts, **extra_discount (₹/%) + note**, home_charge, total, payment_status, payment_mode |
| `settings` | single row of JSON: lab info, fees, slots, testimonials |

### Security rules (Row Level Security)
- Anyone can read active tests, packages, public offers and settings
- Customers can read and write **only their own** profile, family members, bookings, invoices and files
- Customers **cannot** change their own role, edit a booking after placing it (only cancel it), or see other people's coupon codes or data
- **Server-side pricing**: for customer bookings the database recalculates every price from the catalogue, offers, coupon and home-collection rule. It also checks the date range, the address and slot capacity, so prices can't be faked from the browser.
- Only admins can edit the catalogue, offers, settings, booking status, invoices and reports
- The `service_role` key is **never** used in the website or committed to this repo. Only the public `anon` key goes in `config.js`, which is safe by design.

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
- [x] `seed.js`: ~70 tests across 14 categories with realistic Indian prices, 10 health packages, 5 offers/coupons, lab settings, 11 demo customers, ~40 bookings spread over the last 45 days and the next 6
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
✔ `npm run test:e2e`: 13 browser tests (Microsoft Edge) covering every page on desktop and a 375 px phone, with checks for JS errors and horizontal overflow. `tools/screenshots.mjs` captures phone screenshots for design review. Issues found and fixed during review: hero/footer text touching the screen edge on phones, 3 px overflow on the offers page, the WhatsApp button covering card buttons, a listener leak on the offers page, and the price/Add button too far down on phones.

### Phase 3: Customer login & booking
- [ ] Register / login (phone + password, validation for Indian mobile numbers)
- [ ] Cart page with live price summary
- [ ] Checkout: patient (self / family / new), home or lab, address, date (today to +14 days), slot (full slots disabled), coupon, prescription upload, referring doctor, notes
- [ ] Booking confirmation screen with booking number and a WhatsApp share to the lab
- [ ] Redirect back to checkout after login

**Done when:** a new user registers, books a home collection with a coupon, and sees the confirmation.

### Phase 4: Customer dashboard
- [ ] My bookings: upcoming / past tabs, status timeline
- [ ] Booking detail: items, amounts, cancel, download report, view invoice, book again
- [ ] Family members (add / edit / delete)
- [ ] Profile and change password

**Done when:** a customer can see the full history, download a report, and open an invoice.

### Phase 5: Admin panel
- [ ] Admin-only route guard
- [ ] Dashboard with stats and today's list
- [ ] Bookings list with filters, search, quick status change and the "Remaining" filter
- [ ] Booking detail: status buttons, call/WhatsApp templates (confirmation, collector on the way, report ready), report upload, prescription view, admin notes, price-mismatch warning
- [ ] New walk-in / phone booking form
- [ ] Tests & packages manager: table with inline price edit, add/edit form (packages pick their included tests), show/hide, delete, bulk % price change
- [ ] Offers & coupons manager
- [ ] Customers list with search, booking counts and password reset
- [ ] Settings editor (lab info, fees, slots, testimonials)

**Done when:** the admin can change a price, launch an offer, take a walk-in booking and mark it completed.

### Phase 6: Invoices
- [ ] "Generate invoice" dialog: editable line prices, home charge, extra discount (₹ or %) with a reason, payment status and mode
- [ ] Printable invoice page (A4, letterhead) that saves as PDF via the browser
- [ ] WhatsApp share of the invoice summary
- [ ] Invoices list with date range, paid/unpaid filter and totals; mark as paid
- [ ] Customer can view their own invoice

**Done when:** an invoice with an extra discount prints correctly on A4 and on a phone.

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

### Phase 8: Testing & polish
- [ ] Automated browser tests (Playwright + Edge) on demo mode, covering register → book → admin completes → invoice → customer sees report and invoice; admin price change; offer and coupon maths
- [ ] Manual check on mobile sizes (360 px) and desktop
- [ ] Security test in live mode: customer tries to read others' data, change own role, or edit prices (all must fail)
- [ ] Accessibility basics: labels, contrast, keyboard use
- [ ] Performance: no heavy libraries; page load under 1 s on 4G

### Phase 9: Go-live & handover
Done together with the lab owner, using **his** accounts.
- [ ] `docs/SETUP.md`, step by step with what to click:
  1. Create a free Supabase account and project (region: Mumbai)
  2. SQL editor → run `supabase/migrations/20261222000000_init.sql`, then `supabase/seed.sql`
  3. Authentication → Email provider → turn **off** "Confirm email"
  4. Copy the Project URL and anon key into `js/config.js` and push
  5. Register on the site with the owner's phone, then run one SQL line to make it **admin**
  6. Cloudflare Pages → connect the GitHub repo → deploy (no build command)
  7. GitHub → Settings → Secrets → add `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the keep-alive job
- [ ] `docs/ADMIN-GUIDE.md`: daily workflow (morning: confirm bookings → collect → upload report → invoice)
- [ ] Replace placeholders: real lab name, logo, address, phone, prices, pathologist
- [ ] Go-live checklist and a test booking end to end

### Phase 10: Later (optional, may cost money)
| Idea | Cost |
|------|------|
| Custom domain (e.g. `talukderdiagnostics.in`), connected to Cloudflare Pages | ~₹600–900/yr |
| Automatic WhatsApp messages (booking confirmed, report ready) via the WhatsApp Business API | Per-message fees |
| SMS OTP login / forgot password | ~₹0.15–0.25 per SMS |
| Online payment (Razorpay / UPI) | ~2% per transaction |
| Collector (phlebotomist) app view with an assigned route | Free (more dev work) |
| Doctor referral commission reports | Free (more dev work) |
| Google Business profile + reviews link | Free |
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
