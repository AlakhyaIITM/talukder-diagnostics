# Money: service fees, expenses, rent & salaries, profit

Status: **built** (see PLAN.md). As built: the pharmacy collection point is paid ₹ per sample collected (no monthly fee option); no B2B price list (no labs send samples); no TDS fields for now.

## 1. What the owner asked for

1. A way to pay the people who bring work to the lab: doctors, pharmacies, other labs and phlebotomists.
2. An **Expenses** tab where he enters what he spent, optionally for one particular booking, so that
3. **Money** can show his **profit**. Expenses live inside Money as a tab, not as a new menu item.
4. **Rent** and **Salaries** as their own tabs, since they're the same every month.

**What we won't build:** a way to make referral commissions *look* legal. Paying a doctor, or anyone, a cut for sending patients ("cut practice") stays a referral fee whatever it's called. Records that disguise it would be evidence against the lab, not protection. The site pays people **only for real work they do**, at a rate that doesn't depend on how many patients they send.

## 2. What exists today

| Piece | Today |
|---|---|
| Referrers (doctor, pharmacy, lab, phlebotomist) | List + referral report: bookings, patients, amount billed per referrer per period |
| Staff (collectors, technicians with a login) | Report: samples each one drew (`bookings.drawn_by`) |
| Payouts | `payouts` table: amount, date, mode, note, for a referrer or a staff member and a period. Entered by hand. |
| Rates | `referrers.incentive_pct` and `profiles.incentive_per_sample` exist in the database but **are unused**. In Dec 2026 we stopped working out amounts because "incentives depend on profit". |
| Doctors | No **Record payment** button (India's NMC rules don't allow doctors to take referral fees) |
| Money page | Bills for the period: billed, collected, balance due, written off, discounts |
| Expenses, profit | **Nothing** |

The missing piece is the cost side. Once costs are known, profit is known, and fees for work done can be worked out from rates rather than guessed.

## 3. Decisions

### 3.1 Service fees: pay for work done, never for referrals

The **referral report stays a count**: who sends patients, how many, how much was billed. That's useful for knowing who to thank, and nobody gets paid from it. Money goes out only as a **fee for a service actually done**, recorded against the work:

| Who | What they can be paid for | Rate | Not allowed |
|---|---|---|---|
| **Doctor** | Nothing through the lab. The rate fields are hidden for doctors and the database refuses them. | none | any fee, gift, "consultancy" or discount tied to patients sent |
| **Phlebotomist** (with or without a login, e.g. Sourav Shil) | **Drawing blood**: each sample they actually drew (*Sample drawn by*) | ₹ per sample drawn | ₹ per patient *brought* |
| **Staff** (collectors, technicians) | Draws and home visits they did, on top of salary | ₹ per sample drawn (`incentive_per_sample`) | |
| **Pharmacy acting as a collection point** | Real services under a **written agreement**: space, collecting samples, keeping them cold, handing over reports | **Fixed monthly fee**, or ₹ per sample they *handled* | % of bills, ₹ per patient referred |
| **Other lab** sending you samples | Nothing paid out. They buy tests from you at a **B2B price** printed on their bill (a wholesale rate, open and on paper). | price list, later | cash back per sample |

- **No % of the bill for anyone.** A percentage of revenue from patients someone sent is a commission by definition.
- With a rate set, **Service fees** shows the work done in the period (samples drawn or handled, or the monthly fee), **Earned**, **Paid** and **Due**. **Pay** opens with Due filled in; he can change it. With no rate, he types the amount as today.
- Each payment is saved with **what it was for** (*12 samples drawn, 1–31 Dec*), so the record shows a fee for work, honestly.
- For the pharmacy agreement, the site keeps the agreement date and the services in the referrer's note. A lawyer or CA should write the agreement. The site can only record it.

### 3.2 Expenses: one simple list, optionally tied to a booking

An expense is: **date, amount, category, paid by (cash/UPI/card/bank), note**, and optionally **the booking it was for**.

Categories (fixed, short):
- **Sent to another lab**: e.g. a sample sent to GD Lab. Usually tied to a booking, entered in the costs window after the report.
- **Materials & kits**: tubes, containers, needles, rapid kits, reagents. Buying stock on the Stock tab adds one of these.
- **Rent**: has its own tab (3.5)
- **Salaries**: has its own tab (3.5). Per-sample fees go through Service fees.
- **Electricity & internet**
- **Travel & fuel**
- **Repairs & equipment**
- **Other**

The categories are fixed so that totals stay comparable from month to month; the note carries the details.

