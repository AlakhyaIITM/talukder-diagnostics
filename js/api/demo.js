// DEMO backend — everything stored in this browser's localStorage.
// Same interface as supabase.js so pages don't care which one runs.
import { CATALOG, OFFERS_REL, SETTINGS, DEMO_ADMIN, DEMO_CUSTOMER, DEMO_COLLECTORS, DEMO_PEOPLE, DEMO_REFERRERS, DEMO_TYPED_REFERRERS, REFERRERS, INVENTORY } from '../seed.js';
import { labsOf } from '../labs.js';
import { reportBlock, completeBlock } from '../invoice.js';
import { cartTotals, invoiceTotals, invoiceLines, offerIsLive, syncPayments } from '../pricing.js';
import { todayISO, addDays, normalizePhone } from '../ui.js';
import { CATEGORIES, FEE_KINDS } from '../money.js';

// Payments are final (no refunds): saved ones can't be removed or changed (the database checks this too).
const PAID_NO_DELETE = 'This invoice has payments, so it can’t be deleted. Payments are final.';
function paymentsFinal(before = [], after = []) {
  const same = (a, b) => Number(a.amount) === Number(b.amount) && a.mode === b.mode && a.paid_on === b.paid_on && (a.note || '') === (b.note || '');
  if (!Array.isArray(after) || after.length < before.length || before.some((p, i) => !same(p, after[i]))) throw new Error('A payment already recorded can’t be removed or changed. Payments are final.');
}
const KEY = 'td_demo_v5'; // v5: part payments on invoices
let db = null;
const listeners = new Set();

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const clone = (o) => JSON.parse(JSON.stringify(o));
const nowISO = () => new Date().toISOString();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { throw new Error('Browser storage is full (demo mode). Use smaller files or reset demo data.'); }
}
function load() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  if (!db || !db.items) { db = buildSeed(); save(); }
  if (db.settings && !db.settings.partner) { db.settings.partner = clone(SETTINGS.partner); save(); } // added after v5
  const missing = REFERRERS.filter((x) => db.referrers && !db.referrers.some((r) => r.name === x.name)); // added after v5
  if (!db.expenses) { db.expenses = []; db.recurring_costs = []; save(); } // added after v5
  if (!db.inventory_items) { seedStock(db); save(); } // added after v5
  if (missing.length) { db.referrers.push(...missing.map((x) => ({ incentive_pct: 0, ...x, id: uid(), active: true, created_at: nowISO() }))); save(); }
  return db;
}

// ---------- seed ----------
/** The starting stock list, with stock bought 20 days ago at each lab (EDTA tubes already low at the second lab). */
function seedStock(d) {
  d.inventory_items = INVENTORY.map((x) => ({ ...clone(x), id: uid(), active: true, created_at: nowISO() }));
  d.inventory_moves = [];
  const labs = labsOf(d.settings);
  labs.forEach((lab, li) => d.inventory_items.forEach((it) => {
    const qty = li === 1 && it.use_key === 'edta' ? Math.max(1, it.low_at - 10) : Math.max(it.low_at * 3, 5);
    d.inventory_moves.push({ id: uid(), item_id: it.id, lab_id: lab.id, qty, reason: 'purchase', booking_id: null, expense_id: null, moved_on: addDays(todayISO(), -20), note: 'Opening stock', created_by: null, created_at: nowISO() });
  }));
}

