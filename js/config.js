// =====================================================================
//  SITE CONFIGURATION
// ---------------------------------------------------------------------
//  While SUPABASE_URL / SUPABASE_ANON_KEY are empty the site runs in
//  DEMO MODE: all data (fake tests, bookings, users) lives in this
//  browser's localStorage. Paste your Supabase keys to go live.
//  (The anon key is public by design — security comes from the
//  Row Level Security rules in supabase/migrations/.)
// =====================================================================

export const CONFIG = {
  SUPABASE_URL: 'https://wvvpoiqdhtsunorhsary.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_04i9O2Oxvi8NclkL_UyrIQ_tJAU4ntU', // publishable key (public by design)

  // Customers log in with phone + password. Internally each phone number is turned into
  // a login e-mail: {phone} becomes 919876543210. Supabase only accepts addresses on a real
  // mail domain, so this uses the lab's own Gmail with a +tag (mail to any +tag lands in
  // that inbox). With "Confirm email" off, no mail is sent. Don't change it after people sign up.
  PHONE_LOGIN_EMAIL: 'talukders.diagnostics+{phone}@gmail.com',

  // Optional: a Google Maps Embed API key (free, unlimited use; needs a Google Cloud project).
  // Empty = the standard keyless Google map, which works just as well for a pin.
  // If you add one, restrict it to this site's address in Google Cloud → Credentials.
  GOOGLE_MAPS_EMBED_KEY: '',

  // Phone notifications: the PUBLIC half of the VAPID key pair (public by design). The private half
  // is only in Supabase → Edge Functions → Secrets (VAPID_PRIVATE_KEY). See docs/SETUP.md, section 5.
  PUSH_PUBLIC_KEY: 'BNIe6lQnyAT40E_reH1aKNH0U3Q1gMrvfSj6DGuGl0_ihGyOx2E5l1xOa2mrnbT3zRrXfC16kw5OWPsx6ObzEz4',

  COUNTRY_CODE: '91',
  CURRENCY: 'INR',
};

export const DEMO_MODE = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
