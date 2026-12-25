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

  // Customers log in with phone + password. Internally each phone number
  // is turned into a placeholder e-mail like 919876543210@<this domain>.
  // No mail is ever sent to it. Don't change it after customers sign up.
  PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in',

  // Optional: a Google Maps Embed API key (free, unlimited use; needs a Google Cloud project).
  // Empty = the standard keyless Google map, which works just as well for a pin.
  // If you add one, restrict it to this site's address in Google Cloud → Credentials.
  GOOGLE_MAPS_EMBED_KEY: '',

  COUNTRY_CODE: '91',
  CURRENCY: 'INR',
};

export const DEMO_MODE = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