function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function buildSeed() {
  const today = todayISO();
  const r = rng(42);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const d = {
    users: [], family: [], items: clone(CATALOG), files: {},
    offers: OFFERS_REL.map(({ start, end, ...o }) => ({ ...o, start_date: addDays(today, start), end_date: addDays(today, end), created_at: nowISO() })),
    settings: clone(SETTINGS), bookings: [], invoices: [], referrers: [], payouts: [], expenses: [], recurring_costs: [], seq: { booking: 1000, invoice: 0 }, session: null,
  };
  const mkUser = (name, phone, password, role, gender, age, address) => {
    const u = { id: uid(), name, phone, password, role, gender, dob: addDays(today, -Math.round(age * 365.25)), address, email: '', created_at: new Date(Date.now() - (30 + r() * 300) * 864e5).toISOString() };
    d.users.push(u); return u;
  };
  mkUser(DEMO_ADMIN.name, DEMO_ADMIN.phone, DEMO_ADMIN.password, 'admin', 'M', 40, '');
  const collectors = DEMO_COLLECTORS.map((c) => Object.assign(mkUser(c.name, c.phone, c.password, 'collector', 'M', 30, ''), { lab_id: c.lab_id, incentive_per_sample: c.incentive_per_sample || 0 }));
  const amit = mkUser(DEMO_CUSTOMER.name, DEMO_CUSTOMER.phone, DEMO_CUSTOMER.password, 'customer', 'M', 34, 'Ward 7, near Falakata Bus Stand, Falakata');
  d.family.push({ id: uid(), user_id: amit.id, name: 'Sunita Kumar', relation: 'Mother', gender: 'F', age: 61, created_at: nowISO() });
  d.family.push({ id: uid(), user_id: amit.id, name: 'Rakesh Kumar', relation: 'Father', gender: 'M', age: 66, created_at: nowISO() });
  const customers = [amit, ...DEMO_PEOPLE.map(([n, p, g, a, addr]) => mkUser(n, p, 'demo123', 'customer', g, a, addr))];

  d.referrers = [...DEMO_REFERRERS, ...REFERRERS].map((x) => ({ incentive_pct: 0, ...x, id: uid(), active: true, created_at: nowISO() }));
  // about half the bookings name a referrer; a few typed names aren't on the list yet
  const rd = rng(7); // own sequence, so the rest of the demo data stays the same
  const rp = rng(11); // payments: own sequence too
  const mode = () => ['Cash', 'UPI', 'UPI', 'Card'][Math.floor(rp() * 4)];
  const one = (a) => a[Math.floor(rd() * a.length)];
  let turn = 0; // referred bookings go round the list, so every doctor, pharmacy and lab has some
  const pickReferrer = () => { const x = rd(); return x < 0.5 ? d.referrers[turn++ % d.referrers.length] : x < 0.57 ? { id: null, name: one(DEMO_TYPED_REFERRERS) } : null; };
  const items = d.items;
  const popular = items.filter((i) => i.popular);
  const slots = SETTINGS.slots;
  const amitFam = d.family.filter((f) => f.user_id === amit.id);

  // ~40 bookings from 45 days ago up to 6 days ahead
  for (let n = 0; n < 42; n++) {
    const offset = n < 4 ? 0 : n < 8 ? Math.ceil(r() * 6) : -Math.ceil(r() * 45);
    const date = addDays(today, offset);
    const cust = n % 5 === 0 ? amit : pick(customers);
    let patient = { name: cust.name, gender: cust.gender, age: Math.floor((Date.now() - new Date(cust.dob)) / 31557600000), fam: null };
    if (cust === amit && r() < 0.4) { const f = pick(amitFam); patient = { name: f.name, gender: f.gender, age: f.age, fam: f.id }; }
    const count = 1 + Math.floor(r() * 3);
    const chosen = [...new Set(Array.from({ length: count }, () => pick(r() < 0.35 ? items.filter((i) => i.type === 'package') : popular)))];
    const home = n < 4 || r() < 0.65; // today always has home visits to route
    const walkin = !home && r() < 0.4;
    const t = cartTotals(chosen, d.offers, null, d.settings, home ? 'home' : 'lab');
    let status;
    if (offset > 0) status = r() < 0.5 ? 'pending' : 'confirmed';
    else if (offset === 0) status = ['pending', 'confirmed', 'sample_collected', 'sample_collected'][n % 4];
    else status = r() < 0.08 ? 'cancelled' : (offset > -3 && r() < 0.5 ? 'sample_collected' : 'completed');
    const ref = pickReferrer();
    const created = new Date(new Date(date + 'T08:00:00').getTime() - (r() * 3 + (offset > 0 ? 0 : 0.2)) * 864e5);
    const b = {
      id: uid(), booking_no: 'TD' + (++d.seq.booking), user_id: walkin ? null : cust.id, source: walkin ? 'walkin' : 'online',
      patient_name: patient.name, patient_age: patient.age, patient_gender: patient.gender, family_member_id: patient.fam,
      phone: cust.phone, collection_type: home ? 'home' : 'lab', address: home ? cust.address : '',
      lab_id: /Jateswar/i.test(cust.address) ? 'jateswar' : 'falakata',
      collector_id: null, route_order: null, lat: null, lng: null, collected_at: null, amount_collected: null, collected_mode: '',
      slot_date: date, slot_time: pick(slots), items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount,
      coupon_code: null, coupon_discount: 0, home_charge: t.homeCharge, total: t.total, status,
      referrer_id: ref?.id || null, referred_by: ref?.name || '', drawn_by: null, notes: r() < 0.2 ? 'Please call before coming' : '', admin_notes: '',
      prescription_path: null, report_path: null, report_uploaded_at: null, invoice_id: null,
      created_at: (created > new Date() ? new Date() : created).toISOString(), updated_at: nowISO(),
    };
    if (status === 'completed') {
      b.report_path = 'demo:sample'; b.report_uploaded_at = new Date(date + 'T18:00:00').toISOString(); b.report_sent_at = b.report_uploaded_at;
      const extra = r() < 0.25 ? { type: 'flat', value: [50, 100, 150][Math.floor(r() * 3)], note: 'Regular patient' } : null;
      // a report goes out only once the bill is paid: about a third paid an advance at the
      // blood draw and the balance when collecting the report, the rest paid in full
      const inv = makeInvoice(d, b, extra, { created_at: b.report_uploaded_at });
      const advance = rp() < 0.35 ? Math.min(inv.total - 1, Math.max(100, Math.round(inv.total * 0.4 / 100) * 100)) : 0;
      inv.payments = advance > 0
        ? [{ amount: advance, mode: mode(), paid_on: date, note: 'Advance at blood draw' }, { amount: inv.total - advance, mode: mode(), paid_on: date, note: 'Balance at report pickup' }]
        : [{ amount: inv.total, mode: mode(), paid_on: date, note: '' }];
      d.invoices.push(syncPayments(inv, '9999-12-31'));
    } else if (status === 'sample_collected' && date < todayISO()) {
      // report not ready yet: billed at the blood draw, some paid in full, some only an advance
      const inv = makeInvoice(d, b, null, { created_at: new Date(date + 'T09:00:00').toISOString() });
      const advance = rp() < 0.5 ? inv.total : Math.min(inv.total - 1, Math.max(100, Math.round(inv.total * 0.5 / 100) * 100));
      inv.payments = advance > 0 ? [{ amount: advance, mode: mode(), paid_on: date, note: advance < inv.total ? 'Advance at blood draw' : '' }] : [];
      d.invoices.push(syncPayments(inv, '9999-12-31'));
    }
    d.bookings.push(b);
  }
  // home visits from today on go to their lab's collector, in slot order; today's collected ones show what was paid
  for (const c of collectors) {
    const mine = d.bookings.filter((b) => b.collection_type === 'home' && b.lab_id === c.lab_id && b.slot_date >= today && b.status !== 'cancelled')
      .sort((a, b) => (a.slot_date + a.slot_time).localeCompare(b.slot_date + b.slot_time));
    const perDay = {};
    for (const b of mine) {
      b.collector_id = c.id; b.route_order = (perDay[b.slot_date] = (perDay[b.slot_date] || 0) + 1);
      if (b.status === 'sample_collected') Object.assign(b, { drawn_by: c.id, collected_at: new Date(b.slot_date + 'T07:40:00').toISOString(), amount_collected: b.total, collected_mode: 'Cash' });
    }
  }
  // past samples: home visits were drawn by that lab's collector; at the lab, by a technician about a third of the time (else the owner)
  for (const b of d.bookings) {
    if (b.drawn_by || !['sample_collected', 'completed'].includes(b.status) || b.slot_date >= today) continue;
    const c = collectors.find((x) => x.lab_id === b.lab_id);
    if (c && (b.collection_type === 'home' || rd() < 0.35)) { b.drawn_by = c.id; if (b.status === 'completed') b.sample_fee = 30 + 10 * Math.floor(rd() * 5); } // typed per booking
  }
  d.bookings.sort((a, b) => a.created_at.localeCompare(b.created_at));
  // renumber in creation order
  d.bookings.forEach((b, i) => { b.booking_no = 'TD' + (1001 + i); });
  d.invoices.forEach((inv) => { inv.booking_no = d.bookings.find((b) => b.id === inv.booking_id).booking_no; });
  d.invoices.sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach((inv, i) => { inv.invoice_no = invNo(inv.created_at, i + 1); });
  d.seq.booking = 1000 + d.bookings.length; d.seq.invoice = d.invoices.length;
  return d;
}

const invNo = (dateISO, n) => `INV-${dateISO.slice(2, 4)}${dateISO.slice(5, 7)}-${String(n).padStart(4, '0')}`;

function makeInvoice(d, b, extra, more = {}) {
  const base = {
    subtotal: b.subtotal, offer_discount: b.offer_discount, coupon_discount: b.coupon_discount, home_charge: b.home_charge,
    extra_discount_type: extra?.type || 'flat', extra_discount_value: extra?.value || 0,
  };
  const t = invoiceTotals(base);
  const inv = {
    id: uid(), invoice_no: invNo(more.created_at || nowISO(), ++d.seq.invoice), booking_id: b.id, booking_no: b.booking_no, user_id: b.user_id,
    patient_name: b.patient_name, patient_age: b.patient_age, patient_gender: b.patient_gender, phone: b.phone, address: b.address,
    collection_type: b.collection_type, slot_date: b.slot_date, referred_by: b.referred_by,
    items: clone(b.items), ...base, coupon_code: b.coupon_code, extra_discount: t.extra_discount, discount_note: extra?.note || '',
    total: t.total, payments: [], amount_paid: 0, payment_status: 'unpaid', payment_mode: '', created_at: nowISO(), ...more,
  };
  b.invoice_id = inv.id;
  return inv;
}

// ---------- helpers ----------
function me() { const d = load(); return d.users.find((u) => u.id === d.session) || null; }
function requireUser() { const u = me(); if (!u) throw new Error('Please log in first'); return u; }
function requireAdmin() { const u = requireUser(); if (u.role !== 'admin') throw new Error('Admin access only'); return u; }
function requireCollector() { const u = requireUser(); if (u.role !== 'collector' && u.role !== 'admin') throw new Error('Collectors only'); return u; }
const profileOf = (u) => { if (!u) return null; const { password, ...p } = u; return clone(p); };
const emit = () => { const p = profileOf(me()); listeners.forEach((cb) => cb(p)); };

/** Stored files are data: URLs; browsers won't open those in a new tab, so hand out a blob: URL. */
function fileUrl(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl || null;
  const [head, b64] = dataUrl.split(',');
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: head.slice(5).split(';')[0] || 'application/octet-stream' }));
}

function readFileAsDataURL(file) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
}