**"For this particular booking"**: the booking sheet's *Tests & bill* box gets a small **+ Add cost** link. A cost added there shows on the booking as *Cost ₹600 · Margin ₹1,640*. This matters most for tests sent out to another lab, where the cost per patient is real and varies.

Unlike customer payments, expenses can be **edited or deleted**. They are the owner's own records, not money a patient handed over, and typing mistakes happen. Payouts keep their current delete.

### 3.3 Profit: cash in minus cash out, by the date money moved

```
Profit (period) =  payments received        (each invoice payment, by its paid_on date)
                 − expenses                  (by spent_on)
                 − rent and salaries         (by paid_on)
                 − service fees paid         (by paid_on)
```

- **Cash basis**: the same rule as *Money received this month* on Today, so the two numbers agree. An advance in November and its balance in December fall in their own months.
- Written-off amounts and balances still due are **not** income: they were never received.
- **Not** accounting-grade: no GST, no depreciation, no stock. It's the owner's "did I make money this month" number, and the CSV is for his accountant.

### 3.4 Where it lives: Money gets a profit strip and four tabs

```
Money                                                     [This month ▾]
┌─────────────┬─────────────┬─────────────────┬──────────────┬─────────────┐
│ Received    │ Expenses →  │ Rent & salary → │ Service fees→│ Profit      │
│ ₹1,24,500   │ ₹14,200     │ ₹24,000         │ ₹6,400       │ ₹79,900     │
└─────────────┴─────────────┴─────────────────┴──────────────┴─────────────┘
  Bills  ·  Expenses  ·  Rent & salaries  ·  Service fees
```

- The strip sits at the top of every Money tab. Each cost figure is a link to its tab.
- **Bills**: today's invoice list.
- **Expenses**: day-to-day costs for the period, **+ Add expense**, a total per category, CSV.
- **Rent & salaries**: see 3.5.
- **Service fees**: today's *Referrals & incentives*, renamed, with the rules in 3.1. Its tabs stay: Referral report (counts only), Fees, People.
- The menu itself doesn't change: still five items.

### 3.5 Rent & salaries: set once, one tap each month

The tab has two lists:

```
Rent                                   December 2026
  Falakata lab      ₹8,000   due 5th   [Paid 3 Dec · UPI]
  Jateswar lab      ₹6,000   due 5th   [ Pay ₹6,000 ]
Salaries
  Ratan Barman      ₹10,000            [ Pay ₹10,000 ]   advance ₹2,000 this month
  Front desk        ₹7,000             [Paid 1 Dec · Cash]
                                       [ + Add rent ]  [ + Add salary ]
```

- **Set up once**: name (or pick a staff member), lab, monthly amount, due day.
- Each month every line shows **Pay ₹…**, or *Paid* with the date. One tap records it. The amount can be changed (a short month, a bonus).
- A line can't be paid twice for the same month. **Advance** records part of a salary early; the month's Pay button then shows what's left.
- Lines unpaid after their due day are flagged, and Today's notes mention them.
- Each payment is a normal expense row (category *rent* or *salaries*), so totals and the CSV need nothing special.
- A salary line can be for someone without a login (e.g. a cleaner). Per-sample fees for staff stay in Service fees.

## 4. Data model

```sql
-- new
create table public.expenses (
  id          uuid primary key default gen_random_uuid(),
  spent_on    date not null default public.lab_today(),
  amount      numeric(10,2) not null check (amount > 0),
  category    text not null check (category in ('outsourced','kits','rent','salaries','utilities','travel','repairs','other')),
  mode        text not null default '' check (length(mode) <= 20),
  note        text not null default '' check (length(note) <= 200),
  booking_id  uuid references public.bookings (id) on delete set null,
  lab_id      text references public.labs (id),          -- Falakata / Jateswar, optional
  created_by  uuid references public.profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on public.expenses (spent_on);
create index on public.expenses (booking_id) where booking_id is not null;
-- RLS: admins only (select, insert, update, delete). Staff and customers see nothing.

-- rent and salaries: set up once
create table public.recurring_costs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('rent','salary')),
  name        text not null check (length(name) between 1 and 80),
  staff_id    uuid references public.profiles (id) on delete set null,   -- salaries, optional
  lab_id      text references public.labs (id),
  amount      numeric(10,2) not null check (amount > 0),
  due_day     int not null default 5 check (due_day between 1 and 28),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
-- each month's payment (or advance) is an expense row pointing at its line
alter table public.expenses add column recurring_id uuid references public.recurring_costs (id) on delete set null;
alter table public.expenses add column for_month date;          -- first day of the month it pays for
-- a line is paid at most its amount per month: checked in save_recurring_payment() (sum of the month's rows)
-- RLS on recurring_costs: admins only.

-- service fees: no % of bills; doctors can't have any rate
update public.referrers set incentive_pct = 0;
alter table public.referrers add constraint referrers_no_pct check (incentive_pct = 0);
alter table public.referrers add column fee_per_sample  numeric(10,2) not null default 0 check (fee_per_sample >= 0);
alter table public.referrers add column fee_monthly     numeric(10,2) not null default 0 check (fee_monthly >= 0);
alter table public.referrers add constraint referrers_no_doctor_fee check (kind <> 'doctor' or (fee_per_sample = 0 and fee_monthly = 0));
-- what a fee was for, saved on the payout
alter table public.payouts add column work_note text not null default '' check (length(work_note) <= 120);   -- "12 samples drawn"
-- samples drawn by a phlebotomist without a login: bookings.drawn_by_referrer uuid references referrers (id)
-- profiles.incentive_per_sample: already there, staff can't change their own (existing trigger)
```

