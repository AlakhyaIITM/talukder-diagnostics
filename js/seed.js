// Fake/sample data. Used by demo mode, and by tools/gen-seed-sql.mjs to
// produce supabase/seed.sql (catalog, offers & settings only).

// [id, name, category, price, mrp, sample, preparation, reportTime, description, popular, params]
const T = [
  // Haematology
  ['cbc', 'Complete Blood Count (CBC)', 'Haematology', 350, 500, 'Blood', 'No special preparation', 'Same day', 'Checks red cells, white cells, haemoglobin and platelets. Screens for anaemia, infection and many other conditions.', true, 24],
  ['esr', 'ESR (Erythrocyte Sedimentation Rate)', 'Haematology', 150, 200, 'Blood', 'No special preparation', 'Same day', 'Non-specific marker of inflammation in the body.', false, 1],
  ['hb', 'Haemoglobin (Hb)', 'Haematology', 120, 150, 'Blood', 'No special preparation', 'Same day', 'Measures oxygen-carrying protein in the blood; used to detect anaemia.', false, 1],
  ['plt', 'Platelet Count', 'Haematology', 180, 250, 'Blood', 'No special preparation', 'Same day', 'Counts platelets; important in dengue and bleeding disorders.', false, 1],
  ['ps', 'Peripheral Blood Smear', 'Haematology', 250, 350, 'Blood', 'No special preparation', '24 hours', 'Microscopic look at blood cells, reviewed by a pathologist.', false, 1],
  ['bgrp', 'Blood Group & Rh Typing', 'Haematology', 120, 150, 'Blood', 'No special preparation', 'Same day', 'Determines ABO blood group and Rh factor.', false, 2],
  ['retic', 'Reticulocyte Count', 'Haematology', 300, 400, 'Blood', 'No special preparation', '24 hours', 'Measures young red blood cells to assess bone-marrow activity.', false, 1],
  ['ptinr', 'Prothrombin Time (PT/INR)', 'Haematology', 400, 550, 'Blood', 'Inform us about blood-thinner medicines', 'Same day', 'Checks how fast blood clots; used to monitor warfarin therapy.', false, 3],
  // Diabetes
  ['fbs', 'Blood Sugar Fasting (FBS)', 'Diabetes', 80, 120, 'Blood', 'Fasting 8–10 hours (water allowed)', 'Same day', 'Measures glucose after overnight fasting; screens for diabetes.', true, 1],
  ['ppbs', 'Blood Sugar Post Prandial (PPBS)', 'Diabetes', 80, 120, 'Blood', 'Sample 2 hours after a meal', 'Same day', 'Measures glucose 2 hours after eating.', false, 1],
  ['rbs', 'Blood Sugar Random (RBS)', 'Diabetes', 80, 100, 'Blood', 'No special preparation', 'Same day', 'Glucose level at any time of the day.', false, 1],
  ['hba1c', 'HbA1c (Glycated Haemoglobin)', 'Diabetes', 450, 650, 'Blood', 'No fasting needed', 'Same day', 'Average blood sugar over the last 3 months. Key test for diabetes control.', true, 2],
  ['insf', 'Insulin Fasting', 'Diabetes', 700, 950, 'Blood', 'Fasting 8–10 hours', '24 hours', 'Helps assess insulin resistance and PCOS.', false, 1],
  ['gtt', 'Glucose Tolerance Test (GTT)', 'Diabetes', 350, 450, 'Blood', 'Fasting 8–10 hours; takes about 2.5 hours at the lab', 'Same day', 'Glucose measured before and after a glucose drink. Used in pregnancy screening.', false, 3],
  // Thyroid
  ['thy', 'Thyroid Profile (T3, T4, TSH)', 'Thyroid', 450, 700, 'Blood', 'No special preparation (morning sample preferred)', 'Same day', 'Complete check of thyroid function.', true, 3],
  ['tsh', 'TSH (Thyroid Stimulating Hormone)', 'Thyroid', 250, 400, 'Blood', 'No special preparation', 'Same day', 'First-line screening test for thyroid disorders.', true, 1],
  ['fthy', 'Free Thyroid Profile (FT3, FT4, TSH)', 'Thyroid', 650, 900, 'Blood', 'No special preparation', 'Same day', 'Measures the active (free) thyroid hormones.', false, 3],
  ['tpo', 'Anti-TPO Antibodies', 'Thyroid', 1100, 1500, 'Blood', 'No special preparation', '48 hours', 'Detects autoimmune thyroid disease (Hashimoto’s).', false, 1],
  // Liver
  ['lft', 'Liver Function Test (LFT)', 'Liver', 600, 900, 'Blood', 'Fasting 8 hours preferred', 'Same day', 'Bilirubin, liver enzymes and proteins to check liver health.', true, 11],
  ['sgot', 'SGOT (AST)', 'Liver', 150, 200, 'Blood', 'No special preparation', 'Same day', 'Liver/heart enzyme.', false, 1],
  ['sgpt', 'SGPT (ALT)', 'Liver', 150, 200, 'Blood', 'No special preparation', 'Same day', 'Liver enzyme; raised in hepatitis and fatty liver.', false, 1],
  ['bil', 'Bilirubin (Total & Direct)', 'Liver', 200, 280, 'Blood', 'No special preparation', 'Same day', 'Checks for jaundice.', false, 3],
  ['ggt', 'GGT (Gamma GT)', 'Liver', 300, 400, 'Blood', 'No special preparation', 'Same day', 'Sensitive liver enzyme; raised with alcohol use.', false, 1],
  ['hbsag', 'HBsAg (Hepatitis B)', 'Liver', 400, 550, 'Blood', 'No special preparation', 'Same day', 'Screening test for Hepatitis B infection.', false, 1],
  ['hcv', 'Anti-HCV (Hepatitis C)', 'Liver', 700, 950, 'Blood', 'No special preparation', '24 hours', 'Screening test for Hepatitis C infection.', false, 1],
  // Kidney
  ['kft', 'Kidney Function Test (KFT/RFT)', 'Kidney', 650, 950, 'Blood', 'No special preparation', 'Same day', 'Urea, creatinine, uric acid and electrolytes to check kidney health.', true, 8],
  ['creat', 'Serum Creatinine', 'Kidney', 150, 200, 'Blood', 'No special preparation', 'Same day', 'Main marker of kidney function.', false, 1],
  ['urea', 'Blood Urea', 'Kidney', 150, 200, 'Blood', 'No special preparation', 'Same day', 'Waste product cleared by kidneys.', false, 1],
  ['uric', 'Uric Acid', 'Kidney', 180, 250, 'Blood', 'Fasting 4 hours preferred', 'Same day', 'High levels cause gout and kidney stones.', true, 1],
  ['elec', 'Electrolytes (Na, K, Cl)', 'Kidney', 400, 550, 'Blood', 'No special preparation', 'Same day', 'Sodium, potassium and chloride balance.', false, 3],
  ['malb', 'Urine Microalbumin', 'Kidney', 450, 600, 'Urine', 'Early morning urine sample', '24 hours', 'Early sign of kidney damage in diabetes and BP.', false, 1],
  // Heart & Lipid
  ['lipid', 'Lipid Profile', 'Heart & Lipid', 500, 800, 'Blood', 'Fasting 10–12 hours', 'Same day', 'Cholesterol (HDL, LDL), triglycerides — heart risk assessment.', true, 8],
  ['hscrp', 'hs-CRP (High Sensitivity CRP)', 'Heart & Lipid', 600, 800, 'Blood', 'No special preparation', '24 hours', 'Marker of inflammation linked to heart disease risk.', false, 1],
  ['tropi', 'Troponin I', 'Heart & Lipid', 1200, 1500, 'Blood', 'No special preparation', '2 hours', 'Detects heart muscle injury.', false, 1],
  ['cpkmb', 'CPK-MB', 'Heart & Lipid', 600, 800, 'Blood', 'No special preparation', 'Same day', 'Cardiac enzyme.', false, 1],
  ['homo', 'Homocysteine', 'Heart & Lipid', 1100, 1400, 'Blood', 'Fasting 8 hours preferred', '24 hours', 'High levels are linked with heart and stroke risk.', false, 1],
  // Vitamins & Minerals
  ['vitd', 'Vitamin D (25-OH)', 'Vitamins & Minerals', 1200, 1800, 'Blood', 'No special preparation', '24 hours', 'Vitamin D deficiency is very common; causes bone pain and fatigue.', true, 1],
  ['b12', 'Vitamin B12', 'Vitamins & Minerals', 900, 1300, 'Blood', 'No special preparation', '24 hours', 'Low B12 causes tiredness, tingling and anaemia.', true, 1],
  ['iron', 'Iron Studies (Iron, TIBC, %Sat)', 'Vitamins & Minerals', 800, 1100, 'Blood', 'Fasting 8 hours preferred', '24 hours', 'Assesses iron deficiency or overload.', false, 4],
  ['ferr', 'Ferritin', 'Vitamins & Minerals', 600, 850, 'Blood', 'No special preparation', '24 hours', 'Shows the body’s iron stores.', false, 1],
  ['ca', 'Calcium (Serum)', 'Vitamins & Minerals', 180, 250, 'Blood', 'No special preparation', 'Same day', 'Important for bones, nerves and muscles.', false, 1],
  ['mg', 'Magnesium', 'Vitamins & Minerals', 300, 400, 'Blood', 'No special preparation', 'Same day', 'Mineral important for muscles and heart rhythm.', false, 1],
  ['fol', 'Folic Acid', 'Vitamins & Minerals', 900, 1200, 'Blood', 'No special preparation', '24 hours', 'Important in pregnancy and anaemia.', false, 1],
  // Hormones & Fertility
  ['prl', 'Prolactin', 'Hormones & Fertility', 500, 700, 'Blood', 'Morning sample, 2 hours after waking', '24 hours', 'Irregular periods, infertility, milk discharge.', false, 1],
  ['fsh', 'FSH', 'Hormones & Fertility', 500, 700, 'Blood', 'Day 2–3 of cycle for women', '24 hours', 'Fertility and menopause assessment.', false, 1],
  ['lh', 'LH', 'Hormones & Fertility', 500, 700, 'Blood', 'Day 2–3 of cycle for women', '24 hours', 'Fertility assessment, PCOS.', false, 1],
  ['testo', 'Testosterone (Total)', 'Hormones & Fertility', 700, 950, 'Blood', 'Morning sample preferred', '24 hours', 'Male hormone; also tested in PCOS.', false, 1],
  ['amh', 'AMH (Anti-Müllerian Hormone)', 'Hormones & Fertility', 1800, 2400, 'Blood', 'No special preparation', '48 hours', 'Indicates ovarian egg reserve.', false, 1],
  ['cort', 'Cortisol (Morning)', 'Hormones & Fertility', 600, 800, 'Blood', 'Sample between 7–9 AM', '24 hours', 'Stress hormone; adrenal gland function.', false, 1],
  // Pregnancy
  ['bhcg', 'Beta hCG (Quantitative)', 'Pregnancy', 600, 800, 'Blood', 'No special preparation', 'Same day', 'Confirms and monitors early pregnancy.', false, 1],
  ['upt', 'Urine Pregnancy Test', 'Pregnancy', 100, 150, 'Urine', 'Early morning urine preferred', '1 hour', 'Quick pregnancy check.', false, 1],
  // Infections & Fever
  ['widal', 'Widal Test (Typhoid)', 'Infections & Fever', 200, 300, 'Blood', 'No special preparation', 'Same day', 'Screening for typhoid fever.', false, 4],
  ['ns1', 'Dengue NS1 Antigen', 'Infections & Fever', 600, 800, 'Blood', 'Best in first 5 days of fever', 'Same day', 'Early detection of dengue.', true, 1],
  ['dengab', 'Dengue IgG & IgM', 'Infections & Fever', 800, 1100, 'Blood', 'After 5 days of fever', 'Same day', 'Antibodies for dengue infection.', false, 2],
  ['mal', 'Malaria Antigen (Rapid)', 'Infections & Fever', 400, 550, 'Blood', 'No special preparation', '2 hours', 'Detects P. vivax and P. falciparum malaria.', false, 2],
  ['typhi', 'Typhidot (IgM)', 'Infections & Fever', 500, 700, 'Blood', 'No special preparation', 'Same day', 'Rapid typhoid antibody test.', false, 1],
  ['crp', 'CRP (C-Reactive Protein)', 'Infections & Fever', 400, 550, 'Blood', 'No special preparation', 'Same day', 'Marker of infection and inflammation.', false, 1],
  ['hiv', 'HIV I & II Antibody', 'Infections & Fever', 450, 600, 'Blood', 'No special preparation', 'Same day', 'Confidential HIV screening.', false, 1],
  ['vdrl', 'VDRL', 'Infections & Fever', 200, 300, 'Blood', 'No special preparation', 'Same day', 'Screening for syphilis.', false, 1],
  // Urine & Stool
  ['ure', 'Urine Routine & Microscopy', 'Urine & Stool', 150, 200, 'Urine', 'Early morning mid-stream urine', 'Same day', 'Checks for infection, sugar, protein and more.', true, 20],
  ['ucs', 'Urine Culture & Sensitivity', 'Urine & Stool', 600, 800, 'Urine', 'Sterile container; before antibiotics', '48–72 hours', 'Identifies bacteria in urine and the right antibiotic.', false, 1],
  ['sre', 'Stool Routine', 'Urine & Stool', 180, 250, 'Stool', 'Fresh sample in container provided', 'Same day', 'Checks for worms, infection and blood.', false, 10],
  // Arthritis & Bone
  ['ra', 'RA Factor', 'Arthritis & Bone', 400, 550, 'Blood', 'No special preparation', 'Same day', 'Screening for rheumatoid arthritis.', false, 1],
  ['accp', 'Anti-CCP', 'Arthritis & Bone', 1300, 1700, 'Blood', 'No special preparation', '48 hours', 'Specific test for rheumatoid arthritis.', false, 1],
  ['aso', 'ASO Titre', 'Arthritis & Bone', 400, 550, 'Blood', 'No special preparation', 'Same day', 'Recent streptococcal infection; rheumatic fever.', false, 1],
  // Cancer markers
  ['psa', 'PSA (Prostate Specific Antigen)', 'Cancer Markers', 700, 950, 'Blood', 'Avoid cycling/exercise 48 hrs before', '24 hours', 'Prostate screening for men above 50.', false, 1],
  ['ca125', 'CA-125', 'Cancer Markers', 1000, 1400, 'Blood', 'No special preparation', '24 hours', 'Ovarian tumour marker.', false, 1],
  ['cea', 'CEA', 'Cancer Markers', 800, 1100, 'Blood', 'No special preparation', '24 hours', 'Tumour marker for bowel and other cancers.', false, 1],
  ['afp', 'AFP (Alpha Fetoprotein)', 'Cancer Markers', 800, 1100, 'Blood', 'No special preparation', '24 hours', 'Liver tumour marker; also used in pregnancy.', false, 1],
  // Allergy
  ['ige', 'IgE Total', 'Allergy', 600, 800, 'Blood', 'No special preparation', '24 hours', 'Overall allergy tendency.', false, 1],
  ['allp', 'Allergy Panel (Food + Inhalants)', 'Allergy', 3500, 4500, 'Blood', 'No special preparation', '3–4 days', 'Identifies common food and dust/pollen allergies.', false, 60],
];