function demoReportPdf(b) {
  const pe = (s) => String(s).replace(/[^\x20-\x7E]/g, '-').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const s = load().settings;
  const lines = [
    `${s.lab_name}`.toUpperCase(), labsOf(s).map((l) => l.address).join('  |  '), '', 'LABORATORY REPORT  (SAMPLE / DEMO DATA)', '',
    `Patient: ${b.patient_name}   Age/Sex: ${b.patient_age || '-'} / ${b.patient_gender || '-'}`,
    `Booking: ${b.booking_no}   Sample date: ${b.slot_date}   Ref. by: ${b.referred_by || 'Self'}`, '',
    '-------------------------------------------------------------------------',
    ...b.items.map((i) => `${i.name}  ......  Within reference range`),
    '-------------------------------------------------------------------------', '',
    'This is a placeholder report generated in demo mode.',
    'In the live site, the lab uploads the real PDF report here.', '', s.pathologist,
  ];
  const content = `BT /F1 11 Tf 50 800 Td 16 TL\n${lines.map((l) => `(${pe(l)}) '`).join('\n')}\nET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
}

/** Same as check_booking_referrer() in the database: the referrer must be on the list; their name is copied. */
function linkReferrer(d, b, isAdmin) {
  if (!b.referrer_id) { b.referrer_id = null; return; }
  const ref = d.referrers.find((x) => x.id === b.referrer_id);
  if (!ref || (!ref.active && !isAdmin)) throw new Error('Please choose from the list');
  b.referred_by = ref.name;
}
function checkPartner(d, b) {
  if (!b.sample_partner_id) { b.sample_partner_id = null; return; }
  if (!d.referrers.some((r) => r.id === b.sample_partner_id && FEE_KINDS.includes(r.kind))) throw new Error('Only a phlebotomist or a pharmacy collection point can be recorded as taking the sample');
}
function checkExpense(x, d) {
  const amount = Math.round(Number(x.amount) * 100) / 100;
  if (!(amount > 0)) throw new Error('Enter the amount spent');
  if (!x.spent_on || !/^\d{4}-\d{2}-\d{2}$/.test(x.spent_on)) throw new Error('Enter the date');
  if (x.spent_on > todayISO()) throw new Error('The date can’t be in the future');
  let category = x.category;
  if (x.recurring_id) {
    const line = d.recurring_costs.find((l) => l.id === x.recurring_id);
    if (!line) throw new Error('Rent or salary line not found');
    if (!/^\d{4}-\d{2}-01$/.test(x.for_month || '')) throw new Error('Which month is it for?');
    category = line.kind === 'rent' ? 'rent' : 'salaries';
  } else if (!CATEGORIES.some(([k]) => k === category)) throw new Error('Choose a category');
  if (x.booking_id && !d.bookings.some((b) => b.id === x.booking_id)) throw new Error('Booking not found');
  return { spent_on: x.spent_on, amount, category, mode: String(x.mode || '').slice(0, 20), note: String(x.note || '').trim().slice(0, 200),
    booking_id: x.booking_id || null, recurring_id: x.recurring_id || null, for_month: x.recurring_id ? x.for_month : null };
}
function checkStockItem(x) {
  const name = String(x.name || '').trim();
  if (name.length < 1 || name.length > 80) throw new Error('Please enter a name');
  if (!['tube', 'container', 'needle', 'consumable', 'kit'].includes(x.kind)) throw new Error('Choose what kind of item it is');
  const low = Number(x.low_at || 0);
  if (!(Number.isInteger(low) && low >= 0)) throw new Error('The reminder level must be a whole number');
  return { name, kind: x.kind, use_key: String(x.use_key || '').slice(0, 20), for_tests: Array.isArray(x.for_tests) ? x.for_tests.filter(Boolean) : [],
    unit: String(x.unit || 'pcs').trim().slice(0, 20) || 'pcs', low_at: low, active: x.active !== false, sort: Number(x.sort || 0) };
}
function checkLab(d, lab) { if (!labsOf(d.settings).some((l) => l.id === lab)) throw new Error('Which lab is it for?'); }
const wholeQty = (q) => { const n = Number(q); if (!Number.isInteger(n)) throw new Error('Quantities must be whole numbers'); return n; };
function checkRecurring(x) {
  const name = String(x.name || '').trim();
  if (!['rent', 'salary'].includes(x.kind)) throw new Error('Rent or salary?');
  if (name.length < 1 || name.length > 80) throw new Error('Please enter a name');
  const amount = Math.round(Number(x.amount) * 100) / 100;
  if (!(amount > 0)) throw new Error('Enter the monthly amount');
  const day = Number(x.due_day || 5);
  if (!(Number.isInteger(day) && day >= 1 && day <= 28)) throw new Error('The due day must be between 1 and 28');
  return { kind: x.kind, name, staff_id: x.kind === 'salary' ? x.staff_id || null : null, lab_id: x.lab_id || '', amount, due_day: day, active: x.active !== false };
}
function checkReferrer(x) {
  const name = String(x.name || '').trim();
  if (name.length < 2 || name.length > 80) throw new Error('Please enter the name');
  if (!['doctor', 'pharmacy', 'lab', 'phlebotomist'].includes(x.kind || 'doctor')) throw new Error('Choose doctor, pharmacy, lab or phlebotomist');
  if (x.phone && !/^\d{10}$/.test(x.phone)) throw new Error('Phone must be 10 digits, or leave it empty');
  if (Number(x.incentive_pct || 0)) throw new Error('Fees are per sample, never a % of the bill');
  const fee = Number(x.fee_per_sample || 0);
  if (!(fee >= 0)) throw new Error('The fee can’t be negative');
  if (fee && !FEE_KINDS.includes(x.kind || 'doctor')) throw new Error('Only a phlebotomist or a pharmacy collection point can have a fee: doctors and labs can’t be paid');
  return { ...(x.id ? { id: x.id } : {}), kind: x.kind || 'doctor', name, place: String(x.place || '').trim(), phone: x.phone || '', incentive_pct: 0, fee_per_sample: fee, active: x.active !== false };
}

