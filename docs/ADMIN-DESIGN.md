# Admin panel redesign: one queue, one next step

Status: **built** (see PLAN.md, "One queue, one next step"). Kept as the record of why the admin panel works this way.

## 1. The problem in one picture

A patient's visit is one journey, but the admin panel spreads it across five pages. Each page works out "what happens next" on its own.

```
Booked ──► Confirmed ──► Sample taken ──► Billed ──► Paid ──► Report uploaded ──► Report sent
  │            │              │              │         │            │                 │
Dashboard   Bookings       Routes        Invoices  Invoices     Reports          Booking page
"to do"     list           (home)        page      page         page             (WhatsApp)
```

What the owner has to remember today:

| Thing | Today |
|---|---|
| Menu items | 11, plus New booking |
| Pages that show the same bookings | 5 (Dashboard, Bookings, Reports, Invoices, Routes) |
| Kinds of "To do" line on the dashboard | 10 |
| Steps to finish one home visit | Confirm → Sample collected → **Create invoice** → Record payment → scroll to Report → choose file → Upload → WhatsApp "Report ready" |
| Cards on a booking page | 7 cards: 4 drop-downs and up to 3 WhatsApp buttons |
| Places in the code that decide "the next step" | `NEXT`, `reportBlock`, `uploadButton`, `rowBillStep`, the dashboard's to-do list, the booking page's status buttons, the Reports page: 7 copies of one rule |

The last row is the real cause. Every new rule, such as no-shows, prescription bookings or "pay before report", had to be added in 7 places. Each page grew its own extra buttons and notes, and the screens show it.

## 2. Requirements

**Who uses it.**
- The owner, mostly on a phone, between patients.
- 1 to 3 staff, plus collectors, who have their own *My route* page and are not part of this redesign.
- 10 to 40 bookings a day, at 2 labs.

**What it must do (same features, nothing removed).**
- Confirm bookings and set *Referred by*.
- Assign collectors.
- Mark samples taken.
- Bill and take payment: part payments, and payments are final.
- Upload reports, which needs a fully paid bill.
- Send WhatsApp messages.
- Close a booking as no-show or unpaid.
- Walk-in bookings, prescription bookings.
- Money totals and CSV.
- Referral and staff incentive reports.
- Catalogue, offers, customers and blacklist, settings.

**Non-functional.**
- **Phone first:** every daily action works one-handed, with targets of at least 44 px.
- **Cost:** ₹0 stack. Static files, no build step, Supabase free tier.
- **Live:** stays live: Realtime redraws, and nothing is redrawn under a half-typed form.
- **Safety:** database rules stay the source of truth (RLS, triggers, RPCs). The redesign changes screens, not who may do what.

**Constraints.**
- Vanilla JS modules.
- The existing `api` (demo and Supabase), which must keep behaving the same so the 59 database tests still hold.

## 3. The core idea: a booking has exactly one *stage*

Write the rule once, as one function, and let every screen ask it.

```js
// js/stage.js (new): the only place that knows the journey
stageOf(booking, invoice) → {
  key:   'confirm' | 'collect' | 'set_tests' | 'pay' | 'upload' | 'send' | 'done' | 'closed',
  label: 'Take ₹450 balance',            // what the big button says
  hint:  'Report waits for payment',     // one short line, optional
  late:  true                            // visit date passed / sample > 7 days old
}
```

| Stage | When | The one button |
|---|---|---|
| `confirm` | status `pending` | **Confirm…** (check + Referred by) |
| `collect` | `confirmed` | **Sample taken…** (and money taken, in the same dialog) |
| `set_tests` | prescription booking, no tests yet | **Set the tests** |
| `pay` | sample taken, balance due | **Take ₹… balance** |
| `upload` | sample taken, fully paid, no report | **Upload report** |
| `send` | report uploaded, "Report ready" not sent | **Send on WhatsApp** |
| `done` | report sent | (none) |
| `closed` | cancelled, no-show, unpaid | **Reopen…** (no-show and unpaid only) |

**Two flow changes make this possible. Both remove steps.**

1. **No separate "Create invoice" step.** The invoice is made automatically from the booking the first time it's needed: when money is first taken (an advance or at the draw), or when the sample is marked taken. The invoice editor stays for the rare change: an extra test or a discount. Cancelled bookings and no-shows without an advance never get an invoice, so invoice numbers aren't wasted.
2. **"Sample taken" asks about money in the same dialog**, with three choices: *Paid in full* / *Part paid ₹…* / *Nothing yet*. Collectors already record this on their phone (`amount_collected`), so the owner's dialog matches theirs.

