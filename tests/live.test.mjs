// Integration tests against a REAL Supabase (local `npx supabase start`, or a test project).
// Run: npm run test:live
// Needs env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY
// (the service key is used ONLY here, to promote the test admin — like the SQL step in SETUP.md).
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { makeSupabaseApi } from '../js/api/supabase.js';
import { cartTotals } from '../js/pricing.js';
import { todayISO, addDays } from '../js/ui.js';

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_ANON_KEY, SERVICE = process.env.SUPABASE_SERVICE_KEY;
if (!URL_ || !ANON || !SERVICE) { console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY'); process.exit(2); }
const CFG = { COUNTRY_CODE: '91', PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in' };
const newApi = () => makeSupabaseApi(createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } }), CFG);
const service = createClient(URL_, SERVICE, { auth: { persistSession: false } });

let passed = 0, failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.error('  ✗', name, '\n     ', e.stack?.split('\n').slice(0, 9).join('\n      ')); }
};
const rejects = async (p, re) => assert.rejects(p, re);
const rnd = () => '7' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
const T = todayISO();
const D = addDays(T, 1); // today's early slots may have started: customer bookings use tomorrow
const pdf = (name = 'report.pdf') => new File(['%PDF-1.4 test report'], name, { type: 'application/pdf' });

const guest = newApi(), A = newApi(), B = newApi(), admin = newApi();
const phones = { A: rnd(), B: rnd(), admin: rnd() };
const ctx = {};

console.log('\nGuest (not logged in)');
await test('reads active catalogue, settings, public offers', async () => {
  const items = await guest.listItems();
  assert.ok(items.length >= 80, `only ${items.length} items`);
  assert.ok(items.every((i) => i.active));
  assert.equal(typeof items[0].price, 'number', 'price should be a number');
  const s = await guest.getSettings();
  assert.equal(s.lab_name, "Talukder's Diagnostics");
  const offers = await guest.listOffers();
  assert.ok(offers.some((o) => o.id === 'off-winter'));
  assert.ok(!offers.some((o) => o.coupon_code === 'SENIOR15'), 'secret coupon leaked');
  assert.ok(!offers.some((o) => !o.active), 'inactive offer leaked');
});
await test('coupon lookup by code (case-insensitive) + slot counts', async () => {
  assert.equal((await guest.getCoupon(' senior15 ')).coupon_code, 'SENIOR15');
  assert.equal(await guest.getCoupon('NOPE'), null);
  await rejects(guest.slotCounts(addDays(T, 200)), /permission denied/); // signed-in people only
});
await test('cannot write catalogue / settings / read bookings or profiles', async () => {
  await rejects(guest.saveItem({ name: 'Hack', price: 1 }));
  await rejects(guest.saveSettings({ lab_name: 'Hacked' }));
  assert.deepEqual(await guest.listBookings(), []);
  assert.deepEqual(await guest.listCustomers(), []);
  await rejects(guest.createBooking({ patient_name: 'x', slot_date: T, items: [] }), /log in/);
});

console.log('\nAuth');
await test('sign up creates profile with name + phone, role customer', async () => {
  const p = await A.signUp({ name: 'Cust A', phone: '+91 ' + phones.A, password: 'passA123' });
  assert.equal(p.name, 'Cust A'); assert.equal(p.phone, phones.A); assert.equal(p.role, 'customer');
  ctx.A = p;
  ctx.B = await B.signUp({ name: 'Cust B', phone: phones.B, password: 'passB123' });
  ctx.admin = await admin.signUp({ name: 'Admin', phone: phones.admin, password: 'adminX12' });
});
await test('sign-up needs a valid phone that matches the login address', async () => {
  const raw = createClient(URL_, ANON, { auth: { persistSession: false } });
  const a = rnd(), b = rnd();
  assert.ok((await raw.auth.signUp({ email: `91${a}@${CFG.PHONE_LOGIN_DOMAIN}`, password: 'mismatch1', options: { data: { name: 'X', phone: b } } })).error, 'phone ≠ login address');
  assert.ok((await raw.auth.signUp({ email: `91${a}@${CFG.PHONE_LOGIN_DOMAIN}`, password: 'nophone12', options: { data: { name: 'X' } } })).error, 'no phone');
});
await test('notifications only to the real push services, at most 5 phones', async () => {
  await rejects(A.savePushSubscription({ endpoint: 'https://evil.example/push', keys: { p256dh: 'k', auth: 'a' } }), /valid/);
  for (let i = 0; i < 7; i++) await A.savePushSubscription({ endpoint: `https://fcm.googleapis.com/fcm/send/test-${phones.A}-${i}`, keys: { p256dh: 'k', auth: 'a' } });
  const { count } = await service.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', ctx.A.id);
  assert.equal(count, 5);
  await service.from('push_subscriptions').delete().eq('user_id', ctx.A.id);
});
await test('duplicate phone rejected with friendly message', async () => {
  await rejects(newApi().signUp({ name: 'Dup', phone: phones.A, password: 'whatever1' }), /could not be made/);
});
await test('wrong password rejected; correct password logs in', async () => {
  await rejects(newApi().signIn({ phone: phones.A, password: 'nope123' }), /Wrong phone number or password/);
  const p = await newApi().signIn({ phone: phones.A, password: 'passA123' });
  assert.equal(p.id, ctx.A.id);
});
await test('customer cannot make self admin or change phone; can edit name/address/dob', async () => {
  const p = await A.updateProfile({ role: 'admin', phone: '7000000000', name: 'Cust A2', address: 'Addr 1', dob: '1990-05-01' });
  assert.equal(p.role, 'customer'); assert.equal(p.phone, phones.A); assert.equal(p.name, 'Cust A2'); assert.equal(p.dob, '1990-05-01');
});
await test('promote admin via service role (simulates the SQL step)', async () => {
  const { error } = await service.from('profiles').update({ role: 'admin' }).eq('id', ctx.admin.id);
  assert.ifError(error);
  const a2 = newApi(); const p = await a2.signIn({ phone: phones.admin, password: 'adminX12' });
  assert.equal(p.role, 'admin');
  await admin.signIn({ phone: phones.admin, password: 'adminX12' });
  assert.equal((await admin.getProfile()).role, 'admin');
  await admin.saveSettings({ max_open_bookings: 200, max_bookings_per_day: 300 }); // this run books many times from one account
});

console.log('\nFamily members');
await test('CRUD own family; others cannot see', async () => {
  const row = await A.saveFamily({ name: 'Mother A', relation: 'Mother', gender: 'F', age: 60 });
  assert.ok(row?.id, 'saveFamily returns the saved row'); assert.equal(row.name, 'Mother A');
  let fam = await A.listFamily(); assert.equal(fam.length, 1);
  await A.saveFamily({ ...fam[0], age: 61 });
  fam = await A.listFamily(); assert.equal(fam[0].age, 61);
  ctx.famA = fam[0];
  assert.equal((await B.listFamily()).length, 0);
  await B.deleteFamily(ctx.famA.id); // silently affects nothing
  assert.equal((await A.listFamily()).length, 1);
});

