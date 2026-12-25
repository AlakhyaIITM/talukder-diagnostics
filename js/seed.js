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
  bestseller_id: 'pkg-basic-health-checkup',
  lab_name: "Talukder's Diagnostics",
  tagline: 'Accurate blood tests at honest prices. Free home sample collection. Reports in 24 hours.',
  phone: '7602796041',
  phone2: '7479126549',
  whatsapp: '7602796041',
  email: 'talukders.diagnostics@gmail.com',
  // The two labs, from their Google Maps listings. pin = exact location (directions, collectors'
  // routes); map_query = name and address for the embedded map, which then shows the Google listing.
  labs: [
    { id: 'falakata', name: 'Falakata', address: 'Main Road, Babupara, Falakata, Alipurduar, West Bengal 735211',
      map_query: "TALUKDER'S DIAGNOSTICS, Main Road, Babupara, Falakata, West Bengal 735211", pin: '26.5210756, 89.2009618',
      timings: 'Open every day: 7:00 AM – 9:00 PM', place_url: 'https://maps.google.com/?cid=4430773524810230397', review_url: '' },
    { id: 'jateswar', name: 'Jateswar', address: 'Radha Rani Medical, Jateswar, Alipurduar, West Bengal 735216',
      map_query: '', pin: '26.6037297, 89.1414483', // inside Radha Rani Medical: the map shows a red pin rather than the pharmacy's listing
      timings: 'Open every day: 7:00 AM – 9:00 PM', place_url: '', review_url: '' },
  ],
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
  // Reference-lab partner, shown on the home page. Facts are GD Labs' own published figures
  // (gd-lab.com, Dec 2026), written in our words and linked back. Set show: false to hide the section.
  // The lab is a GD Labs franchise, which covers using GD's name.
  partner: {
    show: true,
    name: 'GD Labs',
    legal: 'General Diagnostics International Pvt. Ltd.',
    url: 'https://gd-lab.com/',
    blurb: 'Tests that need advanced equipment are sent to GD Labs, a national reference laboratory headquartered in Navi Mumbai. Your sample is collected here, by us, and your report comes back to your account as usual.',
    stats: [
      { value: '1.5 Million+', label: 'patients a year' },
      { value: '1,500+', label: 'tests on the menu' },
      { value: '2,500+', label: 'collection centres' },
      { value: '800+', label: 'hospitals served' },
    ],
    accreditations: [
      { name: 'NABL', body: 'National Accreditation Board for Testing and Calibration Laboratories, India' },
      { name: 'CAP', body: 'College of American Pathologists, USA' },
      { name: 'CDC', body: 'Centers for Disease Control and Prevention, Atlanta, USA' },
      { name: 'ERNDIM', body: 'European quality scheme for metabolic disorder testing, UK' },
      { name: 'PMF', body: 'Preventive Medicine Foundation, Taiwan' },
    ],
    highlights: [
      'Labs run 24 × 7, all year round',
      'UTICA quality-control technology on every run',
      '35+ labs in India and 5 abroad on one lab system',
    ],
  },
  // Google reviews of the main lab on the home page (Places API key: see docs/SETUP.md). Empty = off.
  google_api_key: '',
  google_place_id: '', // optional: found from the lab's map name when empty
  // The lab's own patient quotes, shown when Google reviews aren't set up or can't load.
  testimonials: [],
};

// ------------------------------------------------------------------
//  Demo-only data (users, bookings) — never goes to Supabase
// ------------------------------------------------------------------
export const DEMO_ADMIN = { phone: '9999999999', password: 'admin123', name: 'Lab Admin' };
export const DEMO_CUSTOMER = { phone: '9876543210', password: 'demo123', name: 'Amit Kumar' };
// Phlebotomists who collect home samples, one per lab
export const DEMO_COLLECTORS = [
  { phone: '9000000009', password: 'collect123', name: 'Ratan Barman', lab_id: 'falakata', incentive_per_sample: 30 },
  { phone: '9000000008', password: 'collect123', name: 'Bijoy Roy', lab_id: 'jateswar', incentive_per_sample: 30 },
];

// [name, phone, gender, age, address]; addresses are made up, around the two labs
export const DEMO_PEOPLE = [
  ['Ananya Das', '9830011122', 'F', 29, 'Ward 3, near Falakata Bus Stand, Falakata'],
  ['Rohit Sharma', '9831022233', 'M', 41, 'Hospital Road, Falakata'],
  ['Priya Barman', '9832033344', 'F', 35, 'College Para, Falakata'],
  ['Sourav Ghosh', '9833044455', 'M', 52, 'Station Road, Falakata'],
  ['Meera Roy', '9834055566', 'F', 63, 'Subhash Pally, Falakata'],
  ['Arjun Sarkar', '9835066677', 'M', 24, 'Jateswar Bazar, Jateswar'],
  ['Fatima Khatun', '9836077788', 'F', 38, 'School Para, Jateswar'],
  ['Debashis Mondal', '9837088899', 'M', 67, 'Near Jateswar Rail Gate, Jateswar'],
  ['Neha Gupta', '9838099900', 'F', 31, 'Main Road, Jateswar'],
  ['Kunal Sen', '9839000011', 'M', 45, 'Netaji Para, Falakata'],
];

