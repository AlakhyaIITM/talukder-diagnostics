// Unit tests for pricing + demo backend. Run: node tests/unit.test.mjs
import assert from 'node:assert/strict';

// minimal browser shims
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };

const { priceOf, cartTotals, applyCoupon, invoiceTotals, offerIsLive } = await import('../js/pricing.js');
const { demoApi: api } = await import('../js/api/demo.js');
const { todayISO, addDays } = await import('../js/ui.js');

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; } };
const T = todayISO();

console.log('pricing');
await test('no offer → base price', () => {
  const p = priceOf({ id: 'x', type: 'test', price: 500, mrp: 800 }, []);
  assert.equal(p.final, 500); assert.equal(p.pctOff, 38);
});
await test('best automatic offer wins, expired/inactive/coupon ignored', () => {
  const offers = [
    { active: true, discount_type: 'percent', value: 10, applies_to: 'all' },
    { active: true, discount_type: 'flat', value: 120, applies_to: 'tests' },
    { active: false, discount_type: 'percent', value: 90, applies_to: 'all' },
    { active: true, discount_type: 'percent', value: 80, applies_to: 'all', end_date: addDays(T, -1) },
    { active: true, discount_type: 'percent', value: 70, applies_to: 'all', coupon_code: 'X' },
    { active: true, discount_type: 'percent', value: 50, applies_to: 'packages' },
  ];
  assert.equal(priceOf({ id: 'a', type: 'test', price: 1000 }, offers).final, 880);
  assert.equal(priceOf({ id: 'b', type: 'package', price: 1000 }, offers).final, 500);
});
await test('selected-items offer + max cap', () => {
  const o = [{ active: true, discount_type: 'percent', value: 50, applies_to: 'selected', item_ids: ['v'], max_discount: 200 }];
  assert.equal(priceOf({ id: 'v', type: 'test', price: 1000 }, o).final, 800);
  assert.equal(priceOf({ id: 'w', type: 'test', price: 1000 }, o).final, 1000);
});
await test('flat discount never makes price negative', () => {
  assert.equal(priceOf({ id: 'a', type: 'test', price: 80 }, [{ active: true, discount_type: 'flat', value: 100, applies_to: 'all' }]).final, 0);
});
await test('coupon min order / expiry', () => {
  const c = { active: true, coupon_code: 'F', discount_type: 'flat', value: 100, min_order: 500 };
  assert.equal(applyCoupon(c, 400).ok, false);
  assert.equal(applyCoupon(c, 600).discount, 100);
  assert.equal(applyCoupon({ ...c, start_date: addDays(T, 1) }, 600).ok, false);
  assert.equal(offerIsLive({ active: true, start_date: T, end_date: T }), true);
});
await test('cart totals with home charge and free-above', () => {
  const items = [{ id: 'a', type: 'test', price: 400 }, { id: 'b', type: 'test', price: 300 }];
  const s = { home_collection_fee: 100, free_home_collection_above: 999 };
  let t = cartTotals(items, [], null, s, 'home');
  assert.deepEqual([t.subtotal, t.homeCharge, t.total], [700, 100, 800]);
  t = cartTotals(items, [], null, s, 'lab'); assert.equal(t.total, 700);
  t = cartTotals([...items, { id: 'c', type: 'test', price: 300 }], [], null, s, 'home'); assert.equal(t.homeCharge, 0);
  const coupon = { active: true, coupon_code: 'P', discount_type: 'percent', value: 10 };
  t = cartTotals(items, [{ active: true, discount_type: 'flat', value: 50, applies_to: 'all' }], coupon, s, 'home');
  // 700 - 100 offer = 600, -10% = 540, +100 home = 640
  assert.deepEqual([t.offerDiscount, t.couponDiscount, t.total], [100, 60, 640]);
});
await test('home collection: 0 = always free (struck-out fee), blank = always charged', () => {
  const items = [{ id: 'a', type: 'test', price: 80 }];
  let t = cartTotals(items, [], null, { home_collection_fee: 100, free_home_collection_above: 0 }, 'home');
  assert.deepEqual([t.homeCharge, t.homeFee, t.homeWaived, t.total], [0, 100, true, 80]);
  t = cartTotals(items, [], null, { home_collection_fee: 100, free_home_collection_above: '' }, 'home');
  assert.deepEqual([t.homeCharge, t.homeWaived, t.total], [100, false, 180]);
  t = cartTotals(items, [], null, { home_collection_fee: 100, free_home_collection_above: 0 }, 'lab');
  assert.deepEqual([t.homeCharge, t.homeWaived], [0, false]);
});
await test('discounts are whole rupees (no ₹1,999.20 prices)', () => {
  assert.equal(priceOf({ id: 'p', type: 'package', price: 2499 }, [{ active: true, discount_type: 'percent', value: 20, applies_to: 'all' }]).final, 1999);
  assert.equal(priceOf({ id: 'p', type: 'test', price: 450 }, [{ active: true, discount_type: 'percent', value: 15, applies_to: 'all' }]).final, 382); // 67.5 → 68 off
});
await test('invoice extra discount (flat & percent)', () => {
  const base = { subtotal: 1000, offer_discount: 100, coupon_discount: 0, home_charge: 100 };
  assert.deepEqual(invoiceTotals({ ...base, extra_discount_type: 'flat', extra_discount_value: 150 }), { extra_discount: 150, total: 850 });
  assert.deepEqual(invoiceTotals({ ...base, extra_discount_type: 'percent', extra_discount_value: 10 }), { extra_discount: 90, total: 910 });
  assert.deepEqual(invoiceTotals(base), { extra_discount: 0, total: 1000 });
});