A home visit then takes 4 steps instead of 8: **Confirm → Sample taken (+money) → [Take balance] → Upload report → Send**.

`send` needs one new booking field, `report_sent_at`, set when the "Report ready" WhatsApp button is tapped. This is honest about what we can know: tapping the button, not delivery.

## 4. The new layout

### 4.1 Menu: 5 items, and New booking

```
[ + New booking ]
  Today          ← the work queue (replaces Dashboard, Bookings, Reports)
  Home visits    ← Routes, renamed for what it is
  Money          ← Invoices + totals + CSV + incentive payouts
  Patients       ← Customers, blacklist, collectors
  Setup          ← one page, tabs: Tests & packages · Offers · Referrers · Labs & settings
```

**"Reports" disappears as a menu word.** It meant two things: lab reports and money reports. Lab reports become the *Upload* queue. Money reports live under **Money**.

### 4.2 Today: the queue

One page, with tabs that are the stages, and counts on each tab. On a phone it's a list of cards; on a laptop, a table.

```
Today                                         🔍 name, phone, booking no
┌──────────────────────────────────────────────────────────────────────┐
│ Confirm 4 │ Collect 6 │ Take payment 2 │ Upload 3 │ Send 1 │ All     │
└──────────────────────────────────────────────────────────────────────┘
 Late ▸ 2 visits from earlier days still open                (only if any)

 ┌ Amit Kumar · TD1034 ──────────────────────── Home · 9:30 ┐
 │ GD Life A8, Monsoon package               ₹3,760          │
 │                                   [ Take ₹2,260 balance ] │
 └───────────────────────────────────────────────────────────┘
```

**Rules.**
- **Default tab:** the first stage that has anything in it. Opening the page puts you on the next job.
- **Every row:** the stage's button, and a tap anywhere else opens the booking.
- **The ten "To do" lines become:**
  - the tab counts;
  - one **Late** line (missed visits, unpaid samples over 7 days);
  - one **Setup** nudge (packages with no tests listed). The nudge moves to Setup's own badge, not the daily page.
- **The four number tiles move to Money**, except *Today's visits*, which becomes the page subtitle: "Thu 25 Dec · 12 visits".
- **Date filter:** *Today* by default, plus *Tomorrow*, *This week* and *Any day*. The status chips (Remaining, New, Confirmed…) are replaced by the stage tabs; *Closed* sits under *All*.

### 4.3 The booking page: one sheet

From 7 cards to 3 parts, top to bottom:

```
┌ TD1034 · Amit Kumar · 34 M                     Sample taken ●───○ │
│ Fri 25 Dec · 9:30 · Home, Ward 7 Falakata      📞 Call  💬 WhatsApp│
│                                                                    │
│            [   Take ₹2,260 balance   ]   ← stage button, full width│
│   Didn't pay… · Cancel                    ← quiet links, as today  │
└────────────────────────────────────────────────────────────────────┘
┌ Tests & bill ───────────────────────────────────────────────────── │
│ GD Life A8 ₹2,240 · Monsoon ₹1,520 · Total ₹3,760                  │
│ Paid ₹1,500 (UPI, 25 Dec) · Balance ₹2,260          Edit bill ›    │
└────────────────────────────────────────────────────────────────────┘
▸ Details   (closed by default: lab, collector, referred by, drawn by,
             prescription, customer notes, lab notes, report file)
```

- **Call and WhatsApp sit in the header**, reachable on a phone without scrolling. WhatsApp opens the message for the current stage; a small menu holds the others.
- **The report upload is the stage button** (`upload` opens a file picker straight away), not a separate card you scroll to.
- **The four drop-downs move into *Details*.** Each one still saves on change.
  - *Referred by* is asked when confirming.
  - *Drawn by* is filled from the collector.
  - *Lab* and *Collector* are set at booking and on Home visits.

  Nothing is lost: it's one tap away instead of always on screen.

### 4.4 Money, Patients, Setup

- **Money:**
  - Invoices list and totals: billed, collected, balance due, written off, discounts.
  - CSV.
  - The *Referral report* and *Staff incentives* tabs moved from Referrals. Those payouts are money too.
- **Patients:** today's Customers page plus the blacklist, unchanged.
- **Setup:** one page with tabs. The existing pages become tab panels, so the code mostly moves rather than changes.
  - Tests & packages
  - Offers
  - Referrers (the list only)
  - Labs & settings

  Settings itself gets section links at the top: Lab details · Labs · Booking · Invoices · Website.

## 5. Code structure

