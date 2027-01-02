# Talukder's Diagnostics

Book a blood test from your phone, have the sample taken at home, and get the report back on the same phone. This is the website and daily workspace of a real diagnostic lab in Falakata and Jateswar, West Bengal.

**[Open the live site → talukdersdiagnostics.in](https://talukdersdiagnostics.in)**

<a href="https://talukdersdiagnostics.in"><img src="docs/media/demo.gif" alt="A patient searches for a thyroid test and books a home visit, the lab confirms it, records the payment and uploads the report, and the patient downloads it" width="100%"></a>

<sub>Recorded from the app itself with sample data. No real patient appears anywhere on this page.</sub>

## What this does

Booking a blood test in a small town usually means phone calls, a queue, and another trip to pick up a paper report.

Here, a patient finds the test, sees the price, picks a time, and someone comes home to take the sample. They pay at the visit. When the report is ready, it is waiting in their account.

Behind the scenes, the same app runs the lab: bookings, home visits, bills, stock and reports, without a notebook or a spreadsheet.

## For patients

<img src="docs/media/patient.png" alt="Four phone screens: the home page, a booking received, a finished booking with its report, and a phlebotomist's list of visits" width="100%">

- **Find a test fast.** About 400 tests, each with its price and a short description in plain words.
- **Book for the family.** Yourself, a parent, or anyone at home, from one account.
- **Home or lab.** Choose a day and a time slot. Home collection is free.
- **Only have a prescription?** Send a photo of it. The lab reads it and calls back.
- **Pay at the visit.** Cash, UPI or card. Nothing is paid online.
- **Every report in one place.** Past tests, reports and bills stay in the account.
- **Works like an app.** Add it to the home screen and turn on updates, such as "your report is ready".

## For the lab

<img src="docs/media/lab.png" alt="Two lab screens: today's bookings and the month's bills" width="100%">

- **One next step.** Every booking shows a single button: confirm, sample taken, take payment, upload report, send. Nobody has to remember what comes next.
- **Home visits in order.** Each phlebotomist sees only their own visits, with a route that opens in Google Maps.
- **Bills that make themselves.** Part payments, discounts, printing and WhatsApp are built in.
- **Money at a glance.** What came in, what went out, and what is left this month.
- **Stock that warns you.** Tubes and needles are counted as they are used, with a reminder when they run low.
- **Full control.** Change prices, add tests, run offers and edit the site without touching code.

## How it works

1. **The patient books** a test and a time.
2. **The lab confirms** on a call or WhatsApp.
3. **A phlebotomist visits**, takes the sample and the payment.
4. **The lab uploads** the report once the bill is paid.
5. **The patient downloads** it from their account.

## Privacy

Medical reports are personal, so privacy is part of the design:

- Patients can open only their own bookings, bills and reports.
- Reports and prescriptions are kept in private storage, and a link to open one stops working after 10 minutes.
- Phlebotomists see only the visits given to them.
- Patients agree before their details are used, and a child's booking needs a parent or guardian.
- Anyone with an account can download their data, or ask to correct or delete it.

## What we believe

1. **A phone is enough.** Most patients will never open this on a computer, so every page is made for a small screen first.
2. **Show the price.** People should know what a test costs before they book it.
3. **One step at a time.** Busy staff need the next button, not a dashboard full of choices.
4. **Everyone should be able to use it.** Readable text, large buttons, and full use with a keyboard or a screen reader.

## More

| You want to… | Go to |
|---|---|
| Book a test or look around | [talukdersdiagnostics.in](https://talukdersdiagnostics.in) |
| Run the lab from the app | [Admin guide](docs/ADMIN-GUIDE.md) |
| Run, launch or change the code | [Technical guide](supabase/README.md) |

Designed and built by [Alakhya Sarkar](https://www.linkedin.com/in/alakhya-sarkar/) for Talukder's Diagnostics.