console.log('demo backend');
await test('seed data present', async () => {
  const items = await api.listItems();
  assert.equal(items.filter((i) => i.type === 'test').length, 399);
  assert.equal(items.filter((i) => i.type === 'package').length, 30);
  for (const pk of items.filter((i) => i.type === 'package')) assert.ok(pk.includes.every((id) => items.some((i) => i.id === id)), 'package includes unknown test');
});
await test('real catalogue: every item has a description, a price, no fake MRP; ids used by offers exist', async () => {
  const { CATALOG, OFFERS_REL } = await import('../js/seed.js');
  assert.equal(new Set(CATALOG.map((i) => i.id)).size, CATALOG.length, 'duplicate id');
  assert.equal(new Set(CATALOG.map((i) => i.name.toLowerCase())).size, CATALOG.length, 'duplicate name');
  for (const i of CATALOG) {
    assert.ok(i.description.length >= 15 && i.description.length <= 110, `description length: ${i.name}`);
    assert.ok(i.price > 0, `price: ${i.name}`);
    assert.equal(i.mrp, null, `no strike-through price without a real MRP: ${i.name}`);
    assert.ok(i.category, `category: ${i.name}`);
  }
  const byId = Object.fromEntries(CATALOG.map((i) => [i.id, i]));
  for (const o of OFFERS_REL) for (const id of o.item_ids) assert.ok(byId[id], `offer ${o.id} uses missing ${id}`);
  // spot-check prices against the lab's list
  assert.equal(byId.cbc.price, 190); assert.equal(byId.lipid.price, 715); assert.equal(byId.vitd.price, 1280);
  assert.equal(byId.thy.price, 495); assert.equal(byId['pkg-full'].price, 1549);
  // typos in the source list are fixed
  assert.ok(!CATALOG.some((i) => /Screenig|Plerual|Rifamipicin|Harmone|Troponine|Zooster|Overy|Falopian|Pheripheral/.test(i.name)));
});
await test('public offers hide secret coupons', async () => {
  const pub = await api.listOffers();
  assert.ok(!pub.some((o) => o.coupon_code === 'SENIOR15'));
  assert.equal((await api.getCoupon('senior15')).coupon_code, 'SENIOR15');
});
await test('admin-only actions blocked for guests/customers', async () => {
  await assert.rejects(api.saveItem({ name: 'x' }), /log in/);
  await api.signIn({ phone: '9876543210', password: 'demo123' });
  await assert.rejects(api.listBookings(), /Admin/);
  await assert.rejects(api.saveSettings({ lab_name: 'hack' }), /Admin/);
  const p = await api.updateProfile({ role: 'admin', name: 'Amit K' });
  assert.equal(p.role, 'customer'); assert.equal(p.name, 'Amit K');
});
await test('register → book → cancel', async () => {
  await api.signOut();
  await assert.rejects(api.signUp({ name: 'Dup', phone: '9876543210', password: 'x12345' }), /already/);
  const me = await api.signUp({ name: 'Test User', phone: '+91 91234 56789', password: 'pass123' });
  assert.equal(me.phone, '9123456789');
  const items = (await api.listItems()).slice(0, 2);
  const t = cartTotals(items, await api.listOffers(), null, await api.getSettings(), 'home');
  const b = await api.createBooking({ patient_name: 'Test User', collection_type: 'home', address: '1 Test Road', slot_date: addDays(T, 1), slot_time: '07:30 – 08:30 AM', items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, home_charge: t.homeCharge, total: t.total, status: 'completed' });
  assert.equal(b.user_id, me.id); assert.match(b.booking_no, /^TD\d+$/);
  assert.equal(b.status, 'pending', 'customer must not be able to set status');
  assert.equal((await api.listMyBookings()).length, 1);
  await api.cancelBooking(b.id);
  assert.equal((await api.getBooking(b.id)).status, 'cancelled');
  await assert.rejects(api.cancelBooking(b.id), /no longer/);
});
await test('demo mirrors server rules: price recompute, coupon, date, address', async () => {
  const base = { patient_name: 'T', collection_type: 'lab', slot_date: T, slot_time: '', items: [{ id: 'thy', price: 1, final: 0 }], total: 0 };
  const b = await api.createBooking(base);
  assert.equal(b.subtotal, 495); assert.ok(b.total > 0);
  await assert.rejects(api.createBooking({ ...base, coupon_code: 'BOGUS' }), /not valid/);
  await assert.rejects(api.createBooking({ ...base, coupon_code: 'FIRST100' }), /₹500/);
  await assert.rejects(api.createBooking({ ...base, slot_date: addDays(T, -1) }), /choose a date/);
  await assert.rejects(api.createBooking({ ...base, collection_type: 'home', address: '' }), /address/);
  await assert.rejects(api.createBooking({ ...base, items: [{ id: 'nope' }] }), /no longer available/);
  const c = await api.createBooking({ ...base, items: [{ id: 'pkg-full' }], coupon_code: 'first100' });
  assert.equal(c.coupon_code, 'FIRST100'); assert.equal(c.coupon_discount, 100);
});
await test('customer cannot read others\' bookings', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  const myId = (await api.getProfile()).id;
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const other = (await api.listBookings()).find((b) => b.user_id && b.user_id !== myId);
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  await assert.rejects(api.getBooking(other.id), /not found/);
});
await test('admin: walk-in booking → complete → invoice with discount', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 3);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const b = await api.createBooking({ patient_name: 'Walk In', phone: '9000000001', collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total });
  assert.equal(b.source, 'walkin'); assert.equal(b.user_id, null);
  await api.updateBooking(b.id, { status: 'completed' });
  const inv = await api.createInvoice(b.id, { extra_discount_type: 'flat', extra_discount_value: 50, discount_note: 'Staff', payment_status: 'paid', payment_mode: 'UPI' });
  assert.equal(inv.total, t.total - 50); assert.match(inv.invoice_no, /^INV-\d{4}-\d{4}$/);
  await assert.rejects(api.createInvoice(b.id, {}), /already/);
  const upd = await api.updateInvoice(inv.id, { extra_discount_type: 'percent', extra_discount_value: 10 });
  assert.equal(upd.total, t.total - Math.round(t.total * 0.1));
});
await test('slot counts only count home, non-cancelled', async () => {
  const counts = await api.slotCounts(T);
  const all = (await api.listBookings()).filter((b) => b.slot_date === T && b.collection_type === 'home' && b.status !== 'cancelled');
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), all.length);
});
await test('seeded completed bookings have invoices + sample report', async () => {
  const done = (await api.listBookings()).filter((b) => b.status === 'completed' && b.source !== 'walkin' || b.status === 'completed');
  assert.ok(done.length > 10);
  assert.ok(done.filter((b) => b.report_path === 'demo:sample').every((b) => b.invoice_id));
  const url = await api.reportUrl(done.find((b) => b.report_path === 'demo:sample'));
  assert.ok(url.startsWith('blob:'));
});

