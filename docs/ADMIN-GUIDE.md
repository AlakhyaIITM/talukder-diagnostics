# Admin guide

How to run the lab from the website. You need a phone or computer with a browser. Nothing to install.

**Log in:** open the site → **Log in** → your phone number and password. Admins land on **Today**. The menu on the left (or the tabs at the top on a phone) starts with **New booking**, then the day's work (**Today**, **Bookings**, **Reports**, **Invoices**, **Routes**), then **Setup** (**Customers**, **Referrals**, **Tests & packages**, **Offers**, **Settings**). Admin pages leave out the shop links and the site footer, so only your work is on screen.

> Trying it out? Without Supabase keys the site runs in **demo mode** with fake data. Log in as admin with **9999999999 / admin123**. Nothing you do there reaches real customers.

---

## Your day, step by step

| When | What to do | Where |
|------|-----------|-------|
| Morning | Confirm new bookings: **Confirm…** shows the booking and asks **Referred by** (ask on the call); then send the WhatsApp confirmation | Today → **To do → new bookings to confirm** |
| Before leaving for home visits | Open today's visits; tap **Maps** for each address | Today → **Today's visits** |
| On the way | Send "collector on the way" | Booking → **WhatsApp** → *On the way* |
| After the blood draw | Tap **Sample collected**. Create the invoice and enter the **advance** the patient paid | Booking → **Create invoice** |
| Report ready | If a balance is due, send **Report ready** (it tells the patient the balance), collect it and tap **Record payment** | Booking → **WhatsApp**, then **Record payment** |
| Once fully paid | Upload the PDF or photo straight from the list, then tap **Tell patient**. The customer downloads it from their account (the message ends with your Google review link, if set) | **Reports** → *Waiting for report* |
| Evening | Check **Remaining**: anything not completed or cancelled | **Bookings** |

A booking moves through: **New → Confirmed → Sample collected → Completed**. It can be **Cancelled** at any time before completion, and restored later.

There is no "Mark completed" button: **a booking is completed by uploading its report**, and the report can be uploaded only once the invoice is **fully paid** (an advance is not enough). After *Sample collected*, the next step shows **Upload report**; it stays greyed out, with what is missing underneath (*Invoice not made yet* or *₹… still to pay*), until the balance is recorded.

---

## When you're logged in as admin

The public site works as usual, without shopping: there's no cart, and each test shows **Book for a patient**, which opens **New booking** with that test added. Your account menu has the Admin panel and New booking; customer pages (My bookings, My tests, Family) aren't shown to admins. **Profile** is still there to change your password.

## Bookings

- **Status chips** at the top filter the list. The number on each chip is how many bookings it has. **Remaining** = everything still to do.
- **When:** today, tomorrow, upcoming, this week, past. **Type:** home or lab visit.
- **Search** by name, phone or booking number (e.g. `TD1024`).
- The button at the end of a row moves a booking to its next step without opening it.
- Filters are kept in the address bar, so you can bookmark "today's home visits".

### Bookings made with a prescription
Customers who don't know which tests they need can tap **Have a prescription?** on the home page, attach a photo of the doctor's prescription and pick a time, without choosing any tests. These bookings have **no tests and ₹0** until you set them.
1. **Today** shows **"N prescription bookings to read"**. Tap it to see only those bookings.
2. Open one. A yellow box says *Booked with a prescription*. Tap **Open prescription** and read the tests.
3. Call the patient with the tests and the price.
4. Tap **Set the tests**, search and add each test or package, and **Save tests**. The prices, offers and home charge are worked out like an online booking. The confirmation message and the collector's list now show the tests.

**Change tests** (next to *Tests & amount*) works the same way on any booking until its invoice is made. After that, change the tests on the invoice.

