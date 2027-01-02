# If patient data leaks: what to do

Use this if someone saw, copied, changed or deleted patient data they shouldn't have, if an admin login or a staff phone is stolen, or if the site is hacked. When unsure, treat it as a breach.

| By when | Do this | Who |
|---|---|---|
| **At once** | Note the time you found out. Stop it: change the admin password, sign out stolen devices, and in Supabase replace any leaked key. Don't delete anything: it is evidence. | Website admin |
| **Within 6 hours** | Report it to CERT-In, the government's cyber agency: see [cert-in.org.in](https://www.cert-in.org.in). Send what you know; add the rest later. | Website admin, with the owner |
| **Same day** | Save the logs from Supabase and Cloudflare before they expire. | Website admin |
| **Without delay** | Tell each affected patient: what happened, which data, what it could mean, what you did, what they should do, and who to call. *(Required by the DPDP Act from 13 May 2027; do it before then too.)* | Owner |
| **Without delay, then full details within 72 hours** | Tell the Data Protection Board of India. *(From 13 May 2027.)* | Owner |
| **Within a month** | Write down the cause and the fix. | Website admin |

## Write down
- When it began, when you found it, and how
- Which data, and how many patients
- What you did, and when
- Who you told, and the reference numbers

## Known gap: logs
CERT-In's 2022 directions ask for 180 days of logs, kept in India. The free Supabase and Cloudflare plans keep them for much less, and this database is in Ireland. Save logs by hand when something looks wrong, and ask the lawyer whether that is enough for a lab this size.