/** The lab's real referrers: in the demo and in supabase/seed.sql. Add more from Admin → Referrals → Referrers. */
export const REFERRERS = [
  { kind: 'pharmacy', name: 'Radha Rani Medical', place: 'Jateswar', phone: '' },
  { kind: 'phlebotomist', name: 'Sourav Shil', place: '', phone: '' },
];
/** The starting stock list (standard tube colour codes, ISO 6710). Same as the inventory migration. */
export const INVENTORY = [
  ['EDTA tube (lavender cap)', 'tube', 'edta', [], 'pcs', 50],
  ['Serum tube with gel (yellow cap)', 'tube', 'serum', [], 'pcs', 50],
  ['Plain tube (red cap)', 'tube', 'plain', [], 'pcs', 20],
  ['Citrate tube (light blue cap)', 'tube', 'citrate', [], 'pcs', 20],
  ['Fluoride tube (grey cap)', 'tube', 'fluoride', [], 'pcs', 30],
  ['Heparin tube (green cap)', 'tube', 'heparin', [], 'pcs', 10],
  ['ESR tube (black cap)', 'tube', 'esr', [], 'pcs', 20],
  ['Blood culture bottle', 'tube', 'culture', [], 'pcs', 5],
  ['Urine container (sterile)', 'container', 'urine', [], 'pcs', 30],
  ['24-hour urine container', 'container', 'urine24', [], 'pcs', 5],
  ['Stool container', 'container', 'stool', [], 'pcs', 10],
  ['Sputum container', 'container', 'sputum', [], 'pcs', 10],
  ['Vacutainer needle 21G', 'needle', 'needle', [], 'pcs', 50],
  ['Needle holder', 'needle', '', [], 'pcs', 5],
  ['Butterfly needle 23G (scalp vein set)', 'needle', '', [], 'pcs', 20],
  ['Syringe 5 ml with needle', 'needle', '', [], 'pcs', 30],
  ['Syringe 2 ml with needle', 'needle', '', [], 'pcs', 30],
  ['Alcohol swabs', 'consumable', 'swab', [], 'pcs', 100],
  ['Gloves', 'consumable', '', [], 'pairs', 50],
  ['Cotton roll', 'consumable', '', [], 'rolls', 2],
  ['Plaster strips', 'consumable', '', [], 'pcs', 50],
  ['Tourniquet', 'consumable', '', [], 'pcs', 2],
  ['Sharps container', 'consumable', '', [], 'pcs', 1],
  ['Biohazard bags', 'consumable', '', [], 'pcs', 20],
  ['Dengue NS1 rapid kit', 'kit', '', ['ns1'], 'tests', 10],
  ['Dengue IgG/IgM rapid kit', 'kit', '', ['dengue-igg-rapid', 'dengue-igm-rapid'], 'tests', 10],
  ['Malaria antigen rapid kit', 'kit', '', ['mal'], 'tests', 10],
  ['HBsAg rapid kit', 'kit', '', ['hbsag'], 'tests', 10],
  ['HIV rapid kit', 'kit', '', ['hiv-rapid-card-test'], 'tests', 10],
  ['HCV rapid kit', 'kit', '', ['hcv-card-test'], 'tests', 10],
  ['Urine pregnancy kit', 'kit', '', ['urine-pregnancy-test'], 'tests', 10],
].map(([name, kind, use_key, for_tests, unit, low_at], i) => ({ name, kind, use_key, for_tests, unit, low_at, sort: i + 1 }));
/** Made-up referrers for the demo only. */
export const DEMO_REFERRERS = [
  { kind: 'doctor', name: 'Dr. S. Mukherjee', place: 'Mukherjee Clinic, Falakata', phone: '9800011111' },
  { kind: 'doctor', name: 'Dr. R. Basu', place: 'Basu Nursing Home, Jateswar', phone: '9800022222' },
  { kind: 'doctor', name: 'Dr. P. Sarkar', place: 'Sarkar Polyclinic, Falakata', phone: '' },
  { kind: 'pharmacy', name: 'Maa Tara Medical Hall', place: 'Station Road, Falakata', phone: '9800055555' },
  { kind: 'pharmacy', name: 'Sen Pharmacy', place: 'Jateswar Bazar', phone: '' },
  { kind: 'lab', name: 'Dooars Path Lab', place: 'Birpara', phone: '9800066666' },
];
/** Names typed at checkout that aren't on the list yet (the admin links them in the report). */
export const DEMO_TYPED_REFERRERS = ['Dr. K. Ghosh', 'Dr K Ghosh'];