console.log('\nBookings (customer)');
const items = await guest.listItems(); const offers = await guest.listOffers(); const settings = await guest.getSettings();
const thy = items.find((i) => i.id === 'thy'), pkg = items.find((i) => i.id === 'pkg-full'), cbc = items.find((i) => i.id === 'cbc');
const freeSlot = async (cap = Number(settings.slot_capacity) || 0) => { // a home slot with room left (tests may be re-run on the same DB)
  for (let d = 1; d <= 14; d++) {
    const day = addDays(T, d), counts = await A.slotCounts(day);
    const slot = settings.slots.find((x) => !cap || (counts[x] || 0) < cap);
    if (slot) return { slot_date: day, slot_time: slot };
  }
  throw new Error('no free slot');
};
await test('server recomputes tampered prices & forces status pending', async () => {
  const fake = [{ id: 'thy', name: 'Thyroid', price: 1, final: 0 }, { id: 'pkg-full', name: 'Pkg', price: 1, final: 0 }];
  const b = await A.createBooking({ patient_name: 'Cust A', phone: phones.A, collection_type: 'home', address: '1 Road', ...(await freeSlot()), items: fake, subtotal: 0, total: 0, status: 'completed', source: 'walkin' });
  const expect = cartTotals([thy, pkg], offers, null, settings, 'home');
  assert.equal(b.status, 'pending'); assert.equal(b.source, 'online'); assert.equal(b.user_id, ctx.A.id);
  assert.equal(Number(b.subtotal), expect.subtotal); assert.equal(Number(b.offer_discount), expect.offerDiscount);
  assert.equal(Number(b.home_charge), expect.homeCharge); assert.equal(Number(b.total), expect.total, 'server total ≠ JS total');
  assert.equal(b.items[1].final, expect.lines[1].final);
  assert.ok(b.items.every((l) => Number.isInteger(l.final)), 'item prices should be whole rupees');
  assert.match(b.booking_no, /^TD\d{4,}$/);
  ctx.b1 = b;
});
await test('valid coupon applied server-side; matches JS maths', async () => {
  const coupon = await A.getCoupon('FIRST100');
  const expect = cartTotals([cbc, thy], offers, coupon, settings, 'lab');
  const b = await A.createBooking({ patient_name: 'Mother A', family_member_id: ctx.famA.id, collection_type: 'lab', slot_date: addDays(T, 1), slot_time: settings.slots[2], items: expect.lines, coupon_code: 'first100' });
  assert.equal(b.coupon_code, 'FIRST100'); assert.equal(Number(b.coupon_discount), 100); assert.equal(Number(b.total), expect.total);
  ctx.b2 = b;
});
await test('booking validation errors', async () => {
  const base = { patient_name: 'X', collection_type: 'lab', slot_date: addDays(T, 1), slot_time: settings.slots[0], items: [{ id: 'cbc' }] };
  await rejects(A.createBooking({ ...base, coupon_code: 'BOGUS' }), /not valid/);
  await rejects(A.createBooking({ ...base, coupon_code: 'FIRST100' }), /minimum order/); // CBC alone < 500
  await rejects(A.createBooking({ ...base, items: [] }), /at least one/);
  await rejects(A.createBooking({ ...base, items: [{ id: 'does-not-exist', name: 'Ghost' }] }), /no longer available/);
  await rejects(A.createBooking({ ...base, slot_date: addDays(T, -1) }), /choose a date/);
  await rejects(A.createBooking({ ...base, slot_date: addDays(T, 60) }), /choose a date/);
  await rejects(A.createBooking({ ...base, collection_type: 'home', address: '' }), /address/);
  await rejects(A.createBooking({ ...base, coupon_code: 'off-puja' }), /not valid/);
  await rejects(A.createBooking({ ...base, slot_time: '03:00 – 04:00 AM' }), /time slots/);
  await rejects(A.createBooking({ ...base, slot_time: '' }), /time slots/);
  const ist = new Date(Date.now() + 5.5 * 3600e3), nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (nowMin > 7 * 60) await rejects(A.createBooking({ ...base, slot_date: T, slot_time: settings.slots[0] }), /already started/);
  assert.notEqual((await A.createBooking({ ...base, booking_no: 'TD1' })).booking_no, 'TD1', 'the database sets the booking number');
});
await test('cannot book for someone else’s family member or with someone else’s prescription', async () => {
  const base = { patient_name: 'X', collection_type: 'lab', slot_date: addDays(T, 1), slot_time: settings.slots[0], items: [{ id: 'cbc' }] };
  await rejects(B.createBooking({ ...base, family_member_id: ctx.famA.id }), /not allowed/);
  await rejects(B.createBooking({ ...base, prescription_path: `${ctx.A.id}/x.jpg` }), /not allowed/);
});
await test('no slot limit by default: many home bookings in the same slot', async () => {
  assert.equal(Number(settings.slot_capacity) || 0, 0);
  const day = addDays(T, 2), slot = settings.slots[0];
  for (let i = 0; i < 6; i++) await B.createBooking({ patient_name: 'B', collection_type: 'home', address: 'B road', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] });
  assert.ok((await B.slotCounts(day))[slot] >= 6);
});
await test('optional slot limit (admin setting) is enforced when switched on', async () => {
  const cap = 2;
  await admin.saveSettings({ slot_capacity: cap });
  const { slot_date: day, slot_time: slot } = await freeSlot(cap);
  const before = (await B.slotCounts(day))[slot] || 0;
  for (let i = before; i < cap; i++) await B.createBooking({ patient_name: 'B', collection_type: 'home', address: 'B road', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] });
  assert.equal((await B.slotCounts(day))[slot], cap);
  await rejects(B.createBooking({ patient_name: 'B', collection_type: 'home', address: 'B road', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] }), /slot is full/);
  // lab visits aren't limited
  await B.createBooking({ patient_name: 'B', collection_type: 'lab', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] });
  await admin.saveSettings({ slot_capacity: 0 });
});
await test('customers see only their own bookings', async () => {
  const mine = await A.listMyBookings();
  assert.ok(mine.length >= 2 && mine.every((b) => b.user_id === ctx.A.id));
  for (const k of ['admin_notes', 'referred_by', 'referrer_id', 'drawn_by', 'collector_id', 'sample_fee', 'sample_partner_id']) assert.ok(!(k in mine[0]), `customer reads ${k}`);
  const rawA0 = createClient(URL_, ANON, { auth: { persistSession: false } });
  assert.ifError((await rawA0.auth.signInWithPassword({ email: `91${phones.A}@${CFG.PHONE_LOGIN_DOMAIN}`, password: 'passA123' })).error);
  const { data: rawRows } = await rawA0.from('bookings').select('id');
  assert.equal((rawRows || []).length, 0, 'customer reads the bookings table itself');
  const { error: viewWrite } = await rawA0.from('my_bookings').update({ total: 0 }).eq('id', ctx.b1.id);
  assert.ok(viewWrite, 'customer wrote through my_bookings');
  assert.equal((await A.getBooking(ctx.b1.id)).id, ctx.b1.id);
  await rejects(B.getBooking(ctx.b1.id), /Not found/);
  assert.ok((await B.listBookings()).every((b) => b.user_id === ctx.B.id), 'B sees others via listBookings');
});
await test('customer cannot update booking status/prices', async () => {
  await rejects(A.updateBooking(ctx.b1.id, { status: 'completed', total: 0 }));
  assert.equal((await A.getBooking(ctx.b1.id)).status, 'pending');
});
await test('limits: open bookings per account, home collection switched off', async () => {
  const one = { patient_name: 'Lim', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }] };
  await admin.saveSettings({ max_open_bookings: 1 });
  try { await rejects(A.createBooking(one), /bookings waiting/); } finally { await admin.saveSettings({ max_open_bookings: 200 }); }
  await admin.saveSettings({ home_collection_enabled: false });
  try { await rejects(A.createBooking({ ...one, collection_type: 'home', address: 'Road 1' }), /Home collection isn/); } finally { await admin.saveSettings({ home_collection_enabled: true }); }
});
await test('cancel own booking; not twice; not others’', async () => {
  await rejects(B.cancelBooking(ctx.b2.id), /no longer/);
  await A.cancelBooking(ctx.b2.id);
  assert.equal((await A.getBooking(ctx.b2.id)).status, 'cancelled');
  await rejects(A.cancelBooking(ctx.b2.id), /no longer/);
});

console.log('\nAdmin');
await test('admin sees all bookings & customers', async () => {
  const all = await admin.listBookings();
  assert.ok(all.some((b) => b.user_id === ctx.A.id) && all.some((b) => b.user_id === ctx.B.id));
  const cust = await admin.listCustomers();
  assert.ok(cust.some((c) => c.id === ctx.A.id) && !cust.some((c) => c.role === 'admin'));
  assert.equal((await A.listCustomers()).length <= 1, true, 'customer can list other customers');
});
await test('admin updates booking status, admin notes', async () => {
  const b = await admin.updateBooking(ctx.b1.id, { status: 'confirmed', admin_notes: 'Collector: Raju' });
  assert.equal(b.status, 'confirmed');
  assert.equal((await A.getBooking(ctx.b1.id)).status, 'confirmed');
});
await test('admin catalogue: add, edit price, hide, bulk update, delete', async () => {
  const it = await admin.saveItem({ type: 'test', code: 'ZTEST', name: 'Zeta Test', category: 'Misc', price: 999, mrp: 1200, active: true });
  assert.ok(it.id);
  await admin.saveItem({ ...it, price: 777 });
  assert.equal((await guest.listItems()).find((i) => i.id === it.id).price, 777);
  await admin.saveItemsBulk([{ id: it.id, price: 700, name: it.name }]);
  assert.equal((await guest.listItems()).find((i) => i.id === it.id).price, 700);
  await admin.saveItem({ ...it, price: 700, active: false });
  assert.ok(!(await guest.listItems()).some((i) => i.id === it.id), 'hidden item visible to public');
  assert.ok((await admin.listItems({ includeInactive: true })).some((i) => i.id === it.id));
  await rejects(A.createBooking({ patient_name: 'x', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: it.id }] }), /no longer available/);
  await admin.deleteItem(it.id);
  assert.ok(!(await admin.listItems({ includeInactive: true })).some((i) => i.id === it.id));
});
await test('admin offers & coupons: create, list, edit, delete; customers cannot', async () => {
  await admin.saveOffer({ title: 'Test coupon', discount_type: 'flat', value: 50, applies_to: 'all', item_ids: [], coupon_code: 'zz50', active: true, show_banner: false });
  const all = await admin.listOffers({ includeAll: true });
  const o = all.find((x) => x.coupon_code === 'ZZ50'); assert.ok(o, 'coupon not upper-cased/saved');
  await admin.saveOffer({ ...o, value: 60 });
  assert.equal(Number((await guest.getCoupon('zz50')).value), 60);
  await rejects(A.saveOffer({ title: 'Mine', discount_type: 'percent', value: 99, applies_to: 'all', item_ids: [] }));
  await admin.deleteOffer(o.id);
  assert.equal(await guest.getCoupon('zz50'), null);
});
await test('admin settings save; public sees; customer cannot', async () => {
  const s = await admin.saveSettings({ tagline: 'Test tagline' });
  assert.equal(s.lab_name, "Talukder's Diagnostics");
  assert.equal((await guest.getSettings()).tagline, 'Test tagline');
  await rejects(A.saveSettings({ tagline: 'hack' }));
  await admin.saveSettings({ tagline: settings.tagline });
});
await test('home collection free rule (0 = always free, N = free from N, blank = charged)', async () => {
  const mk = async () => A.createBooking({ patient_name: 'A', collection_type: 'home', address: 'A road', ...(await freeSlot()), items: [{ id: 'cbc' }] });
  assert.equal(Number((await mk()).home_charge), 0, 'default should be free');
  await admin.saveSettings({ free_home_collection_above: 999 });
  assert.equal(Number((await mk()).home_charge), 100, 'CBC < 999 should pay');
  await admin.saveSettings({ free_home_collection_above: '' });
  assert.equal(Number((await mk()).home_charge), 100);
  await admin.saveSettings({ free_home_collection_above: 0 });
  assert.equal(Number((await mk()).home_charge), 0);
});
await test('admin walk-in booking keeps admin prices, no user', async () => {
  const b = await admin.createBooking({ patient_name: 'Walk In', phone: '9000000001', collection_type: 'lab', slot_date: T, slot_time: '', items: [{ id: 'cbc', name: 'CBC', price: 350, final: 300 }], subtotal: 350, offer_discount: 50, home_charge: 0, total: 300, status: 'sample_collected' });
  assert.equal(b.source, 'walkin'); assert.equal(b.user_id, null); assert.equal(Number(b.total), 300); assert.equal(b.status, 'sample_collected');
  await rejects(admin.createBooking({ patient_name: 'Walk In', phone: '9000000001', collection_type: 'lab', slot_date: T, slot_time: '', items: [{ id: 'cbc', name: 'CBC', price: 350, final: 300 }], subtotal: 350, offer_discount: 50, home_charge: 0, total: 300, status: 'completed' }), /uploading its report/);
  ctx.walk = b;
});
await test('invoices: create with extra discount, no duplicates, update recomputes', async () => {
  const inv = await admin.createInvoice(ctx.b1.id, { extra_discount_type: 'flat', extra_discount_value: 100, discount_note: 'Regular' });
  assert.equal(inv.payment_status, 'unpaid'); assert.equal(Number(inv.amount_paid), 0);
  assert.match(inv.invoice_no, /^INV-\d{4}-\d{4}$/);
  assert.equal(Number(inv.total), Number(ctx.b1.total) - 100);
  assert.equal(inv.user_id, ctx.A.id);
  assert.equal((await admin.getBooking(ctx.b1.id)).invoice_id, inv.id);
  await rejects(admin.createInvoice(ctx.b1.id, {}), /already/);
  const up = await admin.updateInvoice(inv.id, { extra_discount_type: 'percent', extra_discount_value: 10 });
  const before = Number(ctx.b1.subtotal) - Number(ctx.b1.offer_discount) - Number(ctx.b1.coupon_discount);
  assert.equal(Number(up.total), before - Math.round(before * 0.1) + Number(ctx.b1.home_charge));
  assert.ok(Number.isInteger(Number(up.extra_discount)), 'extra discount not whole rupees');
  ctx.inv = up;
  const w = await admin.createInvoice(ctx.walk.id, { items: [{ id: 'cbc', name: 'CBC', price: 350, final: 350 }], home_charge: 0 });
  assert.equal(Number(w.total), 350); assert.equal(w.user_id, null);
  assert.ok((await admin.listInvoices()).length >= 2);
});
await test('invoices keep their own lines; delete rules; customers cannot delete', async () => {
  const walkInv = (await admin.listInvoices()).find((i) => i.booking_id === ctx.walk.id);
  const walk = await admin.getBooking(ctx.walk.id);
  assert.equal(Number(walk.total), 300, 'booking keeps its own price after invoicing at 350');
  assert.equal(walk.items[0].final, 300);
  const up = await admin.updateInvoice(walkInv.id, { items: [{ id: 'cbc', name: 'CBC', price: 350, final: 200 }, { id: 'esr', name: 'ESR', price: 200, final: 200 }] });
  assert.equal(Number(up.subtotal), 550); assert.equal(Number(up.offer_discount), 150); assert.equal(Number(up.total), 400);
  await rejects(A.deleteInvoice(walkInv.id));
  await admin.deleteInvoice(walkInv.id); // no payments yet: can be deleted
  assert.equal((await admin.getBooking(ctx.walk.id)).invoice_id, null);
  const again = await admin.createInvoice(ctx.walk.id, {});
  assert.notEqual(again.invoice_no, walkInv.invoice_no, 'invoice numbers are never reused');
  assert.equal(Number(again.total), 300);
});
await test('customer sees own invoice only; cannot create/edit invoices', async () => {
  assert.equal((await A.getInvoice(ctx.inv.id)).id, ctx.inv.id);
  assert.equal((await A.listMyInvoices()).length, 1);
  await rejects(B.getInvoice(ctx.inv.id), /Not found/);
  await rejects(A.updateInvoice(ctx.inv.id, { extra_discount_value: 100000 }));
  await rejects(B.createInvoice(ctx.b1.id, {}));
});