`payouts` gains only `work_note`. Changing a rate doesn't rewrite the past: what was paid is in `payouts`, and *Earned* is always worked out with today's rate. To keep an old month's figure, pay it before changing the rate. Revisit if rates change often (store the rate on each payout).

API (both backends, demo and Supabase): `listExpenses({from,to})`, `saveExpense(x)`, `deleteExpense(id)`; `listRecurring()`, `saveRecurring(x)`, `payRecurring(id, month, {amount, mode})`; `saveReferrer` and `setIncentive` accept the fee rates.

Calculations stay pure functions in `js/referrals.js` (`earned`, `due`) and a new `js/money.js` (`profitFor(period)`), with unit tests, as `stageOf` is.

## 5. Trade-offs

| Choice | Instead of | Why |
|---|---|---|
| Fees only for work done (per sample, fixed monthly) | % of referred bills | A % of what someone's patients paid is a commission; a fee for draws or handling is pay for a service |
| Rates optional, amount confirmed by hand | Fully automatic payouts | Keeps the owner's decision; works on day one with no rates set |
| Rent & salaries as set-up lines with monthly Pay | Typing them as expenses each month | Same amount every month; one tap, can't pay twice, overdue is visible |
| Cash-basis profit | Accrual (by invoice date) | Matches what's in his drawer and *Money received* on Today; accrual would count balances that might be written off |
| Fixed categories | Owner-defined categories | Comparable totals, no settings screen; *Other* + note covers the rest |
| Payouts stay a separate table, shown in Expenses | Move payouts into `expenses` | No data migration, no change to the working referral report |
| Expenses editable | Append-only like payments | They're his own records; patient money is the one thing that must be final |
| Today's rate for *Earned* | Rate history | Simple; revisit if rates change mid-period |

## 6. Build plan

1. Migration `20270106000000_money.sql`: `expenses`, `recurring_costs`, the fee columns and checks (no %, nothing for doctors), `payouts.work_note`, `bookings.drawn_by_referrer`, RLS. Demo backend to match.
2. `js/money.js` + unit tests: profit, category totals, recurring lines due/paid per month, fees earned/due.
3. Money shell: profit strip and the Bills · Expenses · Rent & salaries · Service fees tabs.
4. Expenses tab: list, add/edit dialog, category totals, CSV.
5. Rent & salaries tab: set-up dialog, monthly Pay / advance, overdue flag, a note on Today.
6. Service fees tab: fee fields in the referrer form (hidden for doctors), *Sample drawn by* can pick a phlebotomist without a login, Earned / Paid / Due, **Pay** pre-filled with what it was for.
7. Booking sheet: **+ Add cost**, and *Cost · Margin* in the bill box.
8. Tests (unit, browser, live RLS: a customer or collector can't read expenses or salaries; a doctor can't get a fee; % rates refused), docs (ADMIN-GUIDE, SETUP step 16, PLAN).

## 7. Open questions for the owner

- **Pharmacy collection point:** is there a real service (space, collecting, storing samples)? If so, a written agreement with a fixed fee, drafted by a lawyer or CA. If the pharmacy only sends patients, it's counted in the report and not paid.
- **Other labs:** does any lab send samples here? Then a B2B price list (later) instead of any payment to them.
- **Tax:** salaries and large service fees can need TDS; the CSVs are for his accountant.
- Recurring costs other than rent and salaries (internet, a loan EMI)? They could be lines in the same tab.
