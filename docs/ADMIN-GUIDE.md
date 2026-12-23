# Admin guide

How to run the lab from the website. You need a phone or computer with a browser. Nothing to install.

**Log in:** open the site → **Log in** → your phone number and password. Admins land on the **Admin** dashboard. The menu on the left (or at the top on a phone) has every section.

> Trying it out? Without Supabase keys the site runs in **demo mode** with fake data. Log in as admin with **9999999999 / admin123**. Nothing you do there reaches real customers.

---

## Your day, step by step

| When | What to do | Where |
|------|-----------|-------|
| Morning | Confirm new bookings, so the customer gets a WhatsApp message | Dashboard → **Needs attention → To confirm** |
| Before leaving for home visits | Open today's visits; tap **Maps** for each address | Dashboard → **Today's visits** |
| On the way | Send "collector on the way" | Booking → **WhatsApp** → *On the way* |
| After the blood draw | Tap **Sample collected** | Booking, or the quick button in the list |
| Report ready | Upload the PDF or photo, tick **Mark completed** | Booking → **Report** |
| Then | Send "report ready". The customer can download it from their account | Booking → **WhatsApp** → *Report ready* |
| At payment | Create the invoice, mark it paid, print it or send it on WhatsApp | Booking → **Create invoice** |
| Evening | Check **Remaining**: anything not completed or cancelled | **Bookings** |

A booking moves through: **New → Confirmed → Sample collected → Completed**. It can be **Cancelled** at any time before completion, and restored later.

---

## Bookings

- **Status chips** at the top filter the list. The number on each chip is how many bookings it has. **Remaining** = everything still to do.
- **When:** today, tomorrow, upcoming, this week, past. **Type:** home or lab visit.
- **Search** by name, phone or booking number (e.g. `TD1024`).
- The button at the end of a row moves a booking to its next step without opening it.
- Filters are kept in the address bar, so you can bookmark "today's home visits".

### Inside a booking
- **Status buttons:** next step, cancel (asks first), restore a cancelled booking, undo a completed one.
- **Price changed?** If you changed a test's price after the customer booked, a yellow note shows the old and new price. The booking keeps the price the customer saw.
- **Prescription:** opens the file the customer uploaded.
- **Report:** PDF, JPG, PNG or WEBP, up to 10 MB. Uploading again replaces what the customer sees.
- **Lab notes:** only staff see these (gate codes, "call before coming", etc.).
- **WhatsApp:** ready-made messages; tap one, check it, press send in WhatsApp.

## New booking (walk-in or phone call)

Pick the **lab** (Falakata or Jateswar) at the top of the form.

**Admin → New booking.**
1. Type the customer's mobile number. If they have an account, their name, age, gender and address fill in, and the booking will show in their dashboard.
2. Search and add tests or packages.
3. Choose lab or home, the date, and a time (or **Walk-in**).
4. Status: usually **Confirmed**; choose **Sample already collected** if you took it already.
5. Save. You land on the new booking.

Prices on walk-ins are the current site prices; there is no online payment anywhere.

## Invoices

**Create:** open the booking → **Create invoice**.
- Each test shows the price that will be charged. Change it if needed (e.g. a special rate); the customer's booking keeps its own price.
- **Add a test done at the visit** by searching for it. Remove a line with the bin icon.
- **Home collection charge:** usually ₹0 (free).
- **Extra discount:** tap **₹** or **%**, type the amount and a **reason** (e.g. "Senior citizen"). The reason is printed on the invoice.
- **Payment:** choose **Paid** and how (cash, UPI, card, bank transfer), or leave **Not paid yet**.
- The total updates as you type. **Create invoice** opens the printable invoice.

**On the invoice page:**
- **Print / Save PDF** opens the browser's print window. Choose "Save as PDF" to keep a file, or print on A4.
- **Send** opens WhatsApp with a summary for the patient (and a link if they have an account).
- **Mark paid**, **Edit**, and for unpaid invoices made by mistake, **Delete**. Paid invoices can't be deleted; mark them unpaid first if you must. Invoice numbers are never reused.

**Admin → Invoices** lists every invoice with totals for the period: billed, collected, due and discounts given. Filter by this month, last month, last 30 days, all, or your own dates, and by paid/unpaid. **Mark paid** works straight from the list. **Download CSV** gives a spreadsheet for your accountant.

Customers see their invoice in **My bookings** and can print or save it themselves.

## Tests & packages

**Admin → Tests & packages.**
- **Change a price:** type in the price box and press Enter (or click away). It is saved at once and the site updates.
- **MRP** is the crossed-out price. Leave it empty if you don't want a strike-through.
- **Visible** switch: hide a test from the site without deleting it. **Popular** puts it on the home page.
- **Add test / Add package:** name, price, category, sample type, preparation (e.g. "Fasting 10–12 hours"), report time and a short description. A package lists the tests inside it and shows what they would cost separately.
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
- You can also pick the collector inside a booking (**Sample collector** card). The dashboard warns you about home visits today or tomorrow that have no collector.

**The collector's phone:** collectors log in and land on **My route**. For each visit they see the address, tests, fasting warning and amount due, with **Call**, **On my way** (WhatsApp) and **Navigate** buttons. After drawing blood they press **Sample collected** and enter the amount and how it was paid (Cash, UPI, Card or Not paid). The booking then shows "Sample collected" with the amount, so you can check the cash at the end of the day.

Collectors only see visits assigned to them, and the only thing they can change is marking a visit collected.

## Settings

**Admin → Settings.** Press **Save** at the bottom when done.
- **Lab details:** name, tagline, phone, WhatsApp and email.
- **Our labs:** each lab's name, address, opening hours and **map search text** (what Google Maps searches for, e.g. `Falakata, West Bengal`; put the exact shop name or a plus code here once you have it). These show on the contact page, footer, invoices and checkout. Add a lab with **Add a lab**; the first lab is the main one.
- **Home collection:** on/off, fee, and when it is free (always / above an order value / never). Currently free, shown as ~~₹100~~ FREE.
- **Time slots:** one per line, e.g. `7:00 – 8:00 AM`. **Limit per time slot:** 0 means no limit (recommended: a blood draw takes 5 minutes). **Days ahead:** how far ahead customers can book.
- **Reports & invoices:** pathologist name, registration number, quality line for the footer, invoice footer note.
- **Home page:** years of service, happy patients, testimonials.

---

## Good to know

- Customers never pay online. They pay at the visit or at the lab.
- Prices are checked by the database when a customer books, so nobody can change a price in their browser.
- Only admins can see other people's bookings, reports and prescriptions.

**Something wrong?** Note the booking number and what you clicked, and send it to the developer.