console.log('\nFiles (storage)');
await test('no report until the bill is fully paid, even with the service key', async () => {
  await rejects(admin.uploadReport(ctx.b1, pdf()), /Collect the balance/);
  await rejects(admin.updateBooking(ctx.b1.id, { status: 'completed' }), /full payment/);
  const { error } = await service.from('bookings').update({ report_path: `${ctx.A.id}/fake.pdf` }).eq('id', ctx.b1.id).select().single();
  assert.match(error?.message || '', /full payment/);
  const part = await admin.addPayment(ctx.inv.id, { amount: 100, mode: 'Cash', note: 'Advance at blood draw' });
  assert.equal(part.payment_status, 'partial');
  await rejects(admin.uploadReport(ctx.b1, pdf()), /Collect the balance of ₹/);
  await rejects(admin.uploadReport(ctx.b2, pdf()), /Create the invoice/);
  await rejects(admin.updateBooking(ctx.b1.id, { status: 'completed' }), /full payment/, 'an advance alone is not enough');
  ctx.inv = await admin.addPayment(ctx.inv.id, { amount: Number(part.total) - 100, mode: 'UPI', note: 'Balance at report pickup' });
  assert.equal(ctx.inv.payment_status, 'paid');
  await rejects(admin.updateBooking(ctx.b1.id, { status: 'completed' }), /Upload the report/);
});
await test('admin uploads report; owner downloads; others cannot', async () => {
  const b = await admin.uploadReport(ctx.b1, pdf('CBC report (final).pdf'));
  assert.ok(b.report_path.startsWith(ctx.A.id + '/')); assert.ok(b.report_uploaded_at);
  const fresh = await A.getBooking(ctx.b1.id);
  const url = await A.reportUrl(fresh);
  const res = await fetch(url); assert.equal(res.status, 200); assert.match(await res.text(), /%PDF/);
  await rejects(B.reportUrl(fresh));
  ctx.b1 = fresh;
});
await test('walk-in report stored under walkin/ (admin only)', async () => {
  const wi = (await admin.listInvoices()).find((i) => i.booking_id === ctx.walk.id);
  await admin.addPayment(wi.id, { amount: Number(wi.total) - Number(wi.amount_paid || 0), mode: 'Cash' });
  const b = await admin.uploadReport(ctx.walk, pdf());
  assert.ok(b.report_path.startsWith('walkin/'));
  await rejects(A.reportUrl(b));
});
await test('customer uploads prescription; admin can view; others cannot; customer cannot write reports', async () => {
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'rx.jpg', { type: 'image/jpeg' });
  const path = await A.uploadPrescription(file);
  assert.ok(path.startsWith(ctx.A.id + '/'));
  const b = await A.createBooking({ patient_name: 'A', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }], prescription_path: path });
  assert.equal(b.prescription_path, path);
  assert.equal((await fetch(await admin.prescriptionUrl(path))).status, 200);
  await rejects(B.prescriptionUrl(path));
  await rejects(A.uploadReport({ id: 'x', user_id: ctx.A.id }, pdf()));
});
await test('book with only a prescription: priced at zero until the lab sets the tests; needs your own uploaded file', async () => {
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'rx-only.jpg', { type: 'image/jpeg' });
  const path = await A.uploadPrescription(file);
  const base = { patient_name: 'A', phone: phones.A, collection_type: 'home', address: '1 Road, Falakata', ...(await freeSlot()), items: [], subtotal: 500, total: 500, home_charge: 0, coupon_code: 'FIRST100' };
  const b = await A.createBooking({ ...base, prescription_path: path });
  assert.equal(b.items.length, 0); assert.equal(Number(b.total), 0); assert.equal(Number(b.subtotal), 0);
  assert.equal(Number(b.home_charge), 0, 'no home charge before the tests are known'); assert.equal(b.coupon_code, null);
  await rejects(A.createBooking({ ...base, prescription_path: null }), /at least one/);
  await rejects(A.createBooking({ ...base, prescription_path: `${ctx.A.id}/never-uploaded.jpg` }), /at least one/);
  await rejects(B.createBooking({ ...base, prescription_path: path }), /at least one|not allowed/);
  // the lab calls the patient, then sets the tests
  const t = cartTotals([cbc, thy], offers, null, settings, 'home');
  const u = await admin.updateBooking(b.id, { items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, coupon_discount: 0, coupon_code: null, home_charge: t.homeCharge, total: t.total });
  assert.equal(u.items.length, 2); assert.equal(Number(u.total), t.total);
});

console.log('\nPasswords');
await test('customer changes own password', async () => {
  await rejects(B.changePassword('passB234', 'wrong-one1'), /current password/);
  await B.changePassword('passB234', 'passB123');
  // the Auth API's own update (any signed-in session could call it) no longer changes the password
  const rawB = createClient(URL_, ANON, { auth: { persistSession: false } });
  assert.ifError((await rawB.auth.signInWithPassword({ email: `91${phones.B}@${CFG.PHONE_LOGIN_DOMAIN}`, password: 'passB234' })).error);
  await rawB.auth.updateUser({ password: 'takenOver9' });
  await rejects(newApi().signIn({ phone: phones.B, password: 'takenOver9' }), /Wrong phone/);
  await newApi().signIn({ phone: phones.B, password: 'passB234' });
  await newApi().signIn({ phone: phones.B, password: 'passB234' });
});
await test('admin resets customer password; customers cannot', async () => {
  await rejects(B.adminResetPassword(ctx.A.id, 'hacked12'), /Admin access only/);
  await rejects(admin.adminResetPassword(ctx.A.id, '123'), /at least 8/);
  await admin.adminResetPassword(ctx.A.id, 'resetA99');
  await newApi().signIn({ phone: phones.A, password: 'resetA99' });
  await rejects(newApi().signIn({ phone: phones.A, password: 'passA123' }), /Wrong/);
});
await test('sign out clears session', async () => {
  await B.signOut();
  assert.equal(await B.getProfile(), null);
  await rejects(B.listMyBookings(), /log in/);
});

console.log('\nDirect API attacks (raw supabase-js, bypassing the website code)');
const rawClient = async (phone, password) => {
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  if (phone) { const { error } = await c.auth.signInWithPassword({ email: `91${phone}@${CFG.PHONE_LOGIN_DOMAIN}`, password }); assert.ifError(error); }
  return c;
};
const rawA = await rawClient(phones.A, 'resetA99');
const rawAnon = await rawClient();
// a customer can insert a booking but not read the table: read it back as the service role
const rawInsert = async (client, row) => {
  const id = crypto.randomUUID();
  const { error } = await client.from('bookings').insert({ ...row, id });
  if (error) return { data: null, error };
  return service.from('bookings').select('*').eq('id', id).single();
};
const denied = async (q, label) => {
  const { data, error } = await q;
  const ok = error || (Array.isArray(data) && data.length === 0) || data === null;
  assert.ok(ok, `${label}: expected denial, got ${JSON.stringify(data)?.slice(0, 120)}`);
};
await test('cannot insert booking for another user / with report / as completed / anonymously', async () => {
  const base = { patient_name: 'X', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }] };
  await denied(rawA.from('bookings').insert({ ...base, user_id: ctx.B.id }), 'other user');
  await denied(rawA.from('bookings').insert({ ...base, user_id: ctx.A.id, report_path: 'x' }), 'report_path');
  await denied(rawA.from('bookings').insert({ ...base, user_id: ctx.A.id, status: 'completed' }), 'status');
  await denied(rawA.from('bookings').insert({ ...base, user_id: ctx.A.id, admin_notes: 'vip' }), 'admin_notes');
  await denied(rawA.from('bookings').insert({ ...base, user_id: null }), 'null user');
  await denied(rawAnon.from('bookings').insert({ ...base }), 'anon');
});
await test('cannot update/delete bookings or invoices directly', async () => {
  await denied(rawA.from('bookings').update({ total: 1 }).eq('id', ctx.b1.id).select(), 'update booking');
  await denied(rawA.from('bookings').delete().eq('id', ctx.b1.id).select(), 'delete booking');
  await denied(rawA.from('invoices').update({ total: 1 }).eq('id', ctx.inv.id).select(), 'update invoice');
  await denied(rawA.from('invoices').insert({ booking_id: ctx.b1.id, total: 1 }).select(), 'insert invoice');
  assert.equal(Number((await admin.getBooking(ctx.b1.id)).total), Number(ctx.b1.total));
});
await test('cannot read or edit other profiles; cannot insert profiles', async () => {
  await denied(rawA.from('profiles').select('*').eq('id', ctx.B.id), 'read B');
  await denied(rawA.from('profiles').update({ name: 'pwned' }).eq('id', ctx.B.id).select(), 'edit B');
  await denied(rawA.from('profiles').insert({ id: crypto.randomUUID(), name: 'x' }).select(), 'insert');
  const { data } = await rawA.from('profiles').update({ role: 'admin' }).eq('id', ctx.A.id).select().single();
  assert.equal(data.role, 'customer');
});
await test('cannot move family member to another user', async () => {
  await denied(rawA.from('family_members').update({ user_id: ctx.B.id }).eq('id', ctx.famA.id).select(), 'move family');
  await denied(rawA.from('family_members').insert({ user_id: ctx.B.id, name: 'x' }).select(), 'insert for B');
});
await test('cannot see hidden coupons, inactive offers or hidden items via raw select', async () => {
  const { data: off } = await rawA.from('offers').select('*');
  assert.ok(!off.some((o) => o.coupon_code === 'SENIOR15' || !o.active));
  await denied(rawAnon.from('items').select('*').eq('active', false), 'inactive items');
});
await test('anon/customer cannot call admin password reset', async () => {
  const { error: e1 } = await rawAnon.rpc('admin_reset_password', { target_user: ctx.A.id, new_password: 'hacked12' });
  assert.ok(e1, 'anon allowed');
  const { error: e2 } = await rawA.rpc('admin_reset_password', { target_user: ctx.B.id, new_password: 'hacked12' });
  assert.ok(e2, 'customer allowed');
});
await test('storage: cannot upload into another user’s folder or list their files', async () => {
  const { error } = await rawA.storage.from('prescriptions').upload(`${ctx.B.id}/evil.jpg`, new Blob(['x'], { type: 'image/jpeg' }));
  assert.ok(error, 'uploaded into B folder');
  const { data: list } = await rawA.storage.from('reports').list('walkin');
  assert.equal((list || []).length, 0, 'A can list walk-in reports');
  const { error: e2 } = await rawAnon.storage.from('reports').createSignedUrl(ctx.b1.report_path, 60);
  assert.ok(e2, 'anon got report link');
  const { error: e3 } = await rawA.storage.from('reports').remove([ctx.b1.report_path]);
  const still = await admin.reportUrl(ctx.b1); assert.equal((await fetch(still)).status, 200, 'customer deleted report');
  void e3;
});
await test('storage: file type & size limits enforced', async () => {
  const { error } = await rawA.storage.from('prescriptions').upload(`${ctx.A.id}/x.exe`, new Blob(['MZ'], { type: 'application/x-msdownload' }));
  assert.ok(error, 'exe accepted');
});

