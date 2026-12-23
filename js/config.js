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
  SUPABASE_URL: '',        // e.g. 'https://abcdxyz.supabase.co'
  SUPABASE_ANON_KEY: '',   // Project Settings → API → anon public key

  // Customers log in with phone + password. Internally each phone number
  // is turned into a placeholder e-mail like 919876543210@<this domain>.
  // No mail is ever sent to it. Don't change it after customers sign up.
  PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in',

  COUNTRY_CODE: '91',
  CURRENCY: 'INR',
};

export const DEMO_MODE = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