// =====================================================================
export const demoApi = {
  mode: 'demo',

  // ---------- auth ----------
  async getProfile() { return profileOf(me()); },
  onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },

  async signUp({ name, phone, password }) {
    const d = load(); phone = normalizePhone(phone);
    if (d.users.some((u) => u.phone === phone)) throw new Error('This phone number is already registered. Please log in.');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters');
    const u = { id: uid(), name, phone, password, role: 'customer', gender: '', dob: '', address: '', email: '', created_at: nowISO() };
    d.users.push(u); d.session = u.id; save(); emit();
    return profileOf(u);
  },
  async signIn({ phone, password }) {
    const d = load(); phone = normalizePhone(phone);
    const u = d.users.find((x) => x.phone === phone && x.password === password);
    if (!u) throw new Error('Wrong phone number or password');
    d.session = u.id; save(); emit();
    return profileOf(u);
  },
  async signOut() { load().session = null; save(); emit(); },
  async changePassword(newPassword, currentPassword) { const u = requireUser(); if (currentPassword !== undefined && currentPassword !== u.password) throw new Error('The current password is wrong'); if (String(newPassword || '').length < 8) throw new Error('Password must be at least 8 characters'); u.password = newPassword; save(); },
  async updateProfile(patch) {
    const u = requireUser(); const { role, id, phone, lab_id, incentive_per_sample, ...safe } = patch;
    Object.assign(u, safe); save(); emit(); return profileOf(u);
  },
  // phone notifications: the demo has no push server (js/push.js keeps the switch on this browser)
  async savePushSubscription() { requireUser(); },
  async deletePushSubscription() {},
  async setNotifyPrefs(prefs) { return this.updateProfile({ notify_prefs: prefs || {} }); },

  // ---------- live updates ----------
  /**
   * Calls cb({ table, type, row }) when another tab changes the demo data (the demo's stand-in for
   * Supabase Realtime). Returns a function that stops watching.
   */
  watch(tables, cb) {
    const on = (e) => {
      if (e.key !== KEY || !e.newValue) return;
      const before = db; db = null; const after = load();
      for (const t of tables) {
        const old = new Map(((before && before[t]) || []).map((r) => [r.id, JSON.stringify(r)]));
        for (const r of after[t] || []) {
          if (!old.has(r.id)) cb({ table: t, type: 'INSERT', row: clone(r) });
          else if (old.get(r.id) !== JSON.stringify(r)) cb({ table: t, type: 'UPDATE', row: clone(r) });
        }
      }
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  },

  // ---------- settings ----------
  async getSettings() { return clone(load().settings); },
  async saveSettings(patch) { requireAdmin(); Object.assign(load().settings, patch); save(); return clone(load().settings); },

  // ---------- catalog ----------
  async listItems({ includeInactive = false } = {}) {
    const items = load().items.filter((i) => includeInactive || i.active);
    return clone(items).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  },
  async saveItem(item) {
    requireAdmin(); const d = load();
    if (item.id && d.items.some((i) => i.id === item.id)) {
      Object.assign(d.items.find((i) => i.id === item.id), item);
    } else {
      item = { ...item, id: item.id || uid(), sort: d.items.length };
      d.items.push(item);
    }
    save(); return clone(d.items.find((i) => i.id === item.id));
  },
  async saveItemsBulk(list) { requireAdmin(); const d = load(); for (const it of list) Object.assign(d.items.find((i) => i.id === it.id) || {}, it); save(); },
  async deleteItem(id) { requireAdmin(); const d = load(); d.items = d.items.filter((i) => i.id !== id); save(); },

  // ---------- offers ----------
  async listOffers({ includeAll = false } = {}) {
    const all = load().offers;
    // public: auto-offers + coupons flagged show_banner (code shown on site)
    return clone(includeAll ? all : all.filter((o) => o.active && (!o.coupon_code || o.show_banner)));
  },
  async getCoupon(code) {
    code = String(code || '').trim().toUpperCase();
    return clone(load().offers.find((o) => o.coupon_code && o.coupon_code.toUpperCase() === code) || null);
  },
  async saveOffer(o) {
    requireAdmin(); const d = load();
    if (o.coupon_code) o.coupon_code = o.coupon_code.toUpperCase();
    const ex = o.id && d.offers.find((x) => x.id === o.id);
    if (ex) Object.assign(ex, o); else d.offers.unshift({ ...o, id: uid(), created_at: nowISO() });
    save();
  },
  async deleteOffer(id) { requireAdmin(); const d = load(); d.offers = d.offers.filter((o) => o.id !== id); save(); },

  // ---------- family ----------
  async listFamily() { const u = requireUser(); return clone(load().family.filter((f) => f.user_id === u.id)); },
  async saveFamily(m) {
    const u = requireUser(); const d = load();
    const ex = m.id && d.family.find((f) => f.id === m.id && f.user_id === u.id);
    let row = ex;
    if (ex) Object.assign(ex, m); else { row = { ...m, id: uid(), user_id: u.id, created_at: nowISO() }; d.family.push(row); }
    save(); return clone(row);
  },
  async deleteFamily(id) { const u = requireUser(); const d = load(); d.family = d.family.filter((f) => !(f.id === id && f.user_id === u.id)); save(); },

  // ---------- consent, data requests and complaints ----------
  async recordConsent({ purpose, policy_version, guardian = false, patient_name = '' }) { const u = requireUser(); const d = load(); (d.consents ||= []).push({ id: uid(), user_id: u.id, purpose, policy_version, guardian, patient_name, created_at: nowISO() }); save(); },
  async listMyConsents() { const u = requireUser(); return clone((load().consents || []).filter((c) => c.user_id === u.id)); },
  async sendRequest({ kind, message = '' }) {
    const u = requireUser(); const d = load(); const all = (d.privacy_requests ||= []);
    if (!['copy', 'correct', 'delete', 'withdraw', 'nominate', 'complaint'].includes(kind)) throw new Error('Choose what you need');
    if (all.filter((r) => r.user_id === u.id && r.status === 'open').length >= 5) throw new Error('You already have 5 open requests. Please call us.');
    const r = { id: uid(), request_no: `RQ${1001 + all.length}`, user_id: u.id, name: u.name, phone: u.phone, kind, message: String(message).trim(), status: 'open', reply: '', created_at: nowISO(), closed_at: null };
    all.unshift(r); save(); return clone(r);
  },
  async listMyRequests() { const u = requireUser(); return clone((load().privacy_requests || []).filter((r) => r.user_id === u.id)); },
  async listRequests() { requireAdmin(); return clone(load().privacy_requests || []); },
  async closeRequest(id, reply) {
    requireAdmin(); const r = (load().privacy_requests || []).find((x) => x.id === id && x.status === 'open');
    if (!r) throw new Error('This request is already closed');
    Object.assign(r, { status: 'done', reply: String(reply || '').trim(), closed_at: nowISO() }); save();
  },
  async eraseAccount(requestId, reply = '') {
    requireAdmin(); const d = load(); const r = (d.privacy_requests || []).find((x) => x.id === requestId && x.kind === 'delete' && x.status === 'open');
    const u = r && d.users.find((x) => x.id === r.user_id);
    if (!u) throw new Error('There is no open request to delete this account');
    if (u.role !== 'customer') throw new Error('Only a patient account can be deleted here');
    if (d.bookings.some((b) => b.user_id === u.id && (b.status === 'sample_collected' || (['pending', 'confirmed'].includes(b.status) && b.slot_date >= todayISO())))) throw new Error('This patient has a booking in progress. Finish or cancel it first.');
    for (const b of d.bookings) if (b.user_id === u.id) Object.assign(b, { user_id: null, family_member_id: null, lat: null, lng: null });
    for (const i of d.invoices) if (i.user_id === u.id) i.user_id = null;
    d.family = d.family.filter((f) => f.user_id !== u.id); d.consents = (d.consents || []).filter((c) => c.user_id !== u.id);
    d.users = d.users.filter((x) => x.id !== u.id);
    for (const x of d.privacy_requests) if (x.user_id === u.id) x.user_id = null;
    Object.assign(r, { status: 'done', reply: String(reply || '').trim() || 'Account deleted', closed_at: nowISO() }); save();
  },

  // ---------- bookings ----------
  async slotCounts(date) {
    const counts = {};
    load().bookings.filter((b) => b.slot_date === date && b.status !== 'cancelled' && b.collection_type === 'home')
      .forEach((b) => { counts[b.slot_time] = (counts[b.slot_time] || 0) + 1; });
    return counts;
  },
  async createBooking(payload) {
    const u = requireUser(); const d = load();
    const isAdmin = u.role === 'admin';
    const b = {
      id: uid(), booking_no: 'TD' + (++d.seq.booking), status: 'pending', admin_notes: '', report_path: null,
      report_uploaded_at: null, report_sent_at: null, invoice_id: null, created_at: nowISO(), updated_at: nowISO(),
      coupon_code: null, coupon_discount: 0, prescription_path: null, notes: '', referred_by: '', referrer_id: null, drawn_by: null, sample_partner_id: null,
      lab_id: '', collector_id: null, route_order: null, lat: null, lng: null, collected_at: null, amount_collected: null, collected_mode: '',
      ...payload,
      user_id: isAdmin ? (payload.user_id || null) : u.id,
      source: isAdmin ? (payload.source || 'walkin') : 'online',
    };
    if (!isAdmin) { b.referrer_id = null; b.referred_by = ''; b.sample_partner_id = null; b.report_sent_at = null; b.sample_fee = null; } // only the lab records who referred a patient
    checkPartner(d, b);
    linkReferrer(d, b, isAdmin);
    if (isAdmin && (b.status === 'completed' || b.report_path)) throw new Error('A booking is completed by uploading its report, once the bill is fully paid.');
    if (!isAdmin) {
      // a blacklisted number can't book online (check_blacklist in the database)
      if ((d.blacklist || []).some((x) => x.phone === normalizePhone(b.phone) || x.phone === u.phone)) throw new Error('Online booking isn’t available for this number. Please call the lab.');
      // same rules the live database enforces (see price_booking() in the migration)
      Object.assign(b, { status: 'pending', report_path: null, invoice_id: null, admin_notes: '', drawn_by: null, collector_id: null, route_order: null, collected_at: null, amount_collected: null, collected_mode: '' });
      const labs = Array.isArray(d.settings.labs) ? d.settings.labs : [];
      if (labs.length) {
        if (!b.lab_id) b.lab_id = labs[0].id;
        else if (!labs.some((l) => l.id === b.lab_id)) throw new Error('Please choose one of our labs');
      } else b.lab_id = '';
      if ((b.lat == null) !== (b.lng == null) || (b.lat != null && (Math.abs(b.lat) > 90 || Math.abs(b.lng) > 180))) throw new Error('That location doesn’t look right. Please try again or type the address.');
      const today = todayISO(); const s = d.settings;
      const days = Number(s.booking_days_ahead) || 30;
      // no tests is allowed only with the customer's own prescription: the lab sets the tests after a call
      const rxOnly = !b.items?.length && typeof b.prescription_path === 'string' && b.prescription_path.startsWith(`${u.id}/`);
      if (!b.items?.length && !rxOnly) throw new Error('Please add at least one test');
      if (rxOnly) { b.items = []; b.coupon_code = null; }
      if (b.slot_date < today || b.slot_date > addDays(today, days)) throw new Error(`Please choose a date between today and ${days} days ahead`);
      const cat = b.items.map((l) => {
        const it = d.items.find((i) => i.id === l.id && i.active);
        if (!it) throw new Error(`"${l.name || l.id}" is no longer available. Please remove it from your cart.`);
        return it;
      });
      let coupon = null;
      if (b.coupon_code) {
        coupon = d.offers.find((o) => o.coupon_code && o.coupon_code === String(b.coupon_code).trim().toUpperCase());
        if (!coupon || !offerIsLive(coupon)) throw new Error(`Coupon ${String(b.coupon_code).toUpperCase()} is not valid`);
      }
      if (b.collection_type === 'home') {
        if (!String(b.address || '').trim()) throw new Error('Please enter the address for home collection');
        const cap = Number(s.slot_capacity) || 0;
        if (cap && ((await this.slotCounts(b.slot_date))[b.slot_time] || 0) >= cap) throw new Error(`Sorry, the ${b.slot_time} slot is full. Please pick another time.`);
      }
      const t = cartTotals(cat, d.offers, coupon, s, b.collection_type);
      if (t.couponMessage) throw new Error(t.couponMessage);
      if (b.family_member_id && !d.family.some((f) => f.id === b.family_member_id && f.user_id === u.id)) throw new Error('You are not allowed to do that');
      Object.assign(b, { items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, coupon_code: coupon?.coupon_code || null, coupon_discount: t.couponDiscount, home_charge: t.homeCharge, total: t.total });
    }
    d.bookings.push(b); save(); return clone(b);
  },
  async listMyBookings() {
    const u = requireUser();
    return clone(load().bookings.filter((b) => b.user_id === u.id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async listBookings() { requireAdmin(); return clone(load().bookings).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
  async getBooking(id) {
    const u = requireUser(); const b = load().bookings.find((x) => x.id === id);
    if (!b || (u.role !== 'admin' && b.user_id !== u.id && !(u.role === 'collector' && b.collector_id === u.id))) throw new Error('Booking not found');
    return clone(b);
  },
  async updateBooking(id, patch) {
    requireAdmin(); const d = load(); const b = d.bookings.find((x) => x.id === id);
    if (!b) throw new Error('Booking not found');
    const next = { ...b, ...patch };
    // completed only with a report and a fully paid invoice (the database checks the same)
    if (next.status === 'completed' && b.status !== 'completed') {
      const why = completeBlock(next, d.invoices.find((i) => i.booking_id === id));
      if (why) throw new Error(why);
    }
    if ('referrer_id' in patch && patch.referrer_id !== b.referrer_id) linkReferrer(d, next, true);
    if ('sample_partner_id' in patch) checkPartner(d, next);
    Object.assign(b, next, { updated_at: nowISO() }); save(); return clone(b);
  },
  /** Admin: the same referrer on several bookings at once (all or none). */
  async setReferrer(ids, referrerId) {
    requireAdmin(); const d = load();
    const list = ids.map((id) => d.bookings.find((x) => x.id === id));
    if (list.some((b) => !b)) throw new Error('Booking not found');
    const next = list.map((b) => { const n = { ...b, referrer_id: referrerId || null }; linkReferrer(d, n, true); return n; });
    list.forEach((b, i) => Object.assign(b, next[i], { updated_at: nowISO() })); save();
    return clone(list);
  },
  /** The patient never paid / never came back: close the booking, write off the balance, optionally blacklist. */
  async ghostBooking(id, { blacklist = true, reason = '' } = {}) {
    requireAdmin(); const d = load(); const b = d.bookings.find((x) => x.id === id);
    if (!b) throw new Error('Booking not found');
    if (b.status !== 'sample_collected') throw new Error('Only a booking whose sample was collected can be closed as ghosted');
    const inv = d.invoices.find((i) => i.booking_id === id);
    if (inv && inv.payment_status === 'paid') throw new Error('This bill is fully paid: upload the report instead');
    const due = inv ? Number(inv.total) - Number(inv.amount_paid || 0) : Number(b.total);
    if (inv) inv.written_off = true;
    const day = new Date(todayISO() + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    Object.assign(b, { status: 'ghosted', updated_at: nowISO(), admin_notes: `${b.admin_notes || ''}\nGhosted ${day}: ₹${due} unpaid${reason ? ` – ${String(reason).slice(0, 200)}` : ''}`.trim() });
    if (blacklist) {
      d.blacklist ||= [];
      const acct = d.users.find((x) => x.id === b.user_id)?.phone;
      for (const ph of [...new Set([b.phone, acct].filter((x) => /^[6-9]\d{9}$/.test(x || '')))]) {
        const ex = d.blacklist.find((x) => x.phone === ph);
        if (ex) Object.assign(ex, { reason: String(reason).slice(0, 200), booking_id: b.id, amount_due: Number(ex.amount_due) + due, created_at: nowISO() });
        else d.blacklist.push({ phone: ph, name: b.patient_name, reason: String(reason).slice(0, 200), booking_id: b.id, amount_due: due, created_at: nowISO() });
      }
    }
    save(); return clone(b);
  },
  /** The patient never came for the visit: close it as a no-show; an advance is kept (no refunds). */
  async noShowBooking(id, { blacklist = false, reason = '' } = {}) {
    requireAdmin(); const d = load(); const b = d.bookings.find((x) => x.id === id);
    if (!b) throw new Error('Booking not found');
    if (!['pending', 'confirmed'].includes(b.status)) throw new Error('Only a booking still waiting for its visit can be closed as a no-show');
    const inv = d.invoices.find((i) => i.booking_id === id);
    const paid = inv ? Number(inv.amount_paid || 0) : 0;
    if (inv) inv.written_off = true;
    const day = new Date(todayISO() + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const what = paid <= 0 ? 'no advance' : `advance ₹${paid} kept`;
    Object.assign(b, { status: 'no_show', updated_at: nowISO(), admin_notes: `${b.admin_notes || ''}\nNo-show ${day}: ${what}${reason ? ` – ${String(reason).slice(0, 200)}` : ''}`.trim() });
    if (blacklist) {
      d.blacklist ||= [];
      const acct = d.users.find((x) => x.id === b.user_id)?.phone;
      const why = String(reason || 'Did not come for the visit').slice(0, 200);
      for (const ph of [...new Set([b.phone, acct].filter((x) => /^[6-9]\d{9}$/.test(x || '')))]) {
        const ex = d.blacklist.find((x) => x.phone === ph);
        if (ex) Object.assign(ex, { reason: why, booking_id: b.id, created_at: nowISO() });
        else d.blacklist.push({ phone: ph, name: b.patient_name, reason: why, booking_id: b.id, amount_due: 0, created_at: nowISO() });
      }
    }
    save(); return clone(b);
  },
  /** The patient came back: a ghosted booking waits for its report again (balance due again), a no-show for its visit; optionally off the blacklist. */
  async reopenBooking(id, { unblacklist = true } = {}) {
    requireAdmin(); const d = load(); const b = d.bookings.find((x) => x.id === id);
    if (!b || !['ghosted', 'no_show'].includes(b.status)) throw new Error('This booking isn’t closed');
    const inv = d.invoices.find((i) => i.booking_id === id); if (inv) inv.written_off = false;
    b.status = b.status === 'ghosted' ? 'sample_collected' : 'confirmed'; b.updated_at = nowISO();
    if (unblacklist) {
      const acct = d.users.find((x) => x.id === b.user_id)?.phone;
      d.blacklist = (d.blacklist || []).filter((x) => x.booking_id !== id && x.phone !== b.phone && x.phone !== acct);
    }
    save(); return clone(b);
  },
  async listBlacklist() { requireAdmin(); return clone(load().blacklist || []).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
  async removeBlacklist(phone) { requireAdmin(); const d = load(); d.blacklist = (d.blacklist || []).filter((x) => x.phone !== phone); save(); },
  async cancelBooking(id) {
    const u = requireUser(); const b = load().bookings.find((x) => x.id === id && x.user_id === u.id);
    if (!b || !['pending', 'confirmed'].includes(b.status)) throw new Error('This booking can no longer be cancelled');
    b.status = 'cancelled'; b.updated_at = nowISO(); save();
  },

  // ---------- files ----------
  async uploadReport(booking, file, patch = {}) {
    requireAdmin();
    const inv = load().invoices.find((i) => i.booking_id === booking.id);
    if (!inv || inv.payment_status !== 'paid') throw new Error(reportBlock(inv) || 'Collect the full payment before uploading the report.');
    if (file.size > 3 * 1024 * 1024) throw new Error('Demo mode stores files in the browser; please use a file under 3 MB.');
    const path = `${booking.user_id || 'walkin'}/${booking.id}/${Date.now()}-${file.name}`;
    load().files[path] = await readFileAsDataURL(file);
    return this.updateBooking(booking.id, { ...patch, report_path: path, report_uploaded_at: nowISO() });
  },
  async reportUrl(booking) {
    if (!booking.report_path) return null;
    if (booking.report_path === 'demo:sample') return demoReportPdf(booking);
    return fileUrl(load().files[booking.report_path]);
  },
  /** Upload to the customer's own folder; staff pass the booking to file it under the patient. */
  async uploadPrescription(file, booking = null) {
    const u = requireUser();
    if (booking && u.role !== 'admin' && booking.user_id !== u.id) throw new Error('Booking not found');
    if (file.size > 3 * 1024 * 1024) throw new Error('Please use an image under 3 MB.');
    const path = `${booking ? booking.user_id || 'walkin' : u.id}/${Date.now()}-${file.name}`;
    load().files[path] = await readFileAsDataURL(file); save();
    return path;
  },
  /** Attach (or replace) the prescription on a booking after it was made. */
  async attachPrescription(bookingId, path) {
    const u = requireUser(); const b = load().bookings.find((x) => x.id === bookingId);
    if (!b || (b.user_id !== u.id && u.role !== 'admin')) throw new Error('Booking not found');
    if (b.status === 'cancelled') throw new Error('This booking was cancelled');
    if (!path || !path.startsWith(`${b.user_id || 'walkin'}/`)) throw new Error('Upload the prescription again');
    b.prescription_path = path; b.updated_at = nowISO(); save();
    return clone(b);
  },
  async prescriptionUrl(path) { return fileUrl(load().files[path]); },

  // ---------- lab photos (shown on the home page) ----------
  /** Demo mode keeps the (already shrunk) photo in the browser; it goes into settings.photos as a data URL. */
  async uploadSitePhoto(blob) {
    requireAdmin();
    if (blob.size > 900 * 1024) throw new Error('Demo mode stores photos in the browser; this one is too large.');
    return { url: await readFileAsDataURL(blob), path: null };
  },
  async deleteSitePhoto() { requireAdmin(); },

  // ---------- invoices ----------
  async createInvoice(bookingId, { extra_discount_type, extra_discount_value, discount_note, payments, items, home_charge } = {}) {
    requireAdmin(); const d = load();
    const b = d.bookings.find((x) => x.id === bookingId);
    if (!b) throw new Error('Booking not found');
    if (b.invoice_id) throw new Error('Invoice already exists for this booking');
    const lines = invoiceLines(items || b.items);
    const inv = makeInvoice(d, { ...b, ...lines, coupon_discount: Math.min(Number(b.coupon_discount) || 0, lines.subtotal - lines.offer_discount), home_charge: home_charge ?? b.home_charge },
      { type: extra_discount_type, value: extra_discount_value, note: discount_note }, { payments: payments || [] });
    syncPayments(inv);
    b.invoice_id = inv.id;
    d.invoices.push(inv); save(); return clone(inv);
  },
  async updateInvoice(id, patch) {
    requireAdmin(); const inv = load().invoices.find((i) => i.id === id);
    if (!inv) throw new Error('Invoice not found');
    const p = { ...patch }; delete p.payment_status; delete p.payment_mode; delete p.amount_paid; // worked out from the payments
    if (p.items) Object.assign(p, invoiceLines(p.items));
    const next = { ...clone(inv), ...p };
    paymentsFinal(inv.payments, next.payments);
    next.coupon_discount = Math.min(Number(next.coupon_discount) || 0, next.subtotal - next.offer_discount);
    Object.assign(next, invoiceTotals(next));
    syncPayments(next); // throws before anything changes
    Object.assign(inv, next);
    save(); return clone(inv);
  },
  /** Add one payment (advance, balance…). */
  async addPayment(id, { amount, mode, paid_on, note = '' }) {
    requireAdmin(); const inv = load().invoices.find((i) => i.id === id);
    if (!inv) throw new Error('Invoice not found');
    const next = clone(inv);
    next.payments = [...(next.payments || []), { amount: Math.round(Number(amount) * 100) / 100, mode: mode || '', paid_on: paid_on || todayISO(), note: note || '' }];
    syncPayments(next);
    Object.assign(inv, next); save(); return clone(inv);
  },
  async deleteInvoice(id) {
    requireAdmin(); const d = load();
    const inv = d.invoices.find((i) => i.id === id);
    if (!inv) throw new Error('Invoice not found');
    if (Number(inv.amount_paid) > 0) throw new Error(PAID_NO_DELETE);
    d.invoices = d.invoices.filter((i) => i.id !== id);
    const b = d.bookings.find((x) => x.id === inv.booking_id); if (b) b.invoice_id = null;
    save();
  },
  async getInvoice(id) {
    const u = requireUser(); const inv = load().invoices.find((i) => i.id === id);
    if (!inv || (u.role !== 'admin' && inv.user_id !== u.id)) throw new Error('Invoice not found');
    return clone(inv);
  },
  async listInvoices() { requireAdmin(); return clone(load().invoices).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
  async listMyInvoices() { const u = requireUser(); return clone(load().invoices.filter((i) => i.user_id === u.id)); },

  // ---------- referrals & staff incentives ----------
  /** Anyone: active referrers' names for the checkout picker (no phone, no %). */
  async listReferrerNames() {
    return load().referrers.filter((x) => x.active).map(({ id, kind, name, place }) => ({ id, kind, name, place }))
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  },
  async listReferrers() { requireAdmin(); return clone(load().referrers).sort((a, b) => a.name.localeCompare(b.name)); },
  async saveReferrer(ref) {
    requireAdmin(); const d = load(); const row = checkReferrer(ref);
    const ex = row.id && d.referrers.find((x) => x.id === row.id);
    if (ex) Object.assign(ex, row); else d.referrers.push({ ...row, id: uid(), created_at: nowISO() });
    save(); return clone(ex || d.referrers[d.referrers.length - 1]);
  },
  /** Admin: ₹ a staff member earns per sample they draw. */
  async setStaffRate(userId, rate) {
    requireAdmin(); const u = load().users.find((x) => x.id === userId && x.role !== 'admin');
    if (!u) throw new Error('Account not found');
    if (!(Number(rate) >= 0)) throw new Error('The amount can’t be negative');
    u.incentive_per_sample = Number(rate); save(); return profileOf(u);
  },
  async listPayouts() { requireAdmin(); return clone(load().payouts).sort((a, b) => b.paid_on.localeCompare(a.paid_on)); },
  /** One of referrer_id / staff_id. */
  async savePayout(p) {
    requireAdmin(); const d = load();
    if (!!p.referrer_id === !!p.staff_id) throw new Error('Pay either a referrer or a staff member');
    if (p.referrer_id && !d.referrers.some((x) => x.id === p.referrer_id)) throw new Error('Referrer not found');
    if (p.staff_id && !d.users.some((x) => x.id === p.staff_id)) throw new Error('Staff member not found');
    if (p.referrer_id && ['doctor', 'lab'].includes(d.referrers.find((x) => x.id === p.referrer_id).kind)) throw new Error('Doctors and labs can’t be paid: fees are only for samples a phlebotomist or a collection point took');
    if (!p.period_from || !p.period_to || p.period_to < p.period_from) throw new Error('Please check the dates');
    if (!(Number(p.amount) >= 0)) throw new Error('Amount can’t be negative');
    const row = { id: uid(), referrer_id: p.referrer_id || null, staff_id: p.staff_id || null, period_from: p.period_from, period_to: p.period_to, amount: Number(p.amount), paid_on: p.paid_on || todayISO(), mode: p.mode || '', note: (p.note || '').slice(0, 200), work_note: (p.work_note || '').slice(0, 120), created_at: nowISO() };
    d.payouts.push(row); save(); return clone(row);
  },
  async deletePayout(id) { requireAdmin(); const d = load(); d.payouts = d.payouts.filter((p) => p.id !== id); save(); },

  // ---------- expenses, rent & salaries ----------
  async listExpenses() { requireAdmin(); return clone(load().expenses).sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at)); },
  /** Add (no id) or change an expense. A rent or salary payment has recurring_id + for_month. */
  async saveExpense(x) {
    const u = requireAdmin(); const d = load(); const row = checkExpense(x, d);
    const ex = x.id && d.expenses.find((e) => e.id === x.id);
    if (x.id && !ex) throw new Error('Expense not found');
    if (ex) Object.assign(ex, row); else d.expenses.push({ ...row, id: uid(), created_by: u.id, created_at: nowISO() });
    save(); return clone(ex || d.expenses[d.expenses.length - 1]);
  },
  async deleteExpense(id) { requireAdmin(); const d = load(); d.expenses = d.expenses.filter((e) => e.id !== id); save(); },
  async listRecurring() { requireAdmin(); return clone(load().recurring_costs).sort((a, b) => a.name.localeCompare(b.name)); },
  async saveRecurring(x) {
    requireAdmin(); const d = load(); const row = checkRecurring(x);
    if (row.staff_id && !d.users.some((u) => u.id === row.staff_id)) throw new Error('Staff member not found');
    const ex = x.id && d.recurring_costs.find((l) => l.id === x.id);
    if (ex) Object.assign(ex, row); else d.recurring_costs.push({ ...row, id: uid(), created_at: nowISO() });
    save(); return clone(ex || d.recurring_costs[d.recurring_costs.length - 1]);
  },

  // ---------- stock ----------
  async listStock() { requireAdmin(); const d = load(); return { items: clone(d.inventory_items).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)), moves: clone(d.inventory_moves).sort((a, b) => b.moved_on.localeCompare(a.moved_on) || b.created_at.localeCompare(a.created_at)) }; },
  async saveStockItem(x) {
    requireAdmin(); const d = load(); const row = checkStockItem(x);
    const ex = x.id && d.inventory_items.find((i) => i.id === x.id);
    if (x.id && !ex) throw new Error('Item not found');
    if (!ex) row.sort = row.sort || Math.max(0, ...d.inventory_items.map((i) => i.sort || 0)) + 1;
    if (ex) Object.assign(ex, row); else d.inventory_items.push({ ...row, id: uid(), created_at: nowISO() });
    save(); return clone(ex || d.inventory_items[d.inventory_items.length - 1]);
  },
  /** Deleting an item takes its stock records with it (expenses stay). */
  async deleteStockItem(id) {
    requireAdmin(); const d = load();
    if (!d.inventory_items.some((i) => i.id === id)) throw new Error('Item not found');
    d.inventory_items = d.inventory_items.filter((i) => i.id !== id);
    d.inventory_moves = d.inventory_moves.filter((m) => m.item_id !== id);
    save();
  },
  /** A correction (count was off, broken, expired): qty is + or −. */
  async addStockMove({ item_id, lab_id, qty, note = '' }) {
    const u = requireAdmin(); const d = load(); checkLab(d, lab_id);
    if (!d.inventory_items.some((i) => i.id === item_id)) throw new Error('Item not found');
    const n = wholeQty(qty); if (!n) throw new Error('Enter how many to add or take away');
    const row = { id: uid(), item_id, lab_id, qty: n, reason: 'adjust', booking_id: null, expense_id: null, moved_on: todayISO(), note: String(note).slice(0, 200), created_by: u.id, created_at: nowISO() };
    d.inventory_moves.push(row); save(); return clone(row);
  },
  async deleteStockMove(id) { requireAdmin(); const d = load(); d.inventory_moves = d.inventory_moves.filter((m) => m.id !== id); save(); },
  /** Buying stock: one Materials expense (when a cost is given) and the stock it adds. */
  async restock({ lab_id, lines = [], cost = 0, spent_on = todayISO(), mode = '', note = '' }) {
    const u = requireAdmin(); const d = load(); checkLab(d, lab_id);
    if (spent_on > todayISO()) throw new Error('The date can’t be in the future');
    const add = lines.map((l) => ({ ...l, qty: wholeQty(l.qty || 0) })).filter((l) => l.qty > 0);
    if (add.some((l) => !d.inventory_items.some((i) => i.id === l.item_id))) throw new Error('Item not found');
    if (!add.length) throw new Error('Enter how many you bought');
    let ex = null;
    if (Number(cost) > 0) { ex = { ...checkExpense({ spent_on, amount: cost, category: 'kits', mode, note: String(note || '').trim() || 'Stock bought' }, d), id: uid(), created_by: u.id, created_at: nowISO() }; d.expenses.push(ex); }
    add.forEach((l) => d.inventory_moves.push({ id: uid(), item_id: l.item_id, lab_id, qty: l.qty, reason: 'purchase', booking_id: null, expense_id: ex?.id || null, moved_on: spent_on, note: String(note || '').slice(0, 200), created_by: u.id, created_at: nowISO() }));
    save(); return ex ? ex.id : null;
  },
  /** The costs window after a report: who took the sample, what it used (replaces earlier), another lab's charge. */
  async saveBookingCosts(id, { drawn_by = null, sample_partner_id = null, used = [], outside = 0, outside_note = '', fee = null } = {}) {
    const u = requireAdmin(); const d = load(); const b = d.bookings.find((x) => x.id === id);
    if (!b) throw new Error('Booking not found');
    if (!b.lab_id) throw new Error('This booking has no lab');
    const next = { ...b, drawn_by: drawn_by || null, sample_partner_id: sample_partner_id || null };
    checkPartner(d, next);
    const take = used.map((l) => ({ ...l, qty: wholeQty(l.qty || 0) })).filter((l) => l.qty > 0);
    if (take.some((l) => !d.inventory_items.some((i) => i.id === l.item_id))) throw new Error('Item not found');
    if (Number(outside) < 0) throw new Error('Amount can’t be negative');
    if (fee != null && fee !== '' && !(Number(fee) >= 0)) throw new Error('The fee can’t be negative');
    const someoneElse = !!next.sample_partner_id || (!!next.drawn_by && d.users.find((x) => x.id === next.drawn_by)?.role !== 'admin');
    Object.assign(b, next, { sample_fee: someoneElse ? Math.round(Number(fee || 0) * 100) / 100 : null, costs_checked_at: nowISO(), updated_at: nowISO() });
    d.inventory_moves = d.inventory_moves.filter((m) => !(m.booking_id === id && m.reason === 'used'));
    take.forEach((l) => d.inventory_moves.push({ id: uid(), item_id: l.item_id, lab_id: b.lab_id, qty: -l.qty, reason: 'used', booking_id: id, expense_id: null, moved_on: todayISO(), note: `Booking ${b.booking_no}`, created_by: u.id, created_at: nowISO() }));
    if (Number(outside) > 0) d.expenses.push({ ...checkExpense({ spent_on: todayISO(), amount: outside, category: 'outsourced', mode: '', note: String(outside_note || '').trim() || 'Sent to another lab', booking_id: id }, d), id: uid(), created_by: u.id, created_at: nowISO() });
    save(); return clone(b);
  },

  // ---------- customers ----------
  async listCustomers() { requireAdmin(); return load().users.filter((u) => u.role === 'customer' || u.role === 'collector').map(profileOf); },
  async listCollectors() { requireAdmin(); return load().users.filter((u) => u.role === 'collector').map(profileOf).sort((a, b) => a.name.localeCompare(b.name)); },
  async setRole(userId, role, labId = '') {
    requireAdmin(); const d = load();
    if (!['customer', 'collector'].includes(role)) throw new Error('Role must be customer or collector');
    const u = d.users.find((x) => x.id === userId && x.role !== 'admin');
    if (!u) throw new Error('Account not found (admin accounts can’t be changed here)');
    u.role = role; u.lab_id = role === 'collector' ? labId || '' : '';
    if (role === 'customer') d.bookings.filter((b) => b.collector_id === userId && ['pending', 'confirmed'].includes(b.status)).forEach((b) => { b.collector_id = null; b.route_order = null; });
    save();
  },

  // ---------- collector routes ----------
  async setRoute(ids, collectorId) {
    requireAdmin(); const d = load();
    if (collectorId && !d.users.some((u) => u.id === collectorId && u.role === 'collector')) throw new Error('That account is not a collector');
    ids.forEach((id, i) => {
      const b = d.bookings.find((x) => x.id === id); if (!b) return;
      b.collector_id = collectorId || null; b.route_order = collectorId ? i + 1 : null; b.updated_at = nowISO();
    });
    save();
  },
  /** A phlebotomist's visits, with only what a visit needs (as my_visits() in the database). */
  async listMyStops(from, to = from) {
    const u = requireUser();
    if (u.role !== 'collector') return [];
    const keep = ['id', 'booking_no', 'status', 'lab_id', 'slot_date', 'slot_time', 'route_order', 'collection_type', 'patient_name', 'patient_age', 'patient_gender', 'phone', 'address', 'lat', 'lng', 'notes', 'total', 'collected_at', 'amount_collected', 'collected_mode'];
    return load().bookings.filter((b) => b.collector_id === u.id && b.slot_date >= from && b.slot_date <= to && b.status !== 'cancelled')
      .map((b) => ({ ...Object.fromEntries(keep.map((k) => [k, clone(b[k] ?? null)])), items: b.items.map((l) => ({ id: l.id, name: l.name })) }))
      .sort((a, b) => a.slot_date.localeCompare(b.slot_date) || (a.route_order ?? 1e9) - (b.route_order ?? 1e9) || (a.slot_time || '').localeCompare(b.slot_time || ''));
  },
  async markCollected(bookingId, { amount = null, mode = '' } = {}) {
    const u = requireCollector(); const d = load();
    if (amount != null && amount !== '' && Number(amount) < 0) throw new Error('Amount can’t be negative');
    const b = d.bookings.find((x) => x.id === bookingId && (x.collector_id === u.id || u.role === 'admin') && ['pending', 'confirmed'].includes(x.status));
    if (!b) throw new Error('This visit can’t be marked collected (not assigned to you, or already done)');
    Object.assign(b, { status: 'sample_collected', drawn_by: u.role === 'collector' ? u.id : b.drawn_by || b.collector_id, collected_at: nowISO(), amount_collected: amount === '' || amount == null ? null : Number(amount), collected_mode: mode || '', updated_at: nowISO() });
    save();
  },
  /** A phlebotomist's own samples (with the fee typed for each) and the lab's payments to them. */
  async myEarnings(from, to) {
    const u = requireUser(); const d = load();
    if (u.role !== 'collector') return { samples: [], payouts: [] };
    const samples = d.bookings.filter((b) => b.drawn_by === u.id && ['sample_collected', 'completed'].includes(b.status) && b.slot_date >= from && b.slot_date <= to)
      .sort((a, b) => b.slot_date.localeCompare(a.slot_date) || b.booking_no.localeCompare(a.booking_no))
      .map((b) => ({ id: b.id, booking_no: b.booking_no, slot_date: b.slot_date, patient: b.patient_name.split(' ')[0], collection_type: b.collection_type, amount_collected: b.amount_collected, collected_mode: b.collected_mode, fee: b.sample_fee ?? null }));
    const payouts = d.payouts.filter((p) => p.staff_id === u.id && p.period_from >= from && p.period_to <= to)
      .sort((a, b) => b.paid_on.localeCompare(a.paid_on)).map(({ id, amount, paid_on, mode, period_from, period_to }) => ({ id, amount, paid_on, mode, period_from, period_to }));
    return clone({ samples, payouts });
  },
  /** Admin: a new phlebotomist account (they log in with this phone and password). */
  async createPhlebotomist({ name, phone, password, lab_id = '' }) {
    requireAdmin(); const d = load(); phone = normalizePhone(phone);
    if (!String(name || '').trim()) throw new Error('Enter the name');
    if (!/^[0-9]{10}$/.test(phone)) throw new Error('Enter a 10-digit mobile number');
    if (String(password || '').length < 8) throw new Error('The password needs at least 8 characters');
    if (d.users.some((u) => u.phone === phone)) throw new Error('This number already has an account. Check with the phlebotomist that it is theirs, then in Patients reset its password, give it to them in person and choose “Make phlebotomist”.');
    const u = { id: uid(), name: String(name).trim(), phone, password, role: 'collector', lab_id: lab_id || '', gender: '', dob: '', address: '', email: '', created_at: nowISO() };
    d.users.push(u); save(); return profileOf(u);
  },
  async adminResetPassword(userId, newPassword) {
    requireAdmin(); const u = load().users.find((x) => x.id === userId);
    if (!u) throw new Error('Customer not found');
    if (String(newPassword || '').length < 8) throw new Error('Password must be at least 8 characters');
    u.password = newPassword; save();
  },

  // ---------- demo only ----------
  resetDemo() { localStorage.removeItem(KEY); db = null; load(); },
};