console.log('\nLabs & collectors');
const C = newApi(); phones.C = rnd();
const homeBooking = (extra = {}) => {
  const it = items.find((i) => i.id === 'cbc');
  const t = cartTotals([it], offers, null, settings, 'home');
  return { patient_name: 'Home Visit', patient_age: 50, patient_gender: 'F', phone: phones.A, collection_type: 'home', address: 'Ward 5, Falakata',
    slot_date: D, slot_time: settings.slots[settings.slots.length - 1], items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount,
    coupon_code: null, coupon_discount: 0, home_charge: t.homeCharge, total: t.total, ...extra };
};
await test('settings have both labs; customer booking defaults to the first lab, unknown lab rejected, collector fields ignored', async () => {
  assert.deepEqual((settings.labs || []).map((l) => l.id), ['falakata', 'jateswar']);
  ctx.h1 = await A.createBooking(homeBooking({ lab_id: '', lat: 26.512345, lng: 89.201234 }));
  assert.equal(ctx.h1.lab_id, 'falakata');
  assert.equal(Number(ctx.h1.lat), 26.512345);
  await rejects(A.createBooking(homeBooking({ lab_id: 'kolkata' })), /choose one of our labs/);
  const { data, error } = await rawInsert(rawA, { ...homeBooking({ lab_id: 'jateswar' }), user_id: ctx.A.id, collector_id: ctx.A.id, route_order: 1, amount_collected: 99, collected_mode: 'Cash', collected_at: new Date().toISOString() });
  assert.ifError(error);
  assert.equal(data.lab_id, 'jateswar'); assert.equal(data.collector_id, null); assert.equal(data.amount_collected, null); assert.equal(data.collected_at, null);
  ctx.h2 = data;
  await denied(rawA.from('bookings').insert({ ...homeBooking(), user_id: ctx.A.id, lat: 26.5 }), 'half a location');
});
await test('admin makes an account a collector; customers cannot; admins cannot be demoted here', async () => {
  ctx.C = await C.signUp({ name: 'Collector C', phone: phones.C, password: 'collC123' });
  await rejects(A.setRole(ctx.C.id, 'collector', 'falakata'), /Admin access only/);
  await rejects(admin.setRole(ctx.C.id, 'admin'), /customer or collector/);
  await rejects(admin.setRole(ctx.admin.id, 'customer'), /admin accounts/);
  await admin.setRole(ctx.C.id, 'collector', 'falakata');
  const p = await C.signIn({ phone: phones.C, password: 'collC123' }); assert.equal(p.role, 'collector'); assert.equal(p.lab_id, 'falakata');
  assert.ok((await admin.listCollectors()).some((c) => c.id === ctx.C.id));
  assert.ok((await admin.listCustomers()).some((c) => c.id === ctx.C.id), 'collectors still listed under customers');
  const back = await C.updateProfile({ lab_id: 'jateswar', role: 'admin' });
  assert.equal(back.role, 'collector'); assert.equal(back.lab_id, 'falakata');
});
await test('set_route orders stops; only admins; only real collectors', async () => {
  await rejects(A.setRoute([ctx.h1.id], ctx.C.id), /Admin access only/);
  await rejects(admin.setRoute([ctx.h1.id], ctx.B.id), /not a collector/);
  await admin.setRoute([ctx.h2.id, ctx.h1.id], ctx.C.id);
  const stops = await C.listMyStops(D);
  assert.deepEqual(stops.map((b) => b.id), [ctx.h2.id, ctx.h1.id]);
  assert.deepEqual(stops.map((b) => b.route_order), [1, 2]);
});
await test('collector reads only assigned visits; cannot update, see others or reach admin data', async () => {
  const rawC = await rawClient(phones.C, 'collC123');
  const { data: seen } = await rawC.from('bookings').select('id');
  assert.deepEqual(seen, [], 'no whole booking rows: visits come from my_visits()');
  const visits = await C.listMyStops('2000-01-01', '2099-12-31');
  assert.deepEqual(visits.map((b) => b.id).sort(), [ctx.h1.id, ctx.h2.id].sort());
  for (const k of ['admin_notes', 'referrer_id', 'referred_by', 'prescription_path', 'report_path', 'user_id', 'invoice_id', 'subtotal', 'sample_fee', 'drawn_by']) assert.ok(!(k in visits[0]), `a phlebotomist doesn’t get ${k}`);
  assert.deepEqual(await A.listMyStops('2000-01-01', '2099-12-31'), [], 'a customer gets nothing');
  const { data: earnA } = await rawA.rpc('my_earnings', { day_from: '2000-01-01', day_to: '2099-12-31' });
  assert.equal(earnA, null, 'a customer has no earnings');
  await rejects(C.getBooking(ctx.b1.id), /not found/i);
  await denied(rawC.from('bookings').update({ status: 'completed', total: 1 }).eq('id', ctx.h1.id).select(), 'collector update');
  await denied(rawC.from('bookings').update({ collector_id: null }).eq('id', ctx.h1.id).select(), 'collector unassign');
  await denied(rawC.from('invoices').select('id'), 'collector invoices');
  const { data: profs } = await rawC.from('profiles').select('id');
  assert.deepEqual(profs.map((p) => p.id), [ctx.C.id], 'collector sees other profiles');
  await rejects(C.setRoute([ctx.h1.id], ctx.C.id), /Admin access only/);
  await rejects(C.adminResetPassword(ctx.A.id, 'hacked12'));
});
await test('collector marks own stop collected once with payment; not others’; customers cannot', async () => {
  await rejects(A.markCollected(ctx.h1.id, { amount: 10, mode: 'Cash' }), /Collectors only/);
  await rejects(C.markCollected(ctx.b1.id, { amount: 10, mode: 'Cash' }), /can't be marked collected/);
  await rejects(C.markCollected(ctx.h1.id, { amount: -1, mode: 'Cash' }), /negative/);
  await C.markCollected(ctx.h1.id, { amount: 250, mode: 'UPI' });
  await rejects(C.markCollected(ctx.h1.id, { amount: 250, mode: 'UPI' }), /can't be marked collected/);
  const b = await admin.getBooking(ctx.h1.id);
  assert.equal(b.status, 'sample_collected'); assert.equal(Number(b.amount_collected), 250); assert.equal(b.collected_mode, 'UPI'); assert.ok(b.collected_at);
  const mine = await A.getBooking(ctx.h1.id); assert.equal(mine.status, 'sample_collected', 'customer sees the progress');
});
await test('the fee typed for a booking shows in the phlebotomist’s earnings, with no bill; only the admin sets it', async () => {
  const lab = (await admin.getBooking(ctx.h1.id)).lab_id;
  if (!lab) await admin.updateBooking(ctx.h1.id, { lab_id: 'falakata' });
  await admin.saveBookingCosts(ctx.h1.id, { drawn_by: ctx.C.id, fee: 75 });
  assert.equal(Number((await admin.getBooking(ctx.h1.id)).sample_fee), 75);
  const e = await C.myEarnings('2000-01-01', '2099-12-31');
  const row = e.samples.find((x) => x.id === ctx.h1.id);
  assert.equal(Number(row.fee), 75); assert.ok(!('total' in row) && !('patient_name' in row));
  await rejects(C.saveBookingCosts(ctx.h1.id, { drawn_by: ctx.C.id, fee: 9999 }), /not allowed/i);
  await rejects(admin.saveBookingCosts(ctx.h1.id, { drawn_by: ctx.C.id, fee: -5 }), /negative/);
  // the owner took it: no fee
  await admin.saveBookingCosts(ctx.h1.id, { drawn_by: ctx.admin.id, fee: 40 });
  assert.equal((await admin.getBooking(ctx.h1.id)).sample_fee, null);
  await admin.saveBookingCosts(ctx.h1.id, { drawn_by: ctx.C.id, fee: 75 });
});
await test('back to customer: open stops unassigned, done stops keep history, no more collector access', async () => {
  await admin.setRole(ctx.C.id, 'customer');
  const h1 = await admin.getBooking(ctx.h1.id), h2 = await admin.getBooking(ctx.h2.id);
  assert.equal(h1.collector_id, ctx.C.id); assert.equal(h2.collector_id, null); assert.equal(h2.route_order, null);
  assert.deepEqual(await C.listMyStops(D), []);
  await rejects(C.markCollected(ctx.h2.id, {}), /Collectors only/);
});

console.log('\nReferrals & staff incentives');
const { referralReport, staffReport } = await import('../js/referrals.js');
await test('only admins manage referrers; only admins get the names through public_referrers() (the walk-in form)', async () => {
  const tag = phones.A.slice(-4);
  await rejects(A.saveReferrer({ name: `Sneaky ${tag}`, kind: 'pharmacy', incentive_pct: 50 }));
  ctx.ph = await admin.saveReferrer({ kind: 'pharmacy', name: `Live Pharmacy ${tag}`, place: 'Station Road, Falakata', phone: '9800044444', fee_per_sample: 10 });
  ctx.docOff = await admin.saveReferrer({ kind: 'doctor', name: `Dr. Hidden ${tag}`, active: false });
  assert.equal(ctx.ph.kind, 'pharmacy');
  const refs = await admin.listReferrers();
  assert.ok(refs.some((r) => r.name === 'Sourav Shil' && r.kind === 'phlebotomist'), 'seed: Sourav Shil');
  assert.ok(refs.some((r) => r.name === 'Radha Rani Medical' && r.kind === 'pharmacy'), 'seed: Radha Rani Medical');
  assert.equal((await admin.saveReferrer({ kind: 'phlebotomist', name: `Live Phlebo ${tag}` })).kind, 'phlebotomist');
  await rejects(admin.saveReferrer({ name: 'Pct', incentive_pct: 15 }), /never a %/);
  await rejects(admin.saveReferrer({ name: 'Phone', phone: '123' }), /check/i);
  await rejects(admin.saveReferrer({ name: 'Kind', kind: 'shop' }), /check/i);
  await rejects(admin.saveReferrer({ name: 'X' }), /check/i);
  for (const [who, cl] of [['guest', rawAnon], ['customer', rawA]]) {
    await denied(cl.from('referrers').select('*'), `${who} reads referrers`);
    await denied(cl.from('payouts').select('*'), `${who} reads payouts`);
    await denied(cl.from('referrers').insert({ name: 'Raw' }).select(), `${who} inserts referrer`);
    await denied(cl.from('referrers').update({ incentive_pct: 99 }).eq('id', ctx.ph.id).select(), `${who} edits %`);
  }
  const names = await admin.listReferrerNames();
  const mine = names.find((d) => d.id === ctx.ph.id);
  assert.deepEqual(Object.keys(mine).sort(), ['id', 'kind', 'name', 'place'], 'no phone or incentive % in public_referrers()');
  assert.ok(!names.some((d) => d.id === ctx.docOff.id), 'hidden referrers are not listed');
  await rejects(guest.listReferrerNames());
  assert.deepEqual(await A.listReferrerNames(), [], 'customers get no referrer names');
});
await test('only staff record the referrer: a customer’s referrer or typed name is dropped; admins link listed ones (name copied), hidden ones too', async () => {
  const rb0 = await A.createBooking(homeBooking({ lab_id: 'falakata', referrer_id: ctx.ph.id, referred_by: 'Someone Else' }));
  assert.ok(!('referrer_id' in rb0) && !('referred_by' in rb0), 'customers don’t read who referred them');
  const rb = await admin.getBooking(rb0.id);
  assert.equal(rb.referrer_id, null); assert.equal(rb.referred_by, '', 'customers can’t say who referred them');
  ctx.rb = await admin.updateBooking(rb.id, { referrer_id: ctx.ph.id });
  assert.equal(ctx.rb.referrer_id, ctx.ph.id); assert.equal(ctx.rb.referred_by, ctx.ph.name);
  assert.equal((await admin.getBooking((await A.createBooking(homeBooking({ referrer_id: ctx.docOff.id }))).id)).referrer_id, null);
  await rejects(admin.updateBooking(rb.id, { referrer_id: '00000000-0000-0000-0000-000000000000' }), /choose from the list|foreign key/);
  const { data: raw, error } = await rawInsert(rawA, { ...homeBooking({ referred_by: 'Dr. Typed Name' }), user_id: ctx.A.id, drawn_by: ctx.A.id });
  assert.ifError(error);
  assert.equal(raw.drawn_by, null, 'drawn_by ignored for customers'); assert.equal(raw.referrer_id, null); assert.equal(raw.referred_by, '', 'typed name ignored for customers');
  const relinked = await admin.updateBooking(raw.id, { referrer_id: ctx.docOff.id });
  assert.equal(relinked.referred_by, ctx.docOff.name, 'admins may link a hidden referrer');
  await denied(rawA.from('bookings').update({ referrer_id: ctx.ph.id }).eq('id', raw.id).select(), 'customer relinks');
  // several bookings in one request: each row still goes through the trigger (name copied)
  const both = await admin.setReferrer([rb.id, raw.id], ctx.docOff.id);
  assert.equal(both.length, 2); assert.ok(both.every((b) => b.referrer_id === ctx.docOff.id && b.referred_by === ctx.docOff.name));
  assert.deepEqual(await A.setReferrer([rb.id], ctx.ph.id), [], 'a customer’s bulk relink changes nothing');
  assert.equal((await admin.getBooking(rb.id)).referrer_id, ctx.docOff.id);
  await admin.setReferrer([rb.id], ctx.ph.id); // back as the later referral tests expect
});
console.log('\nPart payments & prescriptions');
await test('part payments: advance then balance; the database derives the status and refuses bad payments', async () => {
  const bk = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  const inv = await admin.createInvoice(bk.id, {});
  const total = Number(inv.total);
  const adv = await admin.addPayment(inv.id, { amount: 100, mode: 'Cash', note: 'Advance at blood draw' });
  assert.equal(adv.payment_status, 'partial'); assert.equal(Number(adv.amount_paid), 100);
  assert.equal(adv.payments.length, 1); assert.equal(adv.payments[0].paid_on, T); assert.equal(adv.payments[0].note, 'Advance at blood draw');
  await rejects(admin.addPayment(inv.id, { amount: total, mode: 'UPI' }), /more than the bill/);
  await rejects(admin.addPayment(inv.id, { amount: 0, mode: 'UPI' }));
  await rejects(admin.addPayment(inv.id, { amount: 10, mode: '' }));
  await rejects(admin.updateInvoice(inv.id, { payments: [...adv.payments, { amount: 10, mode: 'Cash', paid_on: '2999-01-01' }] }), /future/);
  // status and amount paid can't be set by hand, even with the service key: the trigger recomputes them
  const { data: forged } = await service.from('invoices').update({ payment_status: 'paid', amount_paid: total }).eq('id', inv.id).select().single();
  assert.equal(forged.payment_status, 'partial'); assert.equal(Number(forged.amount_paid), 100);
  // customers can read their payments but never add one
  assert.equal((await A.getInvoice(inv.id)).payments.length, 1);
  await rejects(A.addPayment(inv.id, { amount: 1, mode: 'Cash' }));
  const { error: anonErr } = await rawAnon.rpc('add_invoice_payment', { inv: inv.id, amount: 1, mode: 'Cash' });
  assert.ok(anonErr, 'anon added a payment');
  await denied(rawA.from('invoices').update({ payments: [] }).eq('id', inv.id).select(), 'customer edits payments');
  const bal = await admin.addPayment(inv.id, { amount: total - 100, mode: 'UPI', note: 'Balance at report pickup' });
  assert.equal(bal.payment_status, 'paid'); assert.equal(bal.payment_mode, 'UPI'); assert.equal(Number(bal.amount_paid), total);
  await rejects(admin.addPayment(inv.id, { amount: 1, mode: 'Cash' }), /more than the bill/);
});
await test('prescriptions: a customer attaches one to their own booking; staff attach for walk-ins; nobody else can', async () => {
  const rx = () => new File(['fake image'], 'rx photo.jpg', { type: 'image/jpeg' });
  const path = await A.uploadPrescription(rx(), ctx.b1);
  assert.ok(path.startsWith(ctx.A.id + '/'));
  const saved = await A.attachPrescription(ctx.b1.id, path);
  assert.equal(saved.prescription_path, path); assert.equal(saved.status, undefined, 'returns only the prescription');
  assert.equal((await A.getBooking(ctx.b1.id)).status, ctx.b1.status, 'only the prescription changes');
  assert.equal((await fetch(await A.prescriptionUrl(path))).status, 200);
  await rejects(A.attachPrescription(ctx.b1.id, `${ctx.B.id}/x.jpg`), /again/);
  await rejects(C.attachPrescription(ctx.b1.id, path), /not found/i); // another signed-in customer
  const { error: anonErr } = await rawAnon.rpc('attach_prescription', { bid: ctx.b1.id, path });
  assert.ok(anonErr, 'anon attached a prescription');
  await rejects(A.attachPrescription(ctx.b2.id, path), /cancelled/);
  const wpath = await admin.uploadPrescription(rx(), ctx.walk);
  assert.ok(wpath.startsWith('walkin/'));
  assert.equal((await admin.attachPrescription(ctx.walk.id, wpath)).prescription_path, wpath);
  await rejects(A.prescriptionUrl(wpath));
});
await test('referral report from live data: paid invoices without home charge, 10% due, payout reduces the balance', async () => {
  const unpaid = await admin.createInvoice(ctx.rb.id, { home_charge: 100 });
  const inv = await admin.addPayment(unpaid.id, { amount: Number(unpaid.total), mode: 'Cash' });
  assert.equal(inv.payment_status, 'paid');
  const month = [T.slice(0, 7) + '-01', D];
  const run = async () => referralReport({ referrers: await admin.listReferrers(), bookings: await admin.listBookings(), invoices: await admin.listInvoices(), payouts: await admin.listPayouts(), from: month[0], to: month[1] });
  let r = (await run()).rows.find((x) => x.referrer.id === ctx.ph.id);
  const billed = Number(inv.total) - Number(inv.home_charge);
  assert.equal(r.bookings, 1); assert.equal(r.billed, billed); assert.ok(!('due' in r), 'no incentive maths: the admin decides');
  await rejects(A.savePayout({ referrer_id: ctx.ph.id, period_from: month[0], period_to: month[1], amount: 1 }));
  await rejects(admin.savePayout({ referrer_id: ctx.ph.id, period_from: month[1], period_to: month[0], amount: 1 }), /check/i);
  await rejects(admin.savePayout({ referrer_id: ctx.ph.id, staff_id: ctx.admin.id, period_from: month[0], period_to: month[1], amount: 1 }), /check/i);
  const p = await admin.savePayout({ referrer_id: ctx.ph.id, period_from: month[0], period_to: month[1], amount: 250, mode: 'UPI' });
  r = (await run()).rows.find((x) => x.referrer.id === ctx.ph.id);
  assert.equal(r.paid, 250);
  await admin.deletePayout(p.id);
  assert.ok(!(await admin.listPayouts()).some((x) => x.id === p.id));
});
await test('staff incentive: collector draws are recorded, staff can’t change their own profile fields, report counts samples', async () => {
  const S = newApi(); const sp = rnd();
  const st = await S.signUp({ name: 'Tech S', phone: sp, password: 'techS123' });
  await admin.setRole(st.id, 'collector', 'falakata');
  await S.signIn({ phone: sp, password: 'techS123' });
  const self = await S.updateProfile({ incentive_per_sample: 999 });
  assert.equal(Number(self.incentive_per_sample), 0, 'staff can’t set their own rate');
  const rawS = await rawClient(sp, 'techS123');
  const { data: hacked } = await rawS.from('profiles').update({ incentive_per_sample: 999, lab_id: 'jateswar', role: 'admin' }).eq('id', st.id).select().single();
  assert.deepEqual([Number(hacked.incentive_per_sample), hacked.lab_id, hacked.role], [0, 'falakata', 'collector'], 'the database trigger protects them too');
  await rejects(A.setStaffRate(st.id, 50));
  assert.equal(Number((await admin.setStaffRate(st.id, 40)).incentive_per_sample), 40);
  const h = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await admin.setRoute([h.id], st.id);
  await S.markCollected(h.id, { amount: 100, mode: 'Cash' });
  assert.equal((await admin.getBooking(h.id)).drawn_by, st.id, 'the collector who marked it collected drew it');
  const walk = await admin.createBooking({ ...homeBooking({ collection_type: 'lab', address: '' }), user_id: null, source: 'walkin', status: 'sample_collected', drawn_by: st.id });
  assert.equal(walk.drawn_by, st.id, 'admins record who drew a lab sample');
  const people = await admin.listCustomers();
  const rep = staffReport({ staff: people.filter((p) => p.id === st.id), bookings: await admin.listBookings(), payouts: await admin.listPayouts(), from: T, to: D });
  assert.equal(rep.rows[0].samples, 2);
  const pay = await admin.savePayout({ staff_id: st.id, period_from: T, period_to: T, amount: 80, mode: 'Cash' });
  assert.equal(pay.referrer_id, null);
  await admin.deletePayout(pay.id);
  await admin.setRole(st.id, 'customer');
});

console.log('\nLive updates (Realtime)');
await test('realtime: the admin hears about a new booking and its changes; a customer hears only about their own', async () => {
  const heard = { admin: [], other: [] };
  const offA = admin.watch(['bookings', 'invoices'], (e) => heard.admin.push(e));
  const C = newApi(); const cp = rnd();
  await C.signUp({ name: 'Realtime Other', phone: cp, password: 'rtother1' });
  const offC = C.watch(['bookings'], (e) => heard.other.push(e));
  try {
  await new Promise((r) => setTimeout(r, 2500)); // let both channels join
  const b = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await admin.updateBooking(b.id, { status: 'confirmed' });
  const until = async (fn, ms = 10000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 100)); } return true; };
  assert.ok(await until(() => heard.admin.some((e) => e.type === 'INSERT' && e.row.id === b.id)), 'admin got the new booking');
  assert.ok(await until(() => heard.admin.some((e) => e.type === 'UPDATE' && e.row.id === b.id && e.row.status === 'confirmed')), 'admin got the change');
  await new Promise((r) => setTimeout(r, 1000));
  assert.ok(!heard.other.some((e) => e.row?.id === b.id), 'another customer never sees it');
  } finally { offA(); offC(); } // a failure mustn't leave the channels open (the run would never end)
});