// [id, name, tag, price, mrp, includes, description, popular]
const P = [
  ['pkg-basic', 'Basic Health Checkup', 'Everyone', 999, 2200, ['cbc', 'fbs', 'lipid', 'creat', 'sgpt', 'tsh', 'ure'], 'Essential yearly screening for adults: blood count, sugar, cholesterol, kidney, liver and thyroid.', false],
  ['pkg-full', 'Full Body Checkup', 'Everyone', 2499, 6500, ['cbc', 'esr', 'fbs', 'hba1c', 'lipid', 'lft', 'kft', 'thy', 'ure', 'vitd', 'b12', 'iron'], 'Our most booked package — a complete head-to-toe check with vitamins and iron.', true],
  ['pkg-adv', 'Advanced Full Body Checkup', 'Everyone', 3999, 9500, ['cbc', 'esr', 'fbs', 'hba1c', 'lipid', 'lft', 'kft', 'thy', 'ure', 'vitd', 'b12', 'iron', 'ferr', 'elec', 'hscrp', 'ca', 'uric'], 'Everything in Full Body plus heart risk marker, electrolytes, ferritin and calcium.', true],
  ['pkg-diab', 'Diabetes Care Package', 'Diabetes', 1299, 2900, ['fbs', 'ppbs', 'hba1c', 'kft', 'malb', 'lipid'], 'For people with diabetes or pre-diabetes: sugar control plus kidney and heart checks.', true],
  ['pkg-women', "Women's Wellness Package", 'Women', 2199, 5200, ['cbc', 'thy', 'vitd', 'b12', 'iron', 'ca', 'prl', 'ure'], 'Thyroid, hormones, vitamins and iron — the checks women need most.', false],
  ['pkg-senior', 'Senior Citizen Package (60+)', 'Seniors', 2999, 7400, ['cbc', 'fbs', 'hba1c', 'lipid', 'lft', 'kft', 'thy', 'vitd', 'b12', 'elec', 'ure', 'psa'], 'Comprehensive check designed for parents and grandparents.', false],
  ['pkg-fever', 'Fever Panel', 'Fever', 1199, 2400, ['cbc', 'widal', 'mal', 'ns1', 'crp', 'ure'], 'Fever for more than 2 days? Checks for dengue, malaria, typhoid and infection.', true],
  ['pkg-heart', 'Heart Care Package', 'Heart', 1899, 4200, ['lipid', 'hscrp', 'homo', 'cbc', 'fbs', 'elec'], 'Know your heart risk: cholesterol, inflammation and homocysteine.', false],
  ['pkg-thyvit', 'Thyroid + Vitamin Combo', 'Everyone', 1499, 3900, ['thy', 'vitd', 'b12'], 'Tired all the time? The three most common causes in one test.', false],
  ['pkg-preg', 'Pregnancy (ANC) Panel', 'Women', 1599, 3500, ['cbc', 'bgrp', 'fbs', 'tsh', 'hbsag', 'hiv', 'vdrl', 'hcv', 'ure'], 'Standard first-trimester antenatal blood tests.', false],
];

export const CATALOG = [
  ...T.map(([id, name, category, price, mrp, sample_type, preparation, report_time, description, popular, params], i) => ({
    id, type: 'test', code: id.toUpperCase(), name, category, price, mrp, sample_type, preparation, report_time,
    description, popular, parameters: params, includes: [], tag: null, active: true, sort: i,
  })),
  ...P.map(([id, name, tag, price, mrp, includes, description, popular], i) => ({
    id, type: 'package', code: id.toUpperCase(), name, category: 'Health Packages', price, mrp,
    sample_type: 'Blood & Urine', preparation: 'Fasting 10–12 hours (water allowed)', report_time: '24 hours',
    description, popular, parameters: null, includes, tag, active: true, sort: i,
  })),
];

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
