# Admin guide

How to run the lab from the website. You need a phone or computer with a browser. Nothing to install.

**Log in:** open the site → **Log in** → your phone number and password. Admins land on **Today**. The menu (on the left, or the tabs at the top on a phone) has only five places, after the **New booking** button:

| Menu | What's there |
|---|---|
| **Today** | Every booking, sorted by what it needs next. This is where you work. |
| **Home visits** | The day's route for each collector. |
| **Money** | Invoices and totals; **Referrals** (doctors, pharmacies, staff incentives) is a tab here. |
| **Patients** | Customers, collectors and the blacklist. |
| **Setup** | **Tests & packages**, **Offers** and **Settings**, as tabs. |

Admin pages leave out the shop links and the site footer, so only your work is on screen.

> Trying it out? Without Supabase keys the site runs in **demo mode** with fake data. Log in as admin with **9999999999 / admin123**. Nothing you do there reaches real customers.

---

## The one idea: every booking has one next step

A booking always shows **one button: the next thing to do**. Press it, fill in the short form, and the button changes to the step after.

| Step | Button | What it asks |
|---|---|---|
| 1 | **Confirm…** | A quick check of the booking, and **Referred by** (ask on the call). Then send the WhatsApp confirmation. |
| 2 | **Sample taken…** | Who drew the blood, and what the patient paid: **Paid ₹…** (all of it), **Part paid** (type the amount) or **Nothing yet**, and how (cash, UPI…). |
| 3 | **Take ₹…** | Only if a balance is left. Records the payment. |
| 4 | **Upload report** | Choose the PDF or photo. The booking becomes *Completed*. |
| 5 | **Send on WhatsApp** | Opens WhatsApp with the *Report ready* message. Press send there. |

Then the booking shows **Done**.

**There is no separate "create invoice" step.** The bill makes itself from the booking's tests the moment money is first recorded (at step 2 or 3), or at the latest when you upload the report. Its number appears on the booking (*Bill INV-…*) with a **Print** link.

**Reports go out only once the bill is fully paid.** If anything is still due, the button says **Take ₹…** instead of *Upload report*. Payments are final: no refunds.

---

## Today

The **Today** page is the whole to-do list.

- At the top: the date, how many visits today, and **money received this month** (tap it for Money).
- **Notes** appear only when something needs you: prescription bookings to read, no collector for today's or tomorrow's home visits, samples over a week old still unpaid, packages with no tests.
- **Tabs** split the bookings by their next step: **Confirm**, **Collect**, **Set tests** (only when there are prescription bookings), **Take payment**, **Upload**, **Send**, and **All**. The number on each tab is how many are waiting. It opens on the first tab with work for today.
- *Confirm* and *Collect* are grouped by day: **Earlier days still open**, **Today**, **Tomorrow**, **Later**.
- **Each row ends with its next step as a button**, so most days you never open a booking. *Send report* opens WhatsApp straight from the row.
- **Search** by name, phone or booking number (e.g. `TD1024`).
- **All** has the filters: when (today, tomorrow, upcoming, this week, past), status (including **No-show**, **Unpaid**, **Cancelled**) and home or lab visit. Filters stay in the address bar, so you can bookmark them.

### Your day

| When | What to do |
|---|---|
| Morning | **Confirm** tab: press **Confirm** on each new booking, then send the WhatsApp confirmation. |
| Before home visits | **Home visits** for the route, or open a booking and tap the address for **Maps**. |
| After each blood draw | **Collect** tab → **Sample taken…**: who drew it and what they paid. |
| Report ready | **Upload** tab. If the button says **Take ₹…**, collect the balance first. |
| After uploading | **Send** tab → **Send report**. |

### Bookings made with a prescription
Customers who don't know which tests they need can tap **Have a prescription?** on the home page, attach a photo of the prescription and pick a time, without choosing tests. These bookings have **no tests and ₹0** until you set them.
1. **Today** shows **"N prescription bookings to read"**. Tap it to see only those.
2. Open one. A yellow box says *Booked with a prescription*. Tap **Open prescription** and read the tests.
3. Call the patient with the tests and the price.
4. Tap **Set the tests**, add each test or package, and **Save tests**. Prices, offers and the home charge are worked out like an online booking.

## Inside a booking

The booking page has three parts:

1. **At the top:** patient, visit time and place (tap for Maps), **Call**, and **the WhatsApp message for this step** (other messages under **More messages**). Below that, the progress steps and **the big next-step button**. Small links under it: **Didn’t show up…**, **Didn’t pay…** and **Cancel booking**.
2. **Tests & bill** (on the right on a computer): the tests and prices, payments received, the balance, the bill number with **Print**, **Take payment** and **Edit bill**, and the report (**View** / **Replace**). **Change tests** works here until money has been taken.
3. **Details** (folded, tap to open): lab, collector (with the day's route), **Referred by**, **Sample drawn by**, when the sample was taken, the prescription, the customer's notes and your **Lab notes**. It stays open or closed the way you left it.

- **Edit bill** is for the unusual cases: a special price on one test, a test added at the visit, a home collection charge, or an extra discount (with a reason, printed on the bill).
- **Price changed?** If you changed a test's price after the customer booked, a yellow note shows the old and new price. The booking keeps the price the customer saw.
- **Report:** PDF, JPG, PNG or WEBP, up to 10 MB. Uploading again replaces what the customer sees, and the step goes back to **Send report**.
- **Referred by:** the doctor, pharmacy or lab that sent the patient. Customers don't fill this in. **+ Add a new referrer…** adds someone new.
- **Sample drawn by:** leave it as **Owner** if you did it yourself; pick the technician or collector who did, so they earn their per-sample incentive.
- **Undo:** a completed booking can go back to *Sample taken* (**Undo completed**); a cancelled one can be **Restored**.

## New booking (walk-in or phone call)

**New booking** (the button at the top of the menu).
1. Pick the **lab** (Falakata or Jateswar).
2. Type the customer's mobile number. If they have an account, their details fill in and the booking shows in their account.
3. Search and add tests or packages.
4. Choose lab or home, the date, and a time (or **Walk-in**).
5. **Referred by:** pick from the list, **Someone else** to type a name, or **+ Add a new referrer…**.
6. Status: usually **Confirmed**; choose **Sample already collected** if you took it already, then **Sample drawn by**.
7. Save. You land on the new booking, with its next step ready.

Prices on walk-ins are the current site prices; there is no online payment anywhere.

## No-show and unpaid patients

Two different things go wrong, and the booking page has a small link for each:

| What happened | Link | Booking becomes |
|---|---|---|
| Nobody was there; **no sample taken** | **Didn’t show up…** (before the sample) | **No-show** |
| Blood drawn but they **never paid the balance** or came for the report | **Didn’t pay…** (after the sample, bill not paid) | **Closed – unpaid** |

**Didn’t show up.** Any advance they paid is **kept as a no-show charge**. The lab doesn't give refunds. The rest is written off, since no test was done.

**Didn’t pay.** The dialog shows the bill, what was paid (kept) and what is written off. No report goes out.

**Both dialogs show this number's history**: *First time for +91 …*, or *2nd time* with links to the earlier ones. So:
- **Blacklist** is ticked by default only for a **repeat**, or when someone **paid nothing at all** after the blood draw. Change it as you see fit.
- A blacklisted number can't book online any more, and the walk-in form shows a red warning. You can still book them yourself.
- Add a note if useful; it goes into the lab notes.
- **They came back?** Open the booking → **Reopen booking…**. An unpaid booking goes back to *Sample taken* with the balance due; a no-show goes back to *Confirmed*. Their advance still counts. The number comes off the blacklist unless you untick it.
- Find them under **Today → All**, status **No-show** or **Unpaid**. **Patients → Blacklisted numbers** lists the blacklist; **Remove** takes a number off.
- Nothing is ever deleted: the booking, bill and advance stay in your records.

## Money

**Money** lists every bill with totals for the period: billed, collected, balance due, written off and discounts given. Filter by this month, last month, last 30 days, all, or your own dates, and by **Balance due** / **Fully paid**. **Record payment** works straight from the list. **Download CSV** gives a spreadsheet for your accountant.

**On a printed bill (Print):**
- **Print / Save PDF** opens the browser's print window. Choose "Save as PDF" to keep a file, or print on A4.
- **Send** opens WhatsApp with a summary for the patient (and a link if they have an account).
- The stamp shows **Unpaid**, **Part paid** or **Paid**, and each payment is printed with its date, method and note.
- **Payments are final: no refunds.** A saved payment can't be removed or changed, so check the amount before you press Save. A bill with no payments can be **Deleted** if made by mistake; one with payments can't. Bill numbers are never reused.

**Money received this month** on Today adds up payments by the date they came in, so an advance in November and its balance in December count in their own months.

Customers see their bill, with each payment and any balance, in **My bookings** and **My tests**, and can print it themselves.

## Tests & packages

**Setup → Tests & packages.**
- **Change a price:** type in the price box and press Enter (or click away). It is saved at once and the site updates.
- **MRP** is the crossed-out price. Leave it empty if you don't want a strike-through.
- **Visible** switch: hide a test from the site without deleting it. **Popular** puts it on the home page.
- **Bestseller** (the star): only one test or package on the whole site carries the Bestseller label. Tap the star on another item and the site asks before moving the label; tap the lit star to remove it.
- **Add test / Add package:** name, price, category, sample type, preparation (e.g. "Fasting 10–12 hours"), report time and a short description. A package lists the tests inside it and shows what they would cost separately.
- **Packages with no tests listed** look empty on the website. **Today** says how many there are under **To do**; tap it to see just those packages, then open each one and tick the tests it includes. Tests already in a package appear at the top of its list.
- **Delete:** blocked while a test is inside a package. Remove it from the package first, or just hide it.
- **Bulk price change:** raise or lower prices by a % for the current list, all tests, all packages or one category, rounded to ₹1, ₹10 or ₹50. Tick **Also change MRP by the same %** to move the crossed-out prices too.

## Offers & coupons

**Setup → Offers.**
- **Automatic offer:** applies by itself (e.g. 15% off Vitamin D this month).
- **Coupon:** the customer types a code (e.g. `SENIOR15`). Codes are 3–20 letters/numbers. Tick **Show on the website** to list it in the cart; leave it unticked for a private code you share on WhatsApp.
- Options: % or flat ₹, all tests or selected ones, minimum order, maximum discount, start and end dates.
- Badges show **Live**, **Scheduled**, **Expired** or **Off**. The switch turns an offer off without deleting it.

## Patients

**Patients.** Search by name or phone. Each row shows bookings and value.
- **WhatsApp** the customer, or start a **new booking** for them.
- **Reset password:** for "I forgot my password" messages. The site makes a temporary password (or type one), then opens WhatsApp with a message containing it. Ask them to change it under **My account → Profile**.

A customer's phone number is their login, so only you can change it (ask the developer).

## Sample collectors & routes

**Make a collector:** the collector signs up on the site with their own phone number. Then **Patients** → find them → **Make collector**, and pick their lab. To undo, open the same button and press **Make customer again**.

**Plan the day: Home visits.** Pick **Today** or **Tomorrow** (or a date) and a lab.
- **Not assigned:** home visits with no collector. Choose a collector in the box next to each one.
- Each collector's list is their **route order**. Use the up/down arrows to reorder and **×** to take a visit off.
- **Open in Google Maps** opens the whole route, starting from the collector's lab. Long routes are split into parts of up to 10 stops.
- You can also pick the collector inside a booking (**Sample collector** card). **Today** warns you about home visits today or tomorrow that have no collector.

**The collector's phone:** collectors log in and land on **My route**. For each visit they see the address, tests, fasting warning and amount due, with **Call**, **On my way** (WhatsApp) and **Navigate** buttons. After drawing blood they press **Sample collected** and enter the amount and how it was paid (Cash, UPI, Card or Not paid). The booking then shows "Sample collected" with the amount, so you can check the cash at the end of the day.

Collectors only see visits assigned to them, and the only thing they can change is marking a visit collected. When they do, they are recorded as the one who drew the blood (see **Staff incentives** below).

## Referrals & staff incentives

**Money → Referrals** has three tabs.

**Incentives are your decision.** They depend on your profit, so the site doesn't work out any amount. It shows who sent how many patients, how much was billed and how many samples each person drew. You decide what to pay and press **Record payment** to keep a record.

**Referrers:** the doctors, pharmacies, other labs and phlebotomists who send you patients. The list starts with **Radha Rani Medical** (pharmacy, Jateswar) and **Sourav Shil** (phlebotomist).
- **Add referrer:** type (doctor, pharmacy, lab or phlebotomist), name, place and phone.
- A **phlebotomist** who brings you patients or samples but has no login goes here. A technician who logs in to the collector app is under **Staff incentives** instead.
- ⚠️ **Doctors:** India's NMC rules don't allow doctors to take a fee for referring patients, so doctors have no **Record payment** button. For them, the report just counts referrals.
- The switch hides a referrer from the **Referred by** list without losing their history.

**Only you and your staff record who referred a patient.** Customers don't see or choose it when they book. Set it on the walk-in form (**Referred by**) or inside a booking: pick from the list (grouped into Doctors, Pharmacies, Labs and Phlebotomists), type a name with **Someone else**, or choose **+ Add a new referrer…**. That opens the same form as **Add referrer**, saves them to the list and picks them for the booking straight away. On a booking that already has a typed name, the form starts with that name filled in.

**Referral report:** pick a period (this month, last month, last 30 days or your own dates) and a type.
- Each referrer's bookings, patients, **billed** (paid invoices, without the home charge), what's **not paid yet**, and what you've **paid to them**.
- **Record payment** saves the amount you decided for this period (amount, date, cash/UPI/cheque, a note). Payments are listed under the table; the bin icon removes a mistake.
- **Names typed in, not on your list:** bookings that name someone who isn't on your list. **Link to…** an existing referrer, or **Add to list**. Until then they aren't counted in the table.
- **Print** or **CSV** for your records.

**Staff incentives:** how many samples each technician or collector drew when you didn't draw them yourself, and what you've paid them.
- Staff accounts are made the same way as collectors (**Patients → Make collector**).
- A sample counts when the booking has **Sample drawn by** set to them and is collected or completed. Home visits fill this in by themselves when the collector marks them collected; for lab visits, choose it on the walk-in form or inside the booking.
- The tab shows samples and paid for the period; **Record payment** works as for referrers.

## Settings

**Setup → Settings.** Press **Save** at the bottom when done.
- **Lab details:** name, tagline, phone, an optional **second phone** (both are shown on the site and invoices), WhatsApp and email.
- **Our labs:** for each lab:
  - **Name, address and opening hours**, shown on the contact page, footer, invoices and checkout.
  - **Map search text**: the name and address as Google Maps knows them (e.g. `TALUKDER'S DIAGNOSTICS, Main Road, Babupara, Falakata`). The map on the contact page then shows your Google listing. Leave it empty to show a plain red pin.
  - **Map pin**: the exact location, used for **Directions** and as the start of collectors' routes. Paste the lab's Google Maps link, or the two numbers you get by pressing and holding (or right-clicking) the lab's door in Google Maps, e.g. `26.52107, 89.20096`.
  - Add a lab with **Add a lab**; the first lab is the main one.
  - **Google review link** and **Google Maps page link** for each lab (from its Google Business Profile; see [SETUP.md](SETUP.md#google-business-profile-free)). Once set, the site shows **Rate us on Google** and **Photos & reviews** buttons, and customers see the button after a completed visit. Links must start with `https://`.
- **Home collection:** on/off, fee, and when it is free (always / above an order value / never). Currently free, shown as ~~₹100~~ FREE.
- **Time slots:** one per line, e.g. `7:00 – 8:00 AM`. **Limit per time slot:** 0 means no limit (recommended: a blood draw takes 5 minutes). **Days ahead:** how far ahead customers can book.
- **Reports & bills:** pathologist name, registration number, quality line for the footer, invoice footer note.
- **Home page:** years of service and happy patients (shown under the headline).
- **Lab photos:** add photos of your labs (front, reception, collection room). They show on the home page under **Inside our labs** and are saved as soon as you add them, so you don't need to press Save. Give each one a caption, change the order with the arrows, or remove it. Photos are made smaller before upload, and you can add up to 12.
  - Until you add any, the home page shows four **sample pictures**. They were made by AI and are not of your labs, so each one is marked **Illustration** and the page links to your real photos on Google Maps. Your own photos replace them as soon as you add the first one.
  - Use your own photos only. Photos from Google Maps belong to the people who took them and can't be copied onto the site.
- **Partner lab:** tick or untick **Show the GD Labs section on the home page**. The section says that specialised tests go to GD Labs (General Diagnostics International Pvt. Ltd.), with their published figures and accreditations (NABL, CAP, CDC, ERNDIM, PMF) and a link to gd-lab.com. It uses no GD logo.
  - You're a GD Labs franchise, which covers using their name. If GD sends a logo or approved wording, ask your developer to add it.
  - Their figures are from gd-lab.com in December 2026. Check them once in a while.
- **Google reviews:** paste a Google Maps API key (see [SETUP.md](SETUP.md#google-reviews-on-the-home-page-free)) and the home page shows the Falakata lab's Google rating and up to 5 recent reviews, live from Google, credited to Google Maps. They update by themselves when new reviews come in. Leave the key empty to turn them off.
- **Testimonials:** your own patient quotes, with their permission. They show when Google reviews aren't set up or can't load. The section disappears when there are none.
- **Google review link:** only the Falakata lab needs one. Leave Jateswar's empty.

---

## Good to know

- **Lists update by themselves.** Today, Home visits and Money, and an open booking, redraw when a booking or invoice changes, for example when a customer books online or another staff member records a payment. A new online booking pops up as **New booking: name**. If you're typing or have a dialog open, a **New changes · Refresh** button appears at the top instead, so nothing moves under your fingers.
- Customers never pay online. They pay at the visit or at the lab.
- Prices are checked by the database when a customer books, so nobody can change a price in their browser.
- Only admins can see other people's bookings, reports and prescriptions.

**Something wrong?** Note the booking number and what you clicked, and send it to the developer.
