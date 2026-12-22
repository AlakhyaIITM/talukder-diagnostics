// Starting data. Used by demo mode, and by tools/gen-seed-sql.mjs to
// produce supabase/seed.sql (catalog, offers & settings only).

// The catalogue is the lab's real price list: see js/catalog.js (generated from tools/catalog-source.txt).
import { CATALOG } from './catalog.js';
export { CATALOG };

/** Offers with dates relative to "today" (days offset). */
export const OFFERS_REL = [
  { id: 'off-winter', title: 'Winter Wellness Sale — 20% off all health packages', description: 'Extra 20% off every health package. Limited time!', discount_type: 'percent', value: 20, applies_to: 'packages', item_ids: [], coupon_code: null, min_order: null, max_discount: null, start: -21, end: 40, active: true, show_banner: true },
  { id: 'off-vit', title: 'Vitamin Week — 15% off Vitamin D & B12', description: 'Get your vitamin levels checked this winter.', discount_type: 'percent', value: 15, applies_to: 'selected', item_ids: ['vitd', 'b12', 'fol'], coupon_code: null, min_order: null, max_discount: null, start: -3, end: 10, active: true, show_banner: false },
  { id: 'off-first', title: '₹100 off your first booking', description: 'Use code FIRST100 on orders of ₹500 or more.', discount_type: 'flat', value: 100, applies_to: 'all', item_ids: [], coupon_code: 'FIRST100', min_order: 500, max_discount: null, start: -60, end: 120, active: true, show_banner: true },
  { id: 'off-senior', title: 'Senior citizens — 15% off (max ₹500)', description: 'Use code SENIOR15. Please carry age proof.', discount_type: 'percent', value: 15, applies_to: 'all', item_ids: [], coupon_code: 'SENIOR15', min_order: null, max_discount: 500, start: -60, end: 300, active: true, show_banner: false },
  { id: 'off-puja', title: 'Puja Special — Flat 25% off', description: 'Festive season offer (ended).', discount_type: 'percent', value: 25, applies_to: 'all', item_ids: [], coupon_code: null, min_order: null, max_discount: null, start: -90, end: -60, active: false, show_banner: false },
];

export const SETTINGS = {
  lab_name: "Talukder's Diagnostics",
  tagline: 'Accurate blood tests at honest prices. Free home sample collection. Reports in 24 hours.',
  phone: '9800000000',
  whatsapp: '9800000000',
  email: 'info@talukderdiagnostics.in',
  address: '12 Station Road, Near City Hospital, Kolkata, West Bengal 700001',
  map_query: 'Station Road, Kolkata',
  timings: 'Mon–Sat: 7:00 AM – 8:00 PM · Sunday: 7:00 AM – 1:00 PM',
  home_collection_fee: 100,          // normal fee, shown struck out: ~~₹100~~ FREE
  free_home_collection_above: 0,     // 0 = always free · 999 = free from ₹999 · '' = always charged
  slots: ['06:30 – 07:30 AM', '07:30 – 08:30 AM', '08:30 – 09:30 AM', '09:30 – 10:30 AM', '10:30 – 11:30 AM', '11:30 AM – 12:30 PM', '04:00 – 05:00 PM', '05:00 – 06:00 PM'],
  slot_capacity: 0, // 0 = no limit: a blood draw takes ~5 minutes, so slots are just a preferred time
  booking_days_ahead: 14,
  accreditation: 'Fully automated analysers · Reports verified by MD Pathologist',
  pathologist: 'Dr. A. Talukder, MD (Pathology)',
  reg_no: 'Clinical Est. Reg. No. WB/XXXX/2020',
  invoice_note: 'Diagnostic services are exempt from GST. This is a computer-generated invoice.',
  years: 10,
  happy_patients: '25,000+',
  testimonials: [
    { name: 'Sumita Chakraborty', text: 'The collection person came at 7 AM sharp. Painless, and the report was on WhatsApp the same evening.', rating: 5 },
    { name: 'Rajib Hossain', text: 'Much cheaper than the big chains for the full body checkup. Staff explained everything politely.', rating: 5 },
    { name: 'Pooja Agarwal', text: 'Booked for my parents online — very easy. Reports were in my account next day.', rating: 4 },
  ],
};

// ------------------------------------------------------------------
//  Demo-only data (users, bookings) — never goes to Supabase
// ------------------------------------------------------------------
export const DEMO_ADMIN = { phone: '9999999999', password: 'admin123', name: 'Lab Admin' };
export const DEMO_CUSTOMER = { phone: '9876543210', password: 'demo123', name: 'Amit Kumar' };

export const DEMO_PEOPLE = [
  ['Ananya Das', '9830011122', 'F', 29, 'Flat 3B, Lake Gardens, Kolkata 700045'],
  ['Rohit Sharma', '9831022233', 'M', 41, '45 Park Street, Kolkata 700016'],
  ['Priya Banerjee', '9832033344', 'F', 35, '22/1 Jodhpur Park, Kolkata 700068'],
  ['Sourav Ghosh', '9833044455', 'M', 52, '7 Hazra Road, Kolkata 700026'],
  ['Meera Iyer', '9834055566', 'F', 63, 'Salt Lake Sector 2, BD-114, Kolkata 700091'],
  ['Arjun Roy', '9835066677', 'M', 24, '12 Gariahat Road, Kolkata 700019'],
  ['Fatima Khatun', '9836077788', 'F', 38, '3 Park Circus, Kolkata 700017'],
  ['Debashis Mondal', '9837088899', 'M', 67, '89 Dum Dum Road, Kolkata 700030'],
  ['Neha Gupta', '9838099900', 'F', 31, '15 Camac Street, Kolkata 700017'],
  ['Kunal Sen', '9839000011', 'M', 45, '5 Behala Chowrasta, Kolkata 700034'],
];

export const DEMO_DOCTORS = ['Dr. S. Mukherjee', 'Dr. R. Basu', 'Dr. P. Sarkar', 'Self', 'Self', 'Self'];
