# Go-live setup

Step by step, with what to click. Everything here is free. Use the **lab's own accounts** (Google, GitHub, Supabase, Cloudflare), so the lab owns the site and its data.

You need about an hour for parts 1–3. The Google Business Profile (part 4) needs a few days for Google to verify each lab.

---

## 1. Database (Supabase)

1. Go to [supabase.com](https://supabase.com) → **Start your project** → sign in with the lab's GitHub or Google account.
2. **New project**: name `talukder-diagnostics`, a strong database password (save it somewhere safe), region **Mumbai (ap-south-1)**, plan **Free**.
3. When it's ready: **SQL Editor** → **New query**. Paste and **Run** each of these files from this repo, **in this order** (wait for "Success" each time):
   1. `supabase/migrations/20261222000000_init.sql`: tables, security rules, server-side prices
   2. `supabase/migrations/20261223000000_labs_collectors.sql`: two labs, collectors and routes
   3. `supabase/migrations/20261224000000_referrals.sql`: referrers, payouts, staff incentives
   4. `supabase/migrations/20261225000000_part_payments.sql`: an advance at the blood draw and the balance at report pickup
   5. `supabase/migrations/20261226000000_my_tests.sql`: customers attach a prescription to a past booking
   6. `supabase/migrations/20261227000000_report_after_payment.sql`: a report can be uploaded only once the bill is fully paid
   7. `supabase/migrations/20261228000000_ghosted.sql`: "Customer ghosted" and the blacklist
   8. `supabase/migrations/20261229000000_partner_lab.sql`: the GD Labs section on the home page (only fills in a database seeded before it existed)
   9. `supabase/migrations/20261230000000_phlebotomist_referrers.sql`: phlebotomists as referrers
   10. `supabase/migrations/20261231000000_realtime.sql`: admin lists update by themselves when a booking or invoice changes
   11. `supabase/migrations/20270101000000_lab_photos.sql`: a public `site` storage bucket for the lab photos on the home page (only admins can upload)
   12. `supabase/migrations/20270102000000_prescription_bookings.sql`: customers can book with only a prescription (no tests chosen); the lab sets the tests after a call
   13. `supabase/migrations/20270103000000_admin_only_referrals.sql`: only staff record who referred a patient; a referrer sent with an online booking is dropped
   14. `supabase/migrations/20270104000000_no_show.sql`: **No-show** (the patient didn't come; an advance is kept), reopening a no-show, and payments are final (no refunds: a recorded payment can't be removed, a paid invoice can't be deleted)
   15. `supabase/migrations/20270105000000_simple_admin.sql`: remembers when a report was sent to the patient on WhatsApp (the admin's last step)
   16. `supabase/migrations/20270106000000_money.sql`: expenses, rent & salaries, and service fees (per sample only; never for doctors or labs)
   17. `supabase/migrations/20270107000000_hardening.sql`: fixes from Supabase's security and performance advisors (no visible change)
   18. `supabase/migrations/20270108000000_inventory.sql`: stock of tubes, containers, needles and kits at each lab, and the costs window after each report
   19. `supabase/migrations/20270109000000_phlebotomists.sql`: phlebotomist logins see only their visits and their own fees; the fee is typed per booking
   20. `supabase/migrations/20270110000000_password_length.sql`: passwords need at least 8 characters
   21. `supabase/migrations/20270111000000_policy_split.sql`: one read rule per table (Supabase performance advisor; no visible change)
   22. `supabase/migrations/20270112000000_rls_initplan.sql`: the access rules check the role once per request instead of once per row (no visible change)
       - then `supabase/migrations/20270114000003_referrer_names_admin_only.sql`: only staff get the list of referrer names (the walk-in form)
   23. `supabase/migrations/20270113000000_push.sql`: phone notifications (the messages, who gets them, and the 15-minute schedule). Nothing is sent until section 5 is done.
       - then `supabase/migrations/20270114000000_push_caller_secret.sql`: only the database can call the notification function (no visible change)
   24. `supabase/migrations/20270113000001_push_tidy.sql`: fixes from Supabase's security advisor for the notifications (no visible change)
       - then `supabase/migrations/20270114000001_helpers_not_in_api.sql`: helper functions no page calls are taken off the API (no visible change)
   25. `supabase/seed.sql`: the test catalogue, sample offers, settings, and the lab's referrers (Radha Rani Medical, Sourav Shil)
       - then `supabase/migrations/20270114000002_no_anon_writes.sql`: visitors who are not signed in can only read (no visible change)
       - then `supabase/migrations/20270114000004_server_checks.sql`: the database checks what the browser sends (time slots, coupons, booking numbers, limits per account), customers no longer see the lab's own fields (notes, fees, who referred or collected), sign-up needs a matching phone, a password change needs the current password, and admin live updates use a private channel. Accounts can no longer be made from the Supabase dashboard without a phone: make them on the website.
       - then `supabase/migrations/20270115000000_sample_collected_notice.sql`: the patient gets a message when their sample has been collected.

   Every file is safe to run again if something stops halfway.
4. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" and leave "Secure password change" off. (Customers log in with their phone number, and no mail is ever sent.) On the same page set **Minimum password length** to **8**, as the website asks for.
   Leave **Authentication → Emails → SMTP Settings → custom SMTP** off: every customer's login address is the lab's Gmail with their number added, so any login or reset e-mail would land in that inbox.
   **Realtime → Settings**: turn **off** "Allow public access". The admin's live updates use a private channel that only admins can join.
5. **Project Settings → API**: copy the **Project URL** and the **anon public** key. Never copy the `service_role` key anywhere.

## 2. Website

1. In this repo, open `js/config.js` and paste the two values:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJ...',
   ```
   The anon key is public by design; the database's security rules protect the data. Commit and push.

   Maps work without any key. Optionally, `GOOGLE_MAPS_EMBED_KEY` switches the embedded maps to Google's official Maps Embed API (free and unlimited, but it needs a Google Cloud project with a billing account). If you add one, restrict it in Google Cloud → **Credentials** to the site's address and to the **Maps Embed API** only.
2. Go to [Cloudflare Pages](https://pages.cloudflare.com) → **Create** → **Connect to Git** → choose this repo.
   - Framework preset: **None**. Build command: *(empty)*. Output directory: `/`.
   - **Save and deploy.** The site is live at `https://<name>.pages.dev` in a minute. The lab's own domain, `talukdersdiagnostics.in`, is added under **Custom domains** and is the main address.
   - Nothing else to set in Cloudflare: `_headers` (security headers, browser caching of pictures) and `_redirects` (the repo's tests, tools, docs and database files are not served) come with the repo. If the Supabase project ever changes, update its address in `_headers` as well as in `js/config.js`, or the site can't reach it.
   - Back in Supabase → **Authentication → URL Configuration**: set **Site URL** to the live address (`https://talukdersdiagnostics.in`; keep the `*.pages.dev` address too, as it still works) and add it under **Redirect URLs**.
3. GitHub → this repo → **Settings → Secrets and variables → Actions** → add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (same values). The keep-alive job uses them to stop the free database from pausing after a week without visits.

## 3. Admin account

1. Open the live site → **Create account** with the owner's mobile number and a strong password.
2. In Supabase → **SQL Editor**, run (with the owner's 10-digit number):
   ```sql
   update public.profiles set role = 'admin' where phone = '98XXXXXXXX';
   ```
3. Log out and in again. You land on the **Admin** dashboard.
4. **Admin → Settings**: the real lab name, phone, WhatsApp, addresses, hours, pathologist and registration number. **Admin → Offers**: replace the sample offers with your own.
5. Collectors and technicians sign up themselves; then **Admin → Customers → Make collector**. See [ADMIN-GUIDE.md](ADMIN-GUIDE.md).
6. Make a test booking end to end: book as a customer → confirm, collect, upload a report, create an invoice as admin → check the customer's **My bookings**.

---

## 4. Google Business Profile (free)

Do this for the **Falakata** lab; Jateswar doesn't need one. A profile puts the lab on Google Maps and Search with its hours, phone, photos and reviews.

### Create and verify
1. Go to [business.google.com](https://business.google.com) → **Manage now**, signed in with the lab's Google account.
2. Business name: exactly as on the signboard, e.g. *Talukder's Diagnostics, Falakata*. Category: **Medical laboratory** (add *Blood testing service* as a second category later).
3. **Do you want to add a location customers can visit?** → **Yes**, enter the address and drop the pin on the exact building.
4. **Do you provide deliveries or home and office visits?** → **Yes**, and add the areas your collectors cover.
5. Phone number and website (the Cloudflare Pages address, or your domain).
6. **Verify.** Google offers one of: a phone call or SMS, an email, a short video of the signboard and inside of the lab, or a postcard by post (about 5–14 days). Follow its steps; until verified the profile isn't public.
7. When verified, add opening hours, photos (signboard, reception, collection room) and a short description.

### Copy the two links into the site
1. **Review link:** in the profile (open Google Maps or search the lab's name while signed in) → **Ask for reviews** (or **Get more reviews**) → **Copy link**. It looks like `https://g.page/r/…/review`.
2. **Maps link:** open the lab in Google Maps → **Share** → **Copy link** (`https://maps.app.goo.gl/…`).
3. On the website: **Admin → Settings → Our labs** → paste both links into that lab's **Google review link** and **Google Maps page link** boxes → **Save**.

Once saved, the site shows **Rate us on Google** on the home page, footer, contact page and a customer's completed booking; the WhatsApp **Report ready** message ends with the link, and **Ask for a Google review** appears on completed bookings. A lab without links simply doesn't show the buttons.

### Google reviews on the home page (free)
The home page can show Falakata's Google rating and its latest reviews (up to 5, chosen by Google), loaded live from Google's official **Places API**. Google's terms don't allow copying reviews onto a website by hand or by scraping, so this is the permitted way.

1. Open [console.cloud.google.com](https://console.cloud.google.com) with the lab's Google account and create a project (e.g. *Talukder Diagnostics website*).
2. **Billing:** Google asks for a card even for free use. Places gives a free monthly allowance (about 1,000 review lookups a month at the time of writing; check Google's [pricing page](https://developers.google.com/maps/billing-and-pricing/pricing)).
3. **APIs & Services → Library →** search **Places API (New)** → **Enable**.
4. **Keep it free:** **APIs & Services → Places API (New) → Quotas** → set the requests-per-day limit to **30**. 30 a day stays under the free allowance, so the bill can't pass ₹0. When the day's limit is used up, the home page shows your own testimonials instead.
5. **APIs & Services → Credentials → Create credentials → API key**, then **Edit** the key:
   - **Application restrictions → Websites:** add your site, `https://talukdersdiagnostics.in/*` (and the `*.pages.dev` address, which still works).
   - **API restrictions → Restrict key → Places API (New)**.
6. Paste the key into **Admin → Settings → Google reviews → Google Maps API key → Save**.

The site finds the listing from Falakata's **Map search text**. If the wrong place's reviews appear, paste the right **Place ID** (from Google's [Place ID finder](https://developers.google.com/maps/documentation/javascript/examples/places-placeid-finder)) into **Google Place ID**.

The key is visible to anyone who opens the website's code, as with every Google Maps key on a website. The two restrictions in step 5 stop anyone else from using it.

### Check the search data
The site describes each lab to Google (name, address, phone, email, map) as schema.org `MedicalBusiness` data. After go-live, paste the site's address into Google's [Rich Results Test](https://search.google.com/test/rich-results): it should detect the `MedicalBusiness` data for each lab with no errors.

Tip: reply to every review, good or bad, from the Business Profile. Never offer discounts in exchange for reviews; Google removes those.

---

## 5. Phone notifications (free)

Messages to phones (new bookings for the owner, visits for phlebotomists, "report ready" for patients) go out through a small Supabase Edge Function, `supabase/functions/send-push`. They use Web Push, which costs nothing and needs no app store.

1. **A key pair (once).** On any computer with Node.js:
   ```sh
   node -e "const c=require('crypto');const {privateKey:k}=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'});const j=k.export({format:'jwk'});console.log('public ',Buffer.concat([Buffer.from([4]),Buffer.from(j.x,'base64url'),Buffer.from(j.y,'base64url')]).toString('base64url'));console.log('private',j.d)"
   ```
   Put the **public** value in `js/config.js` as `PUSH_PUBLIC_KEY`, then commit and push. The **private** value goes only into step 2. Never into the repo, a chat or an email.
2. **Supabase → Edge Functions → Secrets**: add
   - `VAPID_PUBLIC_KEY`: the public value
   - `VAPID_PRIVATE_KEY`: the private value
   - `VAPID_SUBJECT`: `mailto:` followed by the lab's email, e.g. `mailto:talukders.diagnostics@gmail.com`
3. **Deploy the function** with "Verify JWT" **off**: it is called by the database, not by people, and it only ever sends a message the database has written, once. With the Supabase CLI: `npx supabase functions deploy send-push --no-verify-jwt --project-ref <ref>`. Or, in the dashboard: **Edge Functions → Deploy a new function → Via editor**, name it `send-push`, paste `supabase/functions/send-push/index.ts`, and turn off "Verify JWT" in its settings.
   The function still refuses every call but the database's own: the database sends a secret that only the database and the function can read (in `public.push_config`, set up by `20270114000000_push_caller_secret.sql` in part 1). Run that file before deploying this version of the function, or the function refuses the database's calls too.
4. **Tell the database where the function is.** In **SQL Editor** (with your project's address):
   ```sql
   insert into public.push_config (id, function_url) values (1, 'https://<ref>.supabase.co/functions/v1/send-push')
   on conflict (id) do update set function_url = excluded.function_url;
   ```
5. **Check it.** On a phone, log in on the live site, open **Profile → Notifications** and turn on **This phone**. Make a booking from another login: the owner's phone gets **New booking**. In **SQL Editor**, `select kind, title, sent_at, sent_count, error from public.notifications order by id desc limit 10;` shows every message, when it went, to how many phones, and any error.

Changing the key pair later means everyone turns notifications on again once. iPhones need iOS 16.4 or later and the site added to the home screen (the site explains the two taps).

## If something goes wrong

| Problem | Fix |
|---------|-----|
| "Account created, but auto-login failed" | Part 1, step 4: turn off "Confirm email" |
| The site still shows the yellow **Demo mode** bar | `js/config.js` is empty on the live site: check both values were pushed and Cloudflare redeployed |
| "relation … does not exist" or a missing column | A migration was skipped: run the files in part 1, step 3 again, in order |
| Free database paused | Supabase dashboard → **Restore project**; check the keep-alive secrets (part 2, step 3) |