### Inside a booking
- **Status buttons:** the big button is always the next real step: **Confirm…**, **Sample collected**, then **Create invoice** or **Record payment · ₹… due** until the bill is paid, then **Upload report**. Restore a cancelled booking, undo a completed one.
- **Under it, in small links:** **Didn’t show up…** (before the sample), **Didn’t pay…** (after the sample, bill not paid) and **Cancel booking** (asks first). See [No-show and unpaid](#no-show-and-unpaid-patients) below.
- **Confirm…** opens a short check: patient, visit, tests, total and **Referred by**. The same dialog opens from the **Confirm** button in the bookings list and on Today.
- **Every row in a list has its next step as a button:** *Confirm*, *Sample collected*, *Create invoice*, *₹… due* (records the payment there and then), then *Upload report*. There are no greyed-out buttons.
- **Price changed?** If you changed a test's price after the customer booked, a yellow note shows the old and new price. The booking keeps the price the customer saw.
- **Prescription:** opens the file the customer uploaded. **Attach a photo or PDF** adds one for them (for example a paper prescription brought to the lab); it shows in their **My tests**.
- **Report:** PDF, JPG, PNG or WEBP, up to 10 MB. Uploading again replaces what the customer sees. **A report can be uploaded only once the bill is fully paid.** Until then a yellow note says what is missing (*Create the invoice…* or *Collect the balance of ₹…*); the big button at the top does it.
- **WhatsApp:** the Contact card shows the message for this step (the confirmation before the visit, *Report ready* after the sample). The other messages are under **Other WhatsApp messages**.
- **Lab notes:** only staff see these (gate codes, "call before coming", etc.).
- **Referred by:** the doctor, pharmacy or lab that sent the patient. Customers don't fill this in, so set it here when you know (ask on the confirmation call). **+ Add a new referrer…** adds someone who isn't on the list yet.
- **Sample drawn by:** who drew the blood. Leave it as **Owner** if you did it yourself; pick a technician or collector if they did, so they earn their per-sample incentive.
- **WhatsApp:** ready-made messages; tap one, check it, press send in WhatsApp. On completed bookings, **Ask for a Google review** sends the lab's review link.

## New booking (walk-in or phone call)

Pick the **lab** (Falakata or Jateswar) at the top of the form.

**Admin → New booking.**
1. Type the customer's mobile number. If they have an account, their name, age, gender and address fill in, and the booking will show in their dashboard.
2. Search and add tests or packages.
3. Choose lab or home, the date, and a time (or **Walk-in**).
4. **Referred by:** pick the doctor, pharmacy or lab from the list, **Someone else** to type a name, or **+ Add a new referrer…** to put a new one on the list and pick them.
5. Status: usually **Confirmed**; choose **Sample already collected** if you took it already, then **Sample drawn by**: you, or the technician who did it.
6. Save. You land on the new booking.

Prices on walk-ins are the current site prices; there is no online payment anywhere.

## No-show and unpaid patients

Two different things go wrong, and the booking page has a link for each:

| What happened | Button | Booking becomes |
|---|---|---|
| Nobody was there for the visit; **no sample taken** | **Didn’t show up…** (while *New* or *Confirmed*) | **No-show** |
| The blood was drawn but they **never paid the balance** or came for the report | **Didn’t pay…** (while *Sample collected* and not fully paid) | **Closed – unpaid** |

**Didn’t show up.** Any advance they paid is **kept as a no-show charge**. The lab doesn't give refunds. The rest of the bill is written off, since no test was done.

**Didn’t pay.** The dialog shows the bill, what was paid (kept) and what is written off. Any advance stays recorded as money received; the rest is **written off**, so it no longer shows as a balance due (the invoices page shows a *Written off* total). No report goes out.

**Both dialogs show this number's history**: *First time for +91 …*, or *2nd time* with links to the earlier missed or unpaid bookings. Most people miss a visit once for a good reason, so:
- **Blacklist** is ticked by default only for a **repeat**, or when someone **didn't pay anything at all** after the blood draw. Tick or untick it as you see fit.
- A blacklisted number can't book online any more, and the walk-in form shows a red warning (what they owe, or *missed a booking*: ask for an advance). You can still book them yourself.
- Add a note if useful (e.g. "Not answering since 3 Dec"); it goes into the lab notes.
- **Today** points out samples over a week old that aren't paid, and past visits still open (collected, or a no-show?).
- **They came back?** Open the booking → **Reopen booking…**. An unpaid booking goes back to *Sample collected* with the balance due again: record the payment, then upload the report. A no-show goes back to *Confirmed*: change the day with them if needed. Their advance still counts. The number comes off the blacklist unless you untick it.
- **Bookings** has a **No-show** and an **Unpaid** filter.
- **Admin → Customers → Blacklisted numbers** lists everyone on it; **Remove** takes a number off.
- Nothing is ever deleted: the booking, invoice and advance stay in your records. The patient sees an unpaid booking as closed with "please contact the lab", and a no-show as a missed visit they can book again.

## Reports

**Admin → Reports** is the quickest way to upload reports.
- **Waiting for report:** every booking marked *Sample collected* without a report, oldest first. Tap **Choose file…**, then **Upload**. The booking moves to *Completed*.
- **Reports go out only when the bill is fully paid.** A row with money due shows *Collect the balance of ₹…* and a **Record payment** button instead of the upload; once the balance is recorded, the upload appears. A row without an invoice links to the booking to create one.
- After uploading, tap **Tell patient** to send the "report ready" message on WhatsApp.
- **Uploaded:** the latest reports, newest first. Search by name, phone or booking number to find older ones. **View** opens the report; **Replace** uploads a corrected one.
- **Today**'s *samples waiting for a report* opens this page.

Customers see every report under **My tests** in their account, next to its invoice and prescription.

## Invoices

**Create:** open the booking → **Create invoice**.
- Each test shows the price that will be charged. Change it if needed (e.g. a special rate); the customer's booking keeps its own price.
- **Add a test done at the visit** by searching for it. Remove a line with the bin icon.
- **Home collection charge:** usually ₹0 (free).
- **Extra discount:** tap **₹** or **%**, type the amount and a **reason** (e.g. "Senior citizen"). The reason is printed on the invoice.
- **Payments:** most patients pay part at the blood draw and the rest when collecting the report. Type what they paid now in **Paid now** (or tap **Full amount** / **Nothing now**) and choose how they paid (cash, UPI, card, bank transfer). The note fills in by itself ("Advance at blood draw"). If a collector took money at a home visit, it is already filled in.
- The total updates as you type. **Create invoice** opens the printable invoice.

**On the invoice page:**
- **Print / Save PDF** opens the browser's print window. Choose "Save as PDF" to keep a file, or print on A4.
- **Send** opens WhatsApp with a summary for the patient (and a link if they have an account).
- **Record payment** adds the next payment, normally the balance at report pickup. The amount starts at the balance and the note says "Balance at report pickup"; change either if needed. You can't record more than the balance or date a payment in the future.
- The invoice stamp shows **Unpaid**, **Part paid** or **Paid**. Each payment is printed with its date, method and note, with **Paid** and **Balance due** under the total.
- **Payments are final: no refunds.** Once a payment is saved it can't be removed or changed, so check the amount before you press Save. **Edit** shows the payments already received. An invoice with no payments can be **Deleted** if made by mistake; one with payments can't. Invoice numbers are never reused.

**Admin → Invoices** lists every invoice with totals for the period: billed, collected, balance due and discounts given. Filter by this month, last month, last 30 days, all, or your own dates, and by **Balance due** / **Fully paid**. **Record payment** works straight from the list. **Download CSV** gives a spreadsheet for your accountant, with the paid amount and balance of each invoice.

**Today**'s **Collected this month** adds up the payments received this month by the date they came in, so an advance in November and its balance in December count in their own months.

Customers see their invoice, with each payment and any balance, in **My bookings** and **My tests**, and can print or save it themselves.

## Tests & packages

**Admin → Tests & packages.**
- **Change a price:** type in the price box and press Enter (or click away). It is saved at once and the site updates.
- **MRP** is the crossed-out price. Leave it empty if you don't want a strike-through.
- **Visible** switch: hide a test from the site without deleting it. **Popular** puts it on the home page.
- **Bestseller** (the star): only one test or package on the whole site carries the Bestseller label. Tap the star on another item and the site asks before moving the label; tap the lit star to remove it.
- **Add test / Add package:** name, price, category, sample type, preparation (e.g. "Fasting 10–12 hours"), report time and a short description. A package lists the tests inside it and shows what they would cost separately.
- **Packages with no tests listed** look empty on the website. **Today** says how many there are under **To do**; tap it to see just those packages, then open each one and tick the tests it includes. Tests already in a package appear at the top of its list.
- **Delete:** blocked while a test is inside a package. Remove it from the package first, or just hide it.
- **Bulk price change:** raise or lower prices by a % for the current list, all tests, all packages or one category, rounded to ₹1, ₹10 or ₹50. Tick **Also change MRP by the same %** to move the crossed-out prices too.

## Offers & coupons

**Admin → Offers.**
- **Automatic offer:** applies by itself (e.g. 15% off Vitamin D this month).
- **Coupon:** the customer types a code (e.g. `SENIOR15`). Codes are 3–20 letters/numbers. Tick **Show on the website** to list it in the cart; leave it unticked for a private code you share on WhatsApp.
- Options: % or flat ₹, all tests or selected ones, minimum order, maximum discount, start and end dates.
- Badges show **Live**, **Scheduled**, **Expired** or **Off**. The switch turns an offer off without deleting it.

## Customers

**Admin → Customers.** Search by name or phone. Each row shows bookings and value.
- **WhatsApp** the customer, or start a **new booking** for them.
- **Reset password:** for "I forgot my password" messages. The site makes a temporary password (or type one), then opens WhatsApp with a message containing it. Ask them to change it under **My account → Profile**.

A customer's phone number is their login, so only you can change it (ask the developer).

## Sample collectors & routes

**Make a collector:** the collector signs up on the site with their own phone number. Then **Admin → Customers** → find them → **Make collector**, and pick their lab. To undo, open the same button and press **Make customer again**.

**Plan the day: Admin → Routes.** Pick **Today** or **Tomorrow** (or a date) and a lab.
- **Not assigned:** home visits with no collector. Choose a collector in the box next to each one.
- Each collector's list is their **route order**. Use the up/down arrows to reorder and **×** to take a visit off.
- **Open in Google Maps** opens the whole route, starting from the collector's lab. Long routes are split into parts of up to 10 stops.
- You can also pick the collector inside a booking (**Sample collector** card). **Today** warns you about home visits today or tomorrow that have no collector.

**The collector's phone:** collectors log in and land on **My route**. For each visit they see the address, tests, fasting warning and amount due, with **Call**, **On my way** (WhatsApp) and **Navigate** buttons. After drawing blood they press **Sample collected** and enter the amount and how it was paid (Cash, UPI, Card or Not paid). The booking then shows "Sample collected" with the amount, so you can check the cash at the end of the day.

Collectors only see visits assigned to them, and the only thing they can change is marking a visit collected. When they do, they are recorded as the one who drew the blood (see **Staff incentives** below).

## Referrals & staff incentives

**Admin → Referrals** has three tabs.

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
- Staff accounts are made the same way as collectors (**Customers → Make collector**).
- A sample counts when the booking has **Sample drawn by** set to them and is collected or completed. Home visits fill this in by themselves when the collector marks them collected; for lab visits, choose it on the walk-in form or inside the booking.
- The tab shows samples and paid for the period; **Record payment** works as for referrers.

## Settings

**Admin → Settings.** Press **Save** at the bottom when done.
- **Lab details:** name, tagline, phone, an optional **second phone** (both are shown on the site and invoices), WhatsApp and email.
- **Our labs:** for each lab:
  - **Name, address and opening hours**, shown on the contact page, footer, invoices and checkout.
  - **Map search text**: the name and address as Google Maps knows them (e.g. `TALUKDER'S DIAGNOSTICS, Main Road, Babupara, Falakata`). The map on the contact page then shows your Google listing. Leave it empty to show a plain red pin.
  - **Map pin**: the exact location, used for **Directions** and as the start of collectors' routes. Paste the lab's Google Maps link, or the two numbers you get by pressing and holding (or right-clicking) the lab's door in Google Maps, e.g. `26.52107, 89.20096`.
  - Add a lab with **Add a lab**; the first lab is the main one.
  - **Google review link** and **Google Maps page link** for each lab (from its Google Business Profile; see [SETUP.md](SETUP.md#google-business-profile-free)). Once set, the site shows **Rate us on Google** and **Photos & reviews** buttons, and customers see the button after a completed visit. Links must start with `https://`.
- **Home collection:** on/off, fee, and when it is free (always / above an order value / never). Currently free, shown as ~~₹100~~ FREE.
- **Time slots:** one per line, e.g. `7:00 – 8:00 AM`. **Limit per time slot:** 0 means no limit (recommended: a blood draw takes 5 minutes). **Days ahead:** how far ahead customers can book.
- **Reports & invoices:** pathologist name, registration number, quality line for the footer, invoice footer note.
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

- **Lists update by themselves.** Today, Bookings, Reports, Invoices and Routes pages, and an open booking, redraw when a booking or invoice changes, for example when a customer books online or another staff member records a payment. A new online booking pops up as **New booking: name**. If you're typing or have a dialog open, a **New changes · Refresh** button appears at the top instead, so nothing moves under your fingers.
- Customers never pay online. They pay at the visit or at the lab.
- Prices are checked by the database when a customer books, so nobody can change a price in their browser.
- Only admins can see other people's bookings, reports and prescriptions.

**Something wrong?** Note the booking number and what you clicked, and send it to the developer.