console.log('slots & checkout helpers');
const { slotStartMinutes, slotIsPast } = await import('../js/slots.js');
await test('slot labels are read as start times', () => {
  assert.equal(slotStartMinutes('06:30 – 07:30 AM'), 6 * 60 + 30);
  assert.equal(slotStartMinutes('11:30 AM – 12:30 PM'), 11 * 60 + 30);
  assert.equal(slotStartMinutes('04:00 – 05:00 PM'), 16 * 60);
  assert.equal(slotStartMinutes('11:00 – 12:00 PM'), 11 * 60);
  assert.equal(slotStartMinutes('12:00 – 01:00 PM'), 12 * 60);
  assert.equal(slotStartMinutes('Anytime'), null);
});
await test('past slots today cannot be booked; future days always can', () => {
  const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
  assert.equal(slotIsPast(T, '06:30 – 07:30 AM', at(6, 10)), true, 'starts within 30 min');
  assert.equal(slotIsPast(T, '07:30 – 08:30 AM', at(6, 10)), false);
  assert.equal(slotIsPast(T, '04:00 – 05:00 PM', at(17, 0)), true);
  assert.equal(slotIsPast(addDays(T, 1), '06:30 – 07:30 AM', at(23, 0)), false);
  assert.equal(slotIsPast(addDays(T, -1), '04:00 – 05:00 PM', at(1, 0)), true);
});
await test('saveFamily returns the saved row (checkout links the booking to it)', async () => {
  await api.signIn({ phone: '9876543210', password: 'demo123' });
  const row = await api.saveFamily({ name: 'Test Cousin', relation: 'Other', gender: 'F', age: 30 });
  assert.ok(row.id); assert.equal(row.name, 'Test Cousin');
  const upd = await api.saveFamily({ ...row, age: 31 });
  assert.equal(upd.id, row.id); assert.equal(upd.age, 31);
  await api.deleteFamily(row.id); await api.signOut();
});