console.log('\nCustomer ghosted & blacklist');
await test('ghosted: closed unpaid, balance written off, number blacklisted (online booking refused); reopen undoes it', async () => {
  const bk = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await rejects(admin.ghostBooking(bk.id), /sample was collected/);
  await admin.updateBooking(bk.id, { status: 'sample_collected' });
  const inv = await admin.createInvoice(bk.id, {});
  await admin.addPayment(inv.id, { amount: 50, mode: 'Cash', note: 'Advance at blood draw' });
  await rejects(A.ghostBooking(bk.id));
  const { error: anonErr } = await rawAnon.rpc('ghost_booking', { bid: bk.id });
  assert.ok(anonErr, 'anon closed a booking');
  const g = await admin.ghostBooking(bk.id, { blacklist: true, reason: 'No reply' });
  assert.equal(g.status, 'ghosted'); assert.match(g.admin_notes, /Ghosted .*₹\d+ unpaid – No reply/);
  const w = await admin.getInvoice(inv.id);
  assert.equal(w.written_off, true); assert.equal(Number(w.amount_paid), 50); assert.equal(w.payment_status, 'partial');
  const bl = await admin.listBlacklist();
  assert.ok(bl.some((x) => x.phone === phones.A && Number(x.amount_due) === Number(inv.total) - 50));
  // customers can't read the blacklist, can't book online while on it, and get no report
  const { data: seen } = await rawA.from('blacklist').select('*');
  assert.equal((seen || []).length, 0, 'customer read the blacklist');
  await rejects(A.createBooking(homeBooking({ lab_id: 'falakata' })), /call the lab/);
  await rejects(admin.uploadReport(g, pdf()), /Closed as unpaid/);
  await rejects(admin.updateBooking(bk.id, { status: 'completed' }), /full payment/);
  const walk = await admin.createBooking({ patient_name: 'Back again', phone: phones.A, collection_type: 'lab', slot_date: T, slot_time: '', items: [{ id: 'cbc', name: 'CBC', price: 350, final: 350 }], subtotal: 350, offer_discount: 0, home_charge: 0, total: 350, status: 'confirmed' });
  assert.ok(walk.id, 'staff can still book a blacklisted number');
  await admin.updateBooking(walk.id, { status: 'cancelled' });
  // reopen: balance due again, off the blacklist, can book online again
  const r = await admin.reopenBooking(bk.id, { unblacklist: true });
  assert.equal(r.status, 'sample_collected');
  assert.equal((await admin.getInvoice(inv.id)).written_off, false);
  assert.ok(!(await admin.listBlacklist()).some((x) => x.phone === phones.A));
  const again = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await A.cancelBooking(again.id);
  // removing by hand
  await admin.ghostBooking(bk.id, { blacklist: true });
  await admin.removeBlacklist(phones.A);
  assert.ok(!(await admin.listBlacklist()).some((x) => x.phone === phones.A));
  await denied(rawA.from('blacklist').insert({ phone: '9000000077', name: 'x' }).select(), 'customer adds to blacklist');
});

