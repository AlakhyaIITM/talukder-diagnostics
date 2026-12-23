// Unit tests for pricing + demo backend. Run: node tests/unit.test.mjs
import assert from 'node:assert/strict';

// minimal browser shims
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };

const { priceOf, cartTotals, applyCoupon, invoiceTotals, invoiceLines, offerIsLive } = await import('../js/pricing.js');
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
await test('invoice keeps its own lines: edited prices and an added test leave the booking alone', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const catalog = await api.listItems();
  const [cbc, lipid] = ['cbc', 'lipid'].map((id) => catalog.find((i) => i.id === id));
  const b = await api.createBooking({ patient_name: 'Bill Me', phone: '9000000002', collection_type: 'home', address: '1 Road', slot_date: T, slot_time: '', items: [{ id: cbc.id, name: cbc.name, price: cbc.price, final: cbc.price }], home_charge: 0 });
  const inv = await api.createInvoice(b.id, {
    items: [{ id: cbc.id, name: cbc.name, price: cbc.price, final: 150 }, { id: lipid.id, name: lipid.name, price: lipid.price, final: lipid.price }],
    home_charge: 50, extra_discount_type: 'percent', extra_discount_value: 10, discount_note: 'Senior', payment_status: 'unpaid',
  });
  assert.equal(inv.subtotal, cbc.price + lipid.price);
  assert.equal(inv.offer_discount, cbc.price - 150);
  const before = 150 + lipid.price;
  assert.equal(inv.extra_discount, Math.round(before * 0.1));
  assert.equal(inv.total, before - Math.round(before * 0.1) + 50);
  const after = await api.getBooking(b.id);
  assert.equal(after.items.length, 1, 'booking lines unchanged'); assert.equal(after.total, b.total);
  assert.equal(after.invoice_id, inv.id);
  // editing lines later recomputes
  const up = await api.updateInvoice(inv.id, { items: [{ id: cbc.id, name: cbc.name, price: cbc.price, final: cbc.price }] });
  assert.equal(up.subtotal, cbc.price); assert.equal(up.offer_discount, 0);
  // paid invoices can't be deleted; unpaid ones can, and the booking can be billed again
  await api.updateInvoice(inv.id, { payment_status: 'paid', payment_mode: 'Cash' });
  await assert.rejects(api.deleteInvoice(inv.id), /paid/);
  await api.updateInvoice(inv.id, { payment_status: 'unpaid', payment_mode: '' });
  await api.deleteInvoice(inv.id);
  assert.equal((await api.getBooking(b.id)).invoice_id, null);
  const again = await api.createInvoice(b.id, {});
  assert.notEqual(again.invoice_no, inv.invoice_no, 'invoice numbers are never reused');
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  await assert.rejects(api.deleteInvoice(again.id));
  await api.signIn({ phone: '9999999999', password: 'admin123' });
});
await test('render() joins arrays without commas and escapes plain strings in them', async () => {
  const { render, html } = await import('../js/ui.js');
  const el = { innerHTML: '' };
  render(el, ['<b>', html`<i>a</i>`, html`<i>b</i>`]);
  assert.equal(el.innerHTML, '&lt;b&gt;<i>a</i><i>b</i>');
});
await test('invoice maths: lines, totals never negative', () => {
  const { items, subtotal, offer_discount } = invoiceLines([{ name: 'A', price: 100, final: 120 }, { name: 'B', price: 200, final: -5 }]);
  assert.equal(items[0].price, 120, 'charged above list raises the list price');
  assert.equal(items[1].final, 0);
  assert.equal(subtotal, 320); assert.equal(offer_discount, 200);
  assert.equal(invoiceTotals({ subtotal: 100, offer_discount: 0, coupon_discount: 500, home_charge: 0 }).total, 0);
});
await test('amount in words (Indian numbering)', async () => {
  const { rupeesInWords, numberInWords } = await import('../js/invoice.js');
  assert.equal(numberInWords(0), 'Zero');
  assert.equal(rupeesInWords(15), 'Rupees Fifteen Only');
  assert.equal(rupeesInWords(1549), 'Rupees One Thousand Five Hundred Forty Nine Only');
  assert.equal(rupeesInWords(100000), 'Rupees One Lakh Only');
  assert.equal(rupeesInWords(1234567), 'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only');
  assert.equal(rupeesInWords(25000000), 'Rupees Two Crore Fifty Lakh Only');
  assert.equal(rupeesInWords(12.5), 'Rupees Twelve and Fifty Paise Only');
});
await test('invoice periods and WhatsApp text', async () => {
  const { periodRange, invoiceMessage } = await import('../js/invoice.js');
  assert.deepEqual(periodRange('month', '2026-12-23'), ['2026-12-01', '2026-12-23']);
  assert.deepEqual(periodRange('last', '2027-01-05'), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(periodRange('last', '2028-03-10'), ['2028-02-01', '2028-02-29']);
  assert.deepEqual(periodRange('30', '2026-12-23'), ['2026-11-24', '2026-12-23']);
  assert.deepEqual(periodRange('all', '2026-12-23'), [null, null]);
  const { labDay } = await import('../js/invoice.js');
  assert.equal(labDay('2026-11-30T19:00:00Z'), '2026-12-01', '00:30 in India on 1 Dec is December');
  assert.equal(labDay('2026-12-01T18:00:00Z'), '2026-12-01');
  const msg = invoiceMessage({ patient_name: 'Asha', invoice_no: 'INV-2612-0001', created_at: '2026-12-23T05:00:00Z', items: [{ name: 'CBC', final: 190 }],
    offer_discount: 0, coupon_discount: 0, extra_discount: 20, home_charge: 0, total: 170, payment_status: 'paid', payment_mode: 'UPI' }, { lab_name: 'Lab' }, 'https://x/#/invoice/1');
  assert.match(msg, /INV-2612-0001/); assert.match(msg, /Discount: −₹20/); assert.match(msg, /paid by UPI/); assert.match(msg, /#\/invoice\/1/);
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
  const mk = () => api.createBooking({ patient_name: 'X', phone: '9876543210', collection_type: 'home', address: '1 Road, Falakata', slot_date: day, slot_time: slot, items: [{ id: 'cbc' }] });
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

console.log('labs & collectors');
await test('labs: settings list, old single-address fallback, Maps links', async () => {
  const { labsOf, placeOf, mapsDirections, labName } = await import('../js/labs.js');
  const s = await api.getSettings();
  assert.deepEqual(labsOf(s).map((l) => l.id), ['falakata', 'jateswar']);
  assert.equal(labName(s, 'jateswar'), 'Jateswar lab');
  const old = labsOf({ lab_name: 'X', address: '1 Main Rd', timings: '9-5' });
  assert.equal(old.length, 1); assert.equal(old[0].map_query, '1 Main Rd');
  assert.equal(placeOf({ address: 'Ward 3', lat: 26.5, lng: 89.2 }), '26.5,89.2');
  assert.equal(placeOf({ address: 'Ward 3', lat: null, lng: null }), 'Ward 3');
  assert.match(mapsDirections('A & B'), /destination=A%20%26%20B&travelmode=driving$/);
});
await test('route links: 9 stops between start and end, long routes continue where the last link ended', async () => {
  const { routeLinks } = await import('../js/labs.js');
  assert.deepEqual(routeLinks('Lab', []), []);
  const one = routeLinks('Lab', ['P1']);
  assert.equal(one.length, 1); assert.ok(!one[0].url.includes('waypoints')); assert.match(one[0].url, /origin=Lab&destination=P1/);
  const stops = Array.from({ length: 23 }, (_, i) => `P${i + 1}`);
  const links = routeLinks('Lab', stops);
  assert.deepEqual(links.map((l) => [l.from, l.to]), [[1, 10], [11, 20], [21, 23]]);
  assert.match(links[0].url, /origin=Lab&destination=P10&waypoints=P1%7CP2%7CP3%7CP4%7CP5%7CP6%7CP7%7CP8%7CP9&/);
  assert.match(links[1].url, /origin=P10&destination=P20/);
  assert.match(links[2].url, /origin=P20&destination=P23&waypoints=P21%7CP22&/);
});
await test('demo seed: collectors per lab, today\'s home visits are routed', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const cols = await api.listCollectors();
  assert.deepEqual(cols.map((c) => c.lab_id).sort(), ['falakata', 'jateswar']);
  const all = await api.listBookings();
  assert.ok(all.filter((b) => b.source === 'online').every((b) => ['falakata', 'jateswar'].includes(b.lab_id)));
  const routed = all.filter((b) => b.collector_id && b.slot_date === T);
  assert.ok(routed.length >= 1);
  for (const b of routed) assert.equal(b.lab_id, cols.find((c) => c.id === b.collector_id).lab_id);
  assert.ok((await api.listCustomers()).some((c) => c.role === 'collector'));
});
await test('customers: lab must be one of ours, collector fields are ignored', async () => {
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  const it = (await api.listItems()).find((i) => i.active);
  const base = { patient_name: 'Lab Test', phone: '9123456789', collection_type: 'lab', slot_date: T, slot_time: '07:00 – 08:00 AM', items: [{ id: it.id, name: it.name, price: 1, final: 1 }], subtotal: 1, total: 1 };
  await assert.rejects(api.createBooking({ ...base, lab_id: 'kolkata' }), /choose one of our labs/);
  const b = await api.createBooking({ ...base, lab_id: '', collector_id: 'x', route_order: 1, amount_collected: 5, collected_mode: 'Cash' });
  assert.equal(b.lab_id, 'falakata');
  assert.equal(b.collector_id, null); assert.equal(b.amount_collected, null); assert.equal(b.collected_mode, '');
  const j = await api.createBooking({ ...base, lab_id: 'jateswar', lat: 26.6, lng: 89.3 });
  assert.equal(j.lab_id, 'jateswar');
  await assert.rejects(api.createBooking({ ...base, lat: 26.6 }), /location/);
  await assert.rejects(api.setRoute([b.id], null), /Admin access only/);
  await assert.rejects(api.markCollected(b.id, {}), /Collectors only/);
  const p = await api.updateProfile({ lab_id: 'jateswar', role: 'admin' });
  assert.equal(p.role, 'customer'); assert.ok(!p.lab_id);
});
await test('collector: role, route order, sees only own stops, marks collected once', async () => {
  const admin = await api.signIn({ phone: '9999999999', password: 'admin123' });
  const cust = (await api.listCustomers()).find((c) => c.phone === '9123456789');
  await assert.rejects(api.setRole(cust.id, 'admin'), /customer or collector/);
  await assert.rejects(api.setRole(admin.id, 'customer'), /admin accounts/);
  await api.setRole(cust.id, 'collector', 'jateswar');
  const it = (await api.listItems()).find((i) => i.active);
  const mk = (n) => api.createBooking({ patient_name: `Stop ${n}`, phone: '9000000100', collection_type: 'home', address: `House ${n}, Jateswar`, lab_id: 'jateswar', slot_date: T, slot_time: '07:00 – 08:00 AM', items: [{ id: it.id, name: it.name, price: 100, final: 100 }], subtotal: 100, total: 100, status: 'confirmed' });
  const [a, b, c] = [await mk(1), await mk(2), await mk(3)];
  await assert.rejects(api.setRoute([a.id], admin.id), /not a collector/);
  await api.setRoute([c.id, a.id, b.id], cust.id);
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  let mine = (await api.listMyStops(T)).filter((x) => x.patient_name.startsWith('Stop '));
  assert.deepEqual(mine.map((x) => x.patient_name), ['Stop 3', 'Stop 1', 'Stop 2']);
  assert.ok((await api.listMyStops(T)).every((x) => x.collector_id === cust.id));
  assert.equal((await api.getBooking(a.id)).id, a.id); // assigned stop opens
  await assert.rejects(api.markCollected(a.id, { amount: -5, mode: 'Cash' }), /negative/);
  await api.markCollected(a.id, { amount: 100, mode: 'UPI' });
  await assert.rejects(api.markCollected(a.id, { amount: 100, mode: 'UPI' }), /can’t be marked collected/);
  await assert.rejects(api.updateBooking(b.id, { status: 'completed' }), /Admin access only/);
  await assert.rejects(api.listBookings(), /Admin access only/);
  mine = await api.listMyStops(T);
  const got = mine.find((x) => x.id === a.id);
  assert.equal(got.status, 'sample_collected'); assert.equal(got.amount_collected, 100); assert.equal(got.collected_mode, 'UPI'); assert.ok(got.collected_at);
  // back to customer: open stops are unassigned, done ones keep their history
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  await api.setRole(cust.id, 'customer');
  const after = await api.listBookings();
  assert.equal(after.find((x) => x.id === b.id).collector_id, null);
  assert.equal(after.find((x) => x.id === a.id).collector_id, cust.id);
  await api.signIn({ phone: '9123456789', password: 'pass123' });
  await assert.rejects(api.markCollected(c.id, {}), /Collectors only/);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
