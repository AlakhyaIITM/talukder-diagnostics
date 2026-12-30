-- Visitors who are not signed in only ever read: the catalogue, the offers and the settings (and they call
-- get_coupon). No page writes anything for them. But the project's default grants gave them insert, update
-- and delete rights on every table, and the row level security rules refuse an insert only AFTER the
-- table's BEFORE INSERT triggers have run. So an anonymous POST to /rest/v1/bookings ran check_blacklist,
-- the pricing and the other booking triggers first, and check_blacklist's message told the caller whether
-- a phone number is on the blacklist.
-- With these rights gone, such a write is refused before any default value, trigger or rule runs.
-- No visible change for the site. Safe to run again.
-- A table added later gets the project's default grants again: revoke there too.
revoke insert, update, delete on all tables in schema public from anon;