await test('no-show: closes a booking before the visit; the advance is always kept; optional blacklist; reopen goes back to confirmed', async () => {
  const bk = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await admin.updateBooking(bk.id, { status: 'confirmed' });
  const inv = await admin.createInvoice(bk.id, {});
  await admin.addPayment(inv.id, { amount: 60, mode: 'UPI', note: 'Advance' });
  await rejects(A.noShowBooking(bk.id));
  const { error: anonErr } = await rawAnon.rpc('no_show_booking', { bid: bk.id });
  assert.ok(anonErr, 'anon closed a booking as no-show');
  const n = await admin.noShowBooking(bk.id, { reason: 'Door locked' });
  assert.equal(n.status, 'no_show'); assert.match(n.admin_notes, /No-show .*advance ₹60 kept – Door locked/);
  let w = await admin.getInvoice(inv.id);
  assert.equal(w.written_off, true); assert.equal(Number(w.amount_paid), 60);
  assert.ok(!(await admin.listBlacklist()).some((x) => x.phone === phones.A), 'no blacklist unless asked');
  await rejects(admin.noShowBooking(bk.id), /still waiting for its visit/);
  await rejects(admin.uploadReport(n, pdf()));
  const r = await admin.reopenBooking(bk.id, { unblacklist: true });
  assert.equal(r.status, 'confirmed'); assert.equal((await admin.getInvoice(inv.id)).written_off, false);
  // no refunds; blacklisted with nothing owed; online booking refused until removed
  const n2 = await admin.noShowBooking(bk.id, { blacklist: true });
  assert.match(n2.admin_notes, /advance ₹60 kept/);
  w = await admin.getInvoice(inv.id);
  assert.equal(Number(w.amount_paid), 60);
  await rejects(admin.updateInvoice(inv.id, { payments: [] }), /Payments are final/);
  await rejects(admin.deleteInvoice(inv.id), /Payments are final/);
  // even straight to the database
  const rawAdmin = await rawClient(phones.admin, 'adminX12');
  const { error: rmErr } = await rawAdmin.from('invoices').update({ payments: [] }).eq('id', inv.id).select();
  assert.match(rmErr?.message || '', /Payments are final/);
  assert.ok((await admin.listBlacklist()).some((x) => x.phone === phones.A && Number(x.amount_due) === 0));
  await rejects(A.createBooking(homeBooking({ lab_id: 'falakata' })), /call the lab/);
  await admin.removeBlacklist(phones.A);
  // a collected sample can't be a no-show
  const c = await A.createBooking(homeBooking({ lab_id: 'falakata' }));
  await admin.updateBooking(c.id, { status: 'sample_collected' });
  await rejects(admin.noShowBooking(c.id), /still waiting for its visit/);
});

await test('report sent: a customer can\'t set it on a new booking; the admin marks it, and uploading again clears it', async () => {
  const rawA2 = await rawClient(phones.A, 'resetA99');
  const { data: me } = await rawA2.auth.getUser();
  const { data, error } = await rawInsert(rawA2, { patient_name: 'Sent test', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }], user_id: me.user.id, report_sent_at: new Date().toISOString() });
  if (!error) assert.equal(data.report_sent_at, null, 'the database clears it for customers');
  const bk = await A.createBooking({ patient_name: 'Sent test 2', phone: phones.A, collection_type: 'lab', lab_id: 'falakata', slot_date: D, slot_time: settings.slots[3], items: [{ id: 'cbc' }] });
  assert.equal(bk.report_sent_at ?? null, null);
  const when = new Date().toISOString();
  const u = await admin.updateBooking(bk.id, { report_sent_at: when });
  assert.ok(u.report_sent_at, 'admin marks the report as sent');
  const v = await admin.updateBooking(bk.id, { report_sent_at: null });
  assert.equal(v.report_sent_at, null);
  if (data?.id) await admin.updateBooking(data.id, { status: 'cancelled' });
  await admin.updateBooking(bk.id, { status: 'cancelled' });
});