await test('no slot limit by default; the optional limit works when set', async () => {
  await api.signIn({ phone: '9876543210', password: 'demo123' });
  const day = addDays(T, 3), slot = (await api.getSettings()).slots[0];
  const mk = () => api.createBooking({ patient_name: 'X', phone: '9876543210', collection_type: 'home', address: '1 Road, Kolkata', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] });
  for (let i = 0; i < 6; i++) await mk();
  await api.signOut(); await api.signIn({ phone: '9999999999', password: 'admin123' });
  await api.saveSettings({ slot_capacity: 2 }); await api.signOut();
  await api.signIn({ phone: '9876543210', password: 'demo123' });
  await assert.rejects(mk(), /slot is full/);
  await api.signOut(); await api.signIn({ phone: '9999999999', password: 'admin123' });
  await api.saveSettings({ slot_capacity: 0 }); await api.signOut();
});
await test('fasting is read from the preparation note, including negatives', async () => {
  const { needsFasting } = await import('../js/items.js');
  const f = (preparation) => needsFasting({ preparation });
  for (const yes of ['Fasting 10–12 hours (water allowed)', '8 hours fasting required', 'Overnight fast']) assert.equal(f(yes), true, yes);
  for (const no of ['No fasting needed', 'Fasting not required', 'Non-fasting sample', 'No special preparation', 'Without fasting', '', undefined]) assert.equal(f(no), false, String(no));
  const { CATALOG } = await import('../js/seed.js');
  // HbA1c says "No fasting needed" and was wrongly tagged "Fasting" by the old word match
  assert.equal(needsFasting(CATALOG.find((i) => i.id === 'hba1c')), false);
  assert.equal(needsFasting(CATALOG.find((i) => i.id === 'fbs')), true);
});
await test('age from date of birth (birthday not yet reached this year)', async () => {
  const { ageFromDob } = await import('../js/people.js');
  const now = new Date(2026, 11, 22);
  assert.equal(ageFromDob('1990-12-22', now), 36);
  assert.equal(ageFromDob('1990-12-23', now), 35);
  assert.equal(ageFromDob('', now), '');
  assert.equal(ageFromDob('garbage', now), '');
});

await test('live lists page past the 1000-row server cap', async () => {
  const { fetchAll } = await import('../js/api/supabase.js');
  const all = Array.from({ length: 2345 }, (_, i) => ({ id: i }));
  const calls = [];
  const build = () => ({ range: async (a, b) => { calls.push([a, b]); return { data: all.slice(a, Math.min(b + 1, a + 1000)), error: null }; } });
  const rows = await fetchAll(build);
  assert.equal(rows.length, 2345);
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]]);
  const exact = await fetchAll(() => ({ range: async (a) => ({ data: a < 1000 ? all.slice(0, 1000) : [], error: null }) }));
  assert.equal(exact.length, 1000);
  await assert.rejects(fetchAll(() => ({ range: async () => ({ data: null, error: { message: 'boom' } }) })), /boom/);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