```
js/stage.js            stageOf(), stageAction(): the journey, once (pure, unit tested)
js/pages/admin/
  shell.js             menu + header (from shared.js)
  today.js             queue page   ← replaces dashboard.js, bookings.js, reports.js
  booking.js           sheet: header, bill, details (≈250 lines, from 466)
  actions/             one file per dialog, each `export async function run(b, inv) → saved|null`
    confirm.js  collect.js  pay.js  upload.js  send.js  noshow.js  unpaid.js  reopen.js  tests.js
  money.js             invoices.js + referral/staff tabs
  patients.js          customers.js
  setup.js             tabs → catalog.js, offers.js, referrals.js (list), settings.js
  routes.js, walkin.js unchanged (renamed in the menu only)
```

**How a button works everywhere.**

```
row / sheet button  ──►  stageAction(stage)  ──►  actions/<key>.js dialog  ──►  api.*  ──►  DB rules
        ▲                                                                            │
        └──────────── Realtime / go(): page redraws, stage recomputed ◄──────────────┘
```

One `data-act="<key>"` click handler, attached once in the shell, replaces the separate handlers on each page: `data-next`, `data-row-inv`, `data-row-pay`, `data-inv-pay`, `data-inv-new`, `data-upload`, `data-confirm`. The same action file serves a list row and the booking page, so they can't drift apart again.

**Database changes (small).**
- `bookings.report_sent_at timestamptz`: set by a tiny RPC when "Report ready" is tapped.
- **Auto-invoice:** an RPC `ensure_invoice(bid)` that returns the booking's invoice, making it from the booking lines if missing.
  - Called by the *Sample taken* and *Take payment* actions.
  - It lives in the database, so two staff tapping at once can't make two invoices; `invoices.booking_id` is already unique.
- Nothing else. Statuses, RLS, payment rules and the no-show/unpaid RPCs stay as they are.

## 6. Trade-offs

| Decision | Gain | Cost / risk | Why it's still right |
|---|---|---|---|
| Stage tabs replace status chips | The screen says *what to do*, not *what state it's in* | Staff who learned "Confirmed / Collected" relearn once | 5 tabs map 1:1 to buttons; the old filters stay under *All* |
| Auto-create invoice | Removes a step and a dialog on every visit | Invoice exists before discounts are discussed | Edit bill stays available until payments exceed the new total (already enforced) |
| Money asked at *Sample taken* | Matches the collector flow; most patients pay at the draw | One more question in that dialog | Three big choices, default *Paid in full* |
| Details folded | Calm screen on a phone | One extra tap for rare fields | The fields that matter are asked at the moment they matter |
| `report_sent_at` from a button tap | A real *Send* queue: nobody forgets to tell the patient | Can't know WhatsApp delivery | Labelled "Report ready sent", not "delivered" |
| Merge Dashboard, Bookings and Reports | One place to look, half the code | Big change to the most used screen | Built behind the same URLs (`#/admin`, `#/admin/bookings` → Today), old links keep working |

## 7. Building it, in safe steps

Each step ships on its own with all tests green, so it can stop at any point.

1. **`stage.js` + unit tests.** Point the existing list rows, booking page and dashboard at it. No visible change; it removes the 7 copies of the rule.
2. **Action files and the single `data-act` handler.** Still no visible change.
3. **Auto-invoice + money in *Sample taken*.** The first visible simplification: no "Create invoice" step.
4. **Today queue page.** Old `#/admin`, `#/admin/bookings` and `#/admin/reports` URLs open it with the matching tab.
5. **Booking sheet** (header actions, bill summary, Details).
6. **Menu to 5:** Money (with incentive tabs), Patients, Setup tabs, settings section links.
7. **`report_sent_at` and the Send tab.**
8. **Docs:** a shorter ADMIN-GUIDE. The day-table becomes "open Today, do the button, repeat".

**Testing.**
- `stage.js` is pure, so the unit tests cover every combination: status × invoice × report × prescription.
- The browser tests switch from page-specific selectors to `[data-act]`.
- The 59 database tests stay; two are added (`ensure_invoice` races, `report_sent_at` permission).

## 8. What to revisit later

- **A second lab owner, or more staff:** add "assigned to me" on Today. The stage model already supports it.
- **Over ~100 bookings a day:** the queue should load one tab's rows from the server instead of all bookings, since it filters in the browser today.
- **Real WhatsApp sending** (Business API) would turn `send` into an automatic step. That costs money, so not now.
- **If the lab adds online payment one day,** `pay` just gains a "link sent" state.