await test('money: expenses and rent & salaries are admin-only; rent payments are rent; no fee or payout for doctors or labs; no % rates', async () => {
  const e = await admin.saveExpense({ category: 'kits', amount: 450, spent_on: T, mode: 'Cash', note: 'live test' });
  assert.ok((await admin.listExpenses()).some((x) => x.id === e.id));
  const line = await admin.saveRecurring({ kind: 'rent', name: 'Live test rent', amount: 8000, due_day: 5 });
  const pay = await admin.saveExpense({ recurring_id: line.id, for_month: `${T.slice(0, 7)}-01`, amount: 3000, spent_on: T, category: 'kits' });
  assert.equal(pay.category, 'rent', 'the database files a rent payment as rent');
  const rawA2 = await rawClient(phones.A, 'resetA99');
  await denied(rawA2.from('expenses').select('*'), 'customer reads expenses');
  await denied(rawA2.from('recurring_costs').select('*'), 'customer reads salaries');
  await denied(rawA2.from('expenses').insert({ category: 'kits', amount: 1 }).select(), 'customer adds an expense');
  const rawC2 = await rawClient(phones.C, 'collC123');
  await denied(rawC2.from('expenses').select('*'), 'collector reads expenses');
  await denied(rawC2.from('recurring_costs').select('*'), 'collector reads salaries');
  // fees: only phlebotomists and collection points, per sample
  await rejects(admin.saveReferrer({ kind: 'doctor', name: 'Dr Live Fee', fee_per_sample: 50 }), /doctors and labs can’t be paid/);
  await rejects(admin.saveReferrer({ kind: 'lab', name: 'Live Other Lab', fee_per_sample: 50 }), /doctors and labs can’t be paid/);
  const rawAdmin2 = await rawClient(phones.admin, 'adminX12');
  const { error: pctErr } = await rawAdmin2.from('referrers').insert({ kind: 'pharmacy', name: 'Live Pct Pharmacy', incentive_pct: 10 }).select();
  assert.match(pctErr?.message || '', /referrers_no_pct/);
  const doc = await admin.saveReferrer({ kind: 'doctor', name: 'Dr Live Count Only' });
  await rejects(admin.savePayout({ referrer_id: doc.id, period_from: T, period_to: T, amount: 100 }), /Doctors and labs can’t be paid/);
  const ph = await admin.saveReferrer({ kind: 'pharmacy', name: 'Live Collection Point', fee_per_sample: 20 });
  assert.equal(Number(ph.fee_per_sample), 20);
  const po = await admin.savePayout({ referrer_id: ph.id, period_from: T, period_to: T, amount: 20, work_note: '1 sample collected' });
  assert.equal(po.work_note, '1 sample collected');
  // the sample partner: admin only, and only a phlebotomist or collection point
  const bk = await A.createBooking({ patient_name: 'Partner test', phone: phones.A, collection_type: 'lab', lab_id: 'falakata', slot_date: D, slot_time: settings.slots[3], items: [{ id: 'cbc' }], sample_partner_id: ph.id });
  assert.equal(bk.sample_partner_id ?? null, null, 'a customer can’t set it');
  const { data: raw, error: rawErr } = await rawInsert(rawA2, { patient_name: 'Partner raw', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }], user_id: (await rawA2.auth.getUser()).data.user.id, sample_partner_id: ph.id });
  if (!rawErr) assert.equal(raw.sample_partner_id, null, 'the database clears it for customers');
  await rejects(admin.updateBooking(bk.id, { sample_partner_id: doc.id }), /phlebotomist or a pharmacy/);
  assert.equal((await admin.updateBooking(bk.id, { sample_partner_id: ph.id })).sample_partner_id, ph.id);
  // tidy up
  await admin.deletePayout(po.id); await admin.deleteExpense(e.id); await admin.deleteExpense(pay.id);
  await admin.updateBooking(bk.id, { status: 'cancelled', sample_partner_id: null });
  if (raw?.id) await admin.updateBooking(raw.id, { status: 'cancelled' });
  assert.ok(!(await admin.listExpenses()).some((x) => x.id === e.id));
});

await test('stock: admin-only; buying adds stock and a Materials expense; the costs window replaces what a booking used', async () => {
  const { items, moves } = await admin.listStock();
  assert.ok(items.length >= 30, 'the starting list is there');
  const edta = items.find((i) => i.use_key === 'edta');
  const left = () => admin.listStock().then((d) => d.moves.filter((m) => m.item_id === edta.id && m.lab_id === 'falakata').reduce((n, m) => n + m.qty, 0));
  const before = moves.filter((m) => m.item_id === edta.id && m.lab_id === 'falakata').reduce((n, m) => n + m.qty, 0);
  const exId = await admin.restock({ lab_id: 'falakata', lines: [{ item_id: edta.id, qty: 100 }], cost: 850, mode: 'Cash', note: 'live test' });
  const ex = (await admin.listExpenses()).find((e) => e.id === exId);
  assert.equal(ex.category, 'kits'); assert.equal(Number(ex.amount), 850);
  assert.equal(await left(), before + 100);
  await rejects(admin.restock({ lab_id: 'falakata', lines: [{ item_id: edta.id, qty: 0 }] }), /how many you bought/);
  // the costs window, in one call
  const bk = await A.createBooking({ patient_name: 'Costs test', phone: phones.A, collection_type: 'lab', lab_id: 'falakata', slot_date: D, slot_time: settings.slots[3], items: [{ id: 'cbc' }] });
  const ph = (await admin.listReferrers()).find((r) => r.kind === 'pharmacy' && Number(r.fee_per_sample) > 0) || await admin.saveReferrer({ kind: 'pharmacy', name: 'Live Stock Point', fee_per_sample: 15 });
  const doc = (await admin.listReferrers()).find((r) => r.kind === 'doctor');
  if (doc) await rejects(admin.saveBookingCosts(bk.id, { sample_partner_id: doc.id }), /phlebotomist or a pharmacy/);
  let saved = await admin.saveBookingCosts(bk.id, { sample_partner_id: ph.id, used: [{ item_id: edta.id, qty: 2 }], outside: 300, outside_note: 'GD Labs' });
  assert.equal(saved.sample_partner_id, ph.id); assert.ok(saved.costs_checked_at);
  assert.equal(await left(), before + 98);
  saved = await admin.saveBookingCosts(bk.id, { used: [{ item_id: edta.id, qty: 1 }] });
  assert.equal(await left(), before + 99, 'saving again replaces, never double counts');
  const out = (await admin.listExpenses()).find((e) => e.booking_id === bk.id && e.category === 'outsourced');
  assert.equal(Number(out.amount), 300);
  // nobody else sees or changes stock, or calls the window
  const rawA3 = await rawClient(phones.A, 'resetA99');
  await denied(rawA3.from('inventory_items').select('*'), 'customer reads stock');
  await denied(rawA3.from('inventory_moves').select('*'), 'customer reads stock moves');
  assert.match((await rawA3.rpc('save_booking_costs', { bid: bk.id, drawn: null, partner: null, used: [], outside: 0, outside_note: '' })).error?.message || '', /not allowed/);
  assert.match((await rawA3.rpc('restock', { lab: 'falakata', lines: [{ item_id: edta.id, qty: 5 }], cost: 0, spent: T, pay_mode: '', note: '' })).error?.message || '', /not allowed/);
  const rawC3 = await rawClient(phones.C, 'collC123');
  await denied(rawC3.from('inventory_moves').select('*'), 'collector reads stock moves');
  // a customer can't mark their own booking's costs done
  const { data: rb, error: rbErr } = await rawInsert(rawA3, { patient_name: 'Costs raw', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }], user_id: (await rawA3.auth.getUser()).data.user.id, costs_checked_at: new Date().toISOString() });
  if (!rbErr) assert.equal(rb.costs_checked_at, null, 'the database clears it for customers');
  // tidy up
  const adj = await admin.addStockMove({ item_id: edta.id, lab_id: 'falakata', qty: -99, note: 'live test' });
  assert.equal(await left(), before);
  await admin.deleteStockMove(adj.id);
  await admin.saveBookingCosts(bk.id, { used: [] });
  await admin.deleteExpense(out.id); await admin.deleteExpense(exId);
  await admin.updateBooking(bk.id, { status: 'cancelled' });
  if (rb?.id) await admin.updateBooking(rb.id, { status: 'cancelled' });
});

console.log('\nPhone notifications');
const lastNote = async () => (await service.from('notifications').select('id').order('id', { ascending: false }).limit(1)).data?.[0]?.id || 0;
const notesSince = async (id) => (await service.from('notifications').select('*').gt('id', id).order('id')).data;
const IST = (day, hm) => `${day}T${hm}:00+05:30`;
const tick = async (at) => { const { error } = await service.rpc('push_tick', { at }); assert.ifError(error); };
await test('a booking’s life sends the right messages to the lab, the patient and the phlebotomist, never naming tests or amounts to the patient', async () => {
  await admin.setRole(ctx.C.id, 'collector', 'falakata');
  let mark = await lastNote();
  const bk = await A.createBooking(homeBooking({ lab_id: 'falakata', ...(await freeSlot()) }));
  let n = await notesSince(mark);
  assert.equal(n.length, 1); assert.equal(n[0].audience, 'admins'); assert.equal(n[0].kind, 'new_booking');
  assert.equal(n[0].title, `New booking ${bk.booking_no}`); assert.match(n[0].body, /Home Visit · Home visit · /); assert.equal(n[0].url, `#/admin/booking/${bk.id}`);

  mark = await lastNote();
  await admin.updateBooking(bk.id, { status: 'confirmed', slot_time: settings.slots[0] });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.kind, x.title]), [[ctx.A.id, 'booking', 'Booking confirmed']], 'one message: the confirmation carries the new time');
  assert.ok(n[0].body.includes(settings.slots[0])); assert.equal(n[0].url, `#/account/booking/${bk.id}`);

  mark = await lastNote();
  await admin.setRoute([bk.id], ctx.C.id);
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.kind, x.url]), [[ctx.C.id, 'visits', '#/collector']]); assert.match(n[0].title, /^New visit: /);

  mark = await lastNote();
  await admin.updateBooking(bk.id, { slot_time: settings.slots[1] });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.title.split(':')[0]]), [[ctx.A.id, 'Booking moved'], [ctx.C.id, 'Visit moved']]);

  mark = await lastNote();
  await admin.updateBooking(bk.id, { address: 'Ward 9, Falakata' });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.title.split(':')[0]]), [[ctx.C.id, 'Address changed']]);

  mark = await lastNote();
  await C.markCollected(bk.id, { amount: 250, mode: 'UPI' });
  n = await notesSince(mark);
  assert.equal(n.length, 2); assert.equal(n[0].kind, 'collected'); assert.equal(n[0].audience, 'admins');
  assert.equal(n[0].title, `Collector C took the sample: ${bk.booking_no}`); assert.match(n[0].body, /₹250 upi taken/);
  // the patient hears too, without the amount
  assert.deepEqual([n[1].user_id, n[1].kind, n[1].title], [ctx.A.id, 'sample', 'Sample collected']);
  assert.ok(!/₹|250/.test(n[1].body)); assert.equal(n[1].url, `#/account/booking/${bk.id}`);

  // payments: the patient hears; the other admins hear, but not the one who typed it
  const inv = await admin.createInvoice(bk.id, {});
  mark = await lastNote();
  await admin.addPayment(inv.id, { amount: 100, mode: 'Cash' });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.audience, x.kind]), [[ctx.A.id, null, 'payment'], [null, 'admins', 'payments']]);
  assert.match(n[0].body, /still has a balance/); assert.equal(n[1].exclude_user, ctx.admin.id); assert.match(n[1].body, /^₹100 by Admin/);
  mark = await lastNote();
  await admin.addPayment(inv.id, { amount: Number(inv.total) - 100, mode: 'UPI' });
  n = await notesSince(mark);
  assert.match(n[0].body, /fully paid/);

  mark = await lastNote();
  await admin.uploadReport(await admin.getBooking(bk.id), pdf());
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.kind, x.title]), [[ctx.A.id, 'report', 'Your report is ready']]);

  // nothing a patient sees on the lock screen names a test or an amount
  const mine = (await service.from('notifications').select('*').eq('user_id', ctx.A.id)).data;
  assert.ok(mine.length >= 4);
  for (const x of mine) assert.ok(!/₹|CBC|Complete Blood|\d+\.\d\d/.test(x.title + x.body), `patient message shows too much: ${x.title} / ${x.body}`);
  ctx.pushBk = bk;
});
await test('cancelling: by the patient tells the lab; by the lab tells the patient; the phlebotomist hears either way', async () => {
  const one = await A.createBooking(homeBooking({ lab_id: 'falakata', ...(await freeSlot()) }));
  await admin.setRoute([one.id], ctx.C.id);
  let mark = await lastNote();
  await A.cancelBooking(one.id);
  let n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.audience, x.title.split(':')[0]]), [[null, 'admins', 'Cancelled by the patient'], [ctx.C.id, null, 'Visit cancelled']]);
  const two = await A.createBooking(homeBooking({ lab_id: 'falakata', ...(await freeSlot()) }));
  mark = await lastNote();
  await admin.updateBooking(two.id, { status: 'cancelled' });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.title]), [[ctx.A.id, 'Booking cancelled']]);
  // taken away from one phlebotomist
  const three = await A.createBooking(homeBooking({ lab_id: 'falakata', ...(await freeSlot()) }));
  await admin.setRoute([three.id], ctx.C.id);
  mark = await lastNote();
  await admin.updateBooking(three.id, { collector_id: null });
  n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.user_id, x.title.split(':')[0]]), [[ctx.C.id, 'Visit taken off your list']]);
  await admin.updateBooking(three.id, { status: 'cancelled' });
});
await test('prescription booking and walk-ins: the lab hears about a prescription; a walk-in sends nothing', async () => {
  const path = await A.uploadPrescription(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'rx-push.jpg', { type: 'image/jpeg' }));
  let mark = await lastNote();
  const b = await A.createBooking({ patient_name: 'Rx Push', phone: phones.A, collection_type: 'lab', lab_id: 'falakata', ...(await freeSlot()), items: [], prescription_path: path });
  let n = await notesSince(mark);
  assert.equal(n.length, 1); assert.equal(n[0].title, `Prescription booking ${b.booking_no}`); assert.match(n[0].body, /set the tests/);
  await admin.updateBooking(b.id, { status: 'cancelled' });
  mark = await lastNote();
  const { data: wk, error } = await service.from('bookings').insert({ patient_name: 'Walk Push', collection_type: 'lab', slot_date: D, slot_time: settings.slots[0], items: [{ id: 'cbc' }], source: 'walkin', status: 'confirmed' }).select().single();
  assert.ifError(error);
  assert.deepEqual(await notesSince(mark), []);
  await service.from('bookings').update({ status: 'cancelled' }).eq('id', wk.id);
});
await test('offers: one message to customers who chose offers, when an offer first goes public; hidden coupons send nothing', async () => {
  let mark = await lastNote();
  await admin.saveOffer({ title: 'Push hidden', discount_type: 'flat', value: 10, applies_to: 'all', item_ids: [], coupon_code: 'PUSHHID', active: true, show_banner: false });
  assert.deepEqual(await notesSince(mark), []);
  mark = await lastNote();
  await admin.saveOffer({ title: 'Push sale', description: '10% off this week', discount_type: 'percent', value: 10, applies_to: 'all', item_ids: [], coupon_code: null, active: true, show_banner: true });
  const o = (await admin.listOffers({ includeAll: true })).find((x) => x.title === 'Push sale');
  let n = await notesSince(mark);
  assert.deepEqual(n.map((x) => [x.audience, x.kind, x.title, x.dedupe]), [['offers', 'offers', 'New offer: Push sale', `offer:${o.id}`]]);
  mark = await lastNote();
  await admin.saveOffer({ ...o, value: 12 });
  await admin.saveOffer({ ...o, active: false }); await admin.saveOffer({ ...o, active: true });
  assert.deepEqual(await notesSince(mark), [], 'once per offer');
  for (const x of (await admin.listOffers({ includeAll: true })).filter((x) => x.title.startsWith('Push '))) await admin.deleteOffer(x.id);
});
await test('scheduled: 7 PM reminder (with the fasting note), late visit, 6 PM unassigned, 9 AM dues, 9 PM close; each once', async () => {
  const D = addDays(T, 10), D1 = addDays(D, 1);
  const fastTest = items.find((i) => /fasting 8/i.test(i.preparation || '')) || items.find((i) => /^fasting/i.test(i.preparation || ''));
  assert.ok(fastTest, 'a fasting test in the catalogue');
  const t = cartTotals([fastTest], offers, null, settings, 'home');
  const bk = await A.createBooking({ patient_name: 'Remind Me', phone: phones.A, collection_type: 'home', address: 'Ward 2, Falakata', lab_id: 'falakata', slot_date: D1, slot_time: settings.slots[0], items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, coupon_code: null, coupon_discount: 0, home_charge: t.homeCharge, total: t.total });
  await admin.updateBooking(bk.id, { status: 'confirmed' });
  let mark = await lastNote();
  await tick(IST(D, '18:40')); // nothing scheduled at 18:40
  assert.deepEqual((await notesSince(mark)).filter((x) => x.kind !== 'late'), []);
  await tick(IST(D, '19:05')); await tick(IST(D, '19:10'));
  let n = (await notesSince(mark)).filter((x) => x.dedupe === `remind:${bk.id}`);
  assert.equal(n.length, 1, 'one reminder'); assert.equal(n[0].user_id, ctx.A.id); assert.equal(n[0].title, 'Your visit is tomorrow');
  assert.match(n[0].body, /We come to your address\. A test needs fasting/); assert.ok(!n[0].body.includes(fastTest.name));
  // 6 PM the day before: the visit has no phlebotomist
  mark = await lastNote();
  await tick(IST(D, '18:00'));
  n = (await notesSince(mark)).filter((x) => x.kind === 'unassigned');
  assert.equal(n.length, 1); assert.match(n[0].title, /home visits? tomorrow without a phlebotomist/); assert.equal(n[0].url, `#/admin/routes?date=${D1}`);
  // on the day, 30 minutes past the start with no sample: the lab hears once
  const start = (await import('../js/slots.js')).slotStartMinutes(settings.slots[0]);
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  mark = await lastNote();
  await tick(IST(D1, hm(start + 29)));
  assert.equal((await notesSince(mark)).filter((x) => x.dedupe === `late:${bk.id}`).length, 0, 'not yet');
  await tick(IST(D1, hm(start + 30))); await tick(IST(D1, hm(start + 45)));
  n = (await notesSince(mark)).filter((x) => x.dedupe === `late:${bk.id}`);
  assert.equal(n.length, 1); assert.equal(n[0].audience, 'admins'); assert.match(n[0].body, /no phlebotomist/);
  // 9 AM: rent due today and not paid
  const due = Number(D.slice(8, 10));
  const rc = await admin.saveRecurring({ kind: 'rent', name: `Push rent ${phones.A.slice(-4)}`, lab_id: 'falakata', amount: 5000, due_day: due });
  mark = await lastNote();
  await tick(IST(D, '09:05'));
  n = (await notesSince(mark)).filter((x) => x.kind === 'dues');
  assert.equal(n.length, 1); assert.ok(n[0].title.includes(rc.name)); assert.equal(n[0].dedupe, `dues:${D}`);
  await service.from('recurring_costs').delete().eq('id', rc.id);
  // 9 PM: the day in one line
  mark = await lastNote();
  await tick(IST(D, '21:00'));
  n = (await notesSince(mark)).filter((x) => x.kind === 'daily');
  assert.equal(n.length, 1); assert.match(n[0].title, /^Today: \d+ bookings, \d+ samples taken$/); assert.match(n[0].body, /reports to upload · ₹\d/);
  await admin.updateBooking(bk.id, { status: 'cancelled' });
});
await test('nobody but the server writes notifications or runs the schedule; each person reads only their own', async () => {
  const rawA4 = await rawClient(phones.A, 'resetA99');
  const { data: seen } = await rawA4.from('notifications').select('user_id, audience');
  assert.ok(seen.length > 0 && seen.every((x) => x.user_id === ctx.A.id), 'customer sees only own messages');
  await denied(rawA4.from('notifications').insert({ user_id: ctx.B.id, kind: 'booking', title: 'Fake' }).select(), 'customer writes a notification');
  assert.ok((await rawA4.rpc('notify', { p_user: ctx.B.id, p_audience: null, p_kind: 'booking', p_title: 'Fake', p_body: '', p_url: '#/' })).error, 'customer calls notify');
  assert.ok((await rawA4.rpc('push_tick', {})).error, 'customer runs the schedule');
  await denied(rawA4.from('push_config').select('*'), 'customer reads push_config');
  const rawAdm = await rawClient(phones.admin, 'adminX12');
  const { data: admSeen } = await rawAdm.from('notifications').select('audience').eq('audience', 'admins').limit(1);
  assert.equal(admSeen.length, 1, 'admin reads the lab’s messages');
});
await test('phone subscriptions: saved to the signed-in person; a phone that changes account moves; only your own are visible', async () => {
  const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/test-${phones.A}`, keys: { p256dh: 'BPUBKEY', auth: 'AUTHKEY' } };
  await A.savePushSubscription(sub, 'Test phone');
  await A.savePushSubscription(sub, 'Test phone'); // again: no duplicate
  let { data } = await service.from('push_subscriptions').select('*').eq('endpoint', sub.endpoint);
  assert.equal(data.length, 1); assert.equal(data[0].user_id, ctx.A.id); assert.equal(data[0].user_agent, 'Test phone');
  const rawB = await rawClient(phones.B, 'passB234');
  assert.deepEqual((await rawB.from('push_subscriptions').select('id')).data, [], 'others can’t see it');
  const B2 = newApi(); await B2.signIn({ phone: phones.B, password: 'passB234' });
  await B2.savePushSubscription(sub);
  ({ data } = await service.from('push_subscriptions').select('user_id').eq('endpoint', sub.endpoint));
  assert.equal(data[0].user_id, ctx.B.id, 'the phone now belongs to B');
  await rejects(A.savePushSubscription({ endpoint: 'http://evil', keys: { p256dh: 'x', auth: 'y' } }), /valid/);
  assert.ok((await rawAnon.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: 'x', p_auth: 'y' })).error, 'anon saves a subscription');
  await denied(rawB.from('push_subscriptions').insert({ user_id: ctx.A.id, endpoint: 'https://x/1', p256dh: 'a', auth: 'b' }).select(), 'direct insert');
  await B2.deletePushSubscription(sub.endpoint);
  assert.equal((await service.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint)).data.length, 0);
  // the switches
  const p = await A.setNotifyPrefs({ offers: true, report: false });
  assert.deepEqual(p.notify_prefs, { offers: true, report: false });
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
