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
  await assert.rejects(api.signUp({ name: 'Short', phone: '9876500077', password: 'seven77' }), /at least 8/);
  const me = await api.signUp({ name: 'Test User', phone: '+91 91234 56789', password: 'pass1234' });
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
await test('legal: who counts as a child, what the admin still has to fill in, and the data download', async () => {
  const { isChild, legalMissing, officerOf, dataAsText } = await import('../js/legal.js');
  assert.deepEqual([0, 17, '17', 18, '', null, undefined].map(isChild), [true, true, true, false, false, false, false]);
  assert.equal(legalMissing({}).length, 3); assert.equal(legalMissing({ legal_name: 'A', grievance_name: 'B', email: 'c@d.in' }).length, 0);
  assert.equal(officerOf({ phone: '9876543210', email: 'lab@x.in' }).phone, '9876543210');
  const t = dataAsText({ profile: { id: 'secret-id', name: 'Asha', role: 'customer' }, bookings: [{ booking_no: 'TD1', items: [{ name: 'CBC', final: 300 }] }] });
  assert.match(t, /name: Asha/); assert.match(t, /items: CBC 300/); assert.ok(!t.includes('secret-id'));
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
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  const myId = (await api.getProfile()).id;
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const other = (await api.listBookings()).find((b) => b.user_id && b.user_id !== myId);
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.getBooking(other.id), /not found/);
});
await test('admin: walk-in booking → complete → invoice with discount', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 3);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const b = await api.createBooking({ patient_name: 'Walk In', phone: '9000000001', collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total });
  assert.equal(b.source, 'walkin'); assert.equal(b.user_id, null);
  await assert.rejects(api.updateBooking(b.id, { status: 'completed' }), /Create the invoice/, 'no completing without an invoice');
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
  // an invoice without payments can be deleted and the booking billed again
  await api.deleteInvoice(inv.id);
  assert.equal((await api.getBooking(b.id)).invoice_id, null);
  const again = await api.createInvoice(b.id, {});
  assert.notEqual(again.invoice_no, inv.invoice_no, 'invoice numbers are never reused');
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.deleteInvoice(again.id));
  await api.signIn({ phone: '9999999999', password: 'admin123' });
});
await test('part payments: advance at the blood draw, balance at report pickup', async () => {
  const { syncPayments, paidOf, dueOf } = await import('../js/pricing.js');
  const { paymentNote } = await import('../js/invoice.js');
  const inv = { total: 1200, payments: [] };
  syncPayments(inv, '2026-12-23');
  assert.equal(inv.payment_status, 'unpaid'); assert.equal(dueOf(inv), 1200);
  assert.equal(paymentNote(inv, 500), 'Advance at blood draw');
  assert.equal(paymentNote(inv, 1200), '', 'paying everything at once needs no note');
  inv.payments.push({ amount: 500, mode: 'Cash', paid_on: '2026-12-20', note: 'Advance at blood draw' });
  syncPayments(inv, '2026-12-23');
  assert.equal(inv.payment_status, 'partial'); assert.equal(paidOf(inv), 500); assert.equal(dueOf(inv), 700);
  assert.equal(paymentNote(inv, 700), 'Balance at report pickup');
  assert.equal(paymentNote(inv, 300), 'Part payment');
  inv.payments.push({ amount: 700, mode: 'UPI', paid_on: '2026-12-23', note: '' });
  syncPayments(inv, '2026-12-23');
  assert.equal(inv.payment_status, 'paid'); assert.equal(inv.payment_mode, 'UPI'); assert.equal(dueOf(inv), 0);
  assert.throws(() => syncPayments({ total: 100, payments: [{ amount: 150, mode: 'Cash', paid_on: '2026-12-23' }] }, '2026-12-23'), /more than the bill/);
  assert.throws(() => syncPayments({ total: 100, payments: [{ amount: 50, mode: 'Cash', paid_on: '2026-12-24' }] }, '2026-12-23'), /future/);
  assert.throws(() => syncPayments({ total: 100, payments: [{ amount: 0, mode: 'Cash', paid_on: '2026-12-23' }] }, '2026-12-23'), /more than ₹0/);
  assert.throws(() => syncPayments({ total: 100, payments: [{ amount: 10, mode: '', paid_on: '2026-12-23' }] }, '2026-12-23'), /How was it paid/);
  assert.equal(syncPayments({ total: 0, payments: [] }).payment_status, 'paid', 'a free bill counts as paid');
  assert.equal(paidOf({ total: 300, payment_status: 'paid' }), 300, 'older invoices without amount_paid');

  // demo backend: two payments, overpaying refused, status derived, the customer can't add payments
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const b = (await api.listBookings()).find((x) => x.status === 'completed' && !x.invoice_id) || (await api.listBookings()).find((x) => x.status !== 'cancelled' && !x.invoice_id);
  const created = await api.createInvoice(b.id, { payments: [{ amount: 100, mode: 'Cash', paid_on: T, note: 'Advance at blood draw' }] });
  assert.equal(created.payment_status, created.total > 100 ? 'partial' : 'paid');
  await assert.rejects(api.addPayment(created.id, { amount: dueOf(created) + 1, mode: 'UPI' }), /more than the bill/);
  const after = await api.addPayment(created.id, { amount: dueOf(created), mode: 'UPI', note: 'Balance at report pickup' });
  assert.equal(after.payment_status, 'paid'); assert.equal(after.payments.length, 2); assert.equal(after.amount_paid, Number(after.total));
  const forged = await api.updateInvoice(created.id, { payment_status: 'unpaid', amount_paid: 0 });
  assert.equal(forged.payment_status, 'paid', 'status is always derived from the payments');
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.addPayment(created.id, { amount: 1, mode: 'Cash' }));
  await api.signIn({ phone: '9999999999', password: 'admin123' });
});
await test('no report until the bill is fully paid', async () => {
  const { reportBlock } = await import('../js/invoice.js');
  assert.match(reportBlock(null), /Create the invoice/);
  assert.match(reportBlock({ total: 800, amount_paid: 300, payment_status: 'partial' }), /balance of ₹500/);
  assert.equal(reportBlock({ total: 800, amount_paid: 800, payment_status: 'paid' }), '');
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const b = (await api.listBookings()).find((x) => x.status !== 'cancelled' && !x.invoice_id && !x.report_path);
  const file = new Blob(['%PDF'], { type: 'application/pdf' }); file.name = 'r.pdf';
  await assert.rejects(api.uploadReport(b, file), /Create the invoice/);
  const inv = await api.createInvoice(b.id, { payments: [{ amount: 1, mode: 'Cash', paid_on: T, note: '' }] });
  if (inv.total > 1) await assert.rejects(api.uploadReport(b, file), /Collect the balance/);
});
await test('a booking is completed only by uploading its report, after full payment', async () => {
  globalThis.FileReader ??= class { readAsDataURL(b) { b.arrayBuffer().then((buf) => { this.result = `data:${b.type};base64,${Buffer.from(buf).toString('base64')}`; this.onload(); }); } };
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 1);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const base = { patient_name: 'Done Check', phone: '9000000002', collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total };
  await assert.rejects(api.createBooking({ ...base, status: 'completed' }), /uploading its report/);
  const b = await api.createBooking({ ...base, status: 'sample_collected' });
  const inv = await api.createInvoice(b.id, { payments: [{ amount: 1, mode: 'Cash', paid_on: T, note: '' }] });
  if (inv.total > 1) await assert.rejects(api.updateBooking(b.id, { status: 'completed' }), /Collect the balance/, 'an advance is not enough');
  await api.addPayment(inv.id, { amount: inv.total - 1, mode: 'UPI' });
  await assert.rejects(api.updateBooking(b.id, { status: 'completed' }), /Upload the report/);
  const file = new Blob(['%PDF'], { type: 'application/pdf' }); file.name = 'r.pdf';
  const done = await api.uploadReport(b, file, { status: 'completed' });
  assert.equal(done.status, 'completed'); assert.ok(done.report_path);
  // undo and complete again is fine: report and payment are there
  await api.updateBooking(b.id, { status: 'sample_collected' });
  assert.equal((await api.updateBooking(b.id, { status: 'completed' })).status, 'completed');
});
await test('customer ghosted: closed unpaid, balance written off, number blacklisted; reopen undoes it', async () => {
  const { dueOf, unpaidOf, writtenOffOf } = await import('../js/pricing.js');
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 2);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const me = (await api.listCustomers()).find((c) => c.phone === '9123456789');
  const b = await api.createBooking({ patient_name: 'Ghost Patient', phone: '9123456789', user_id: me.id, collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total, status: 'confirmed' });
  await assert.rejects(api.ghostBooking(b.id), /sample was collected/);
  await api.updateBooking(b.id, { status: 'sample_collected' });
  const inv = await api.createInvoice(b.id, { payments: [{ amount: 100, mode: 'Cash', paid_on: T, note: 'Advance at blood draw' }] });
  const g = await api.ghostBooking(b.id, { blacklist: true, reason: 'Not answering' });
  assert.equal(g.status, 'ghosted'); assert.match(g.admin_notes, /Ghosted .*unpaid – Not answering/);
  const winv = await api.getInvoice(inv.id);
  assert.equal(winv.written_off, true); assert.equal(dueOf(winv), 0, 'no longer a balance due');
  assert.equal(unpaidOf(winv), inv.total - 100); assert.equal(writtenOffOf(winv), inv.total - 100); assert.equal(winv.amount_paid, 100, 'the advance is kept');
  const bl = await api.listBlacklist();
  assert.ok(bl.some((x) => x.phone === '9123456789' && x.amount_due === inv.total - 100));
  await assert.rejects(api.uploadReport(g, new Blob(['%PDF'])), /Closed as unpaid/);
  // the blacklisted customer can't book online; admins still can
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.createBooking({ patient_name: 'Again', phone: '9123456789', collection_type: 'lab', slot_date: T, slot_time: '07:30 – 08:30 AM', items: t.lines }), /Please call the lab/);
  await assert.rejects(api.ghostBooking(b.id), /Admin access only/);
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  // they came back: reopen → balance due again, off the blacklist
  const r = await api.reopenBooking(b.id, { unblacklist: true });
  assert.equal(r.status, 'sample_collected');
  assert.equal(dueOf(await api.getInvoice(inv.id)), inv.total - 100);
  assert.ok(!(await api.listBlacklist()).some((x) => x.phone === '9123456789'));
  await api.addPayment(inv.id, { amount: inv.total - 100, mode: 'UPI' });
  await assert.rejects(api.ghostBooking(b.id), /fully paid/);
});
await test('stage: every booking has one next step, from new to report sent', async () => {
  const { stageOf, billOf, collectorPayment } = await import('../js/stage.js');
  const bk = (o = {}) => ({ status: 'pending', slot_date: T, total: 1000, items: [{ id: 'cbc', name: 'CBC', price: 1000, final: 1000 }], ...o });
  const inv = (paid, total = 1000, o = {}) => ({ total, payments: paid ? [{ amount: paid }] : [], amount_paid: paid, payment_status: paid >= total ? 'paid' : paid ? 'partial' : 'unpaid', ...o });
  assert.equal(stageOf(bk()).key, 'confirm');
  assert.equal(stageOf(bk({ slot_date: addDays(T, -1) })).late, true, 'a visit day that passed is late');
  assert.equal(stageOf(bk({ status: 'confirmed' })).key, 'collect');
  // after the draw: prescription only → set the tests; then payment; then upload
  assert.equal(stageOf(bk({ status: 'sample_collected', items: [], total: 0 })).key, 'set_tests');
  const due = stageOf(bk({ status: 'sample_collected' }));
  assert.equal(due.key, 'pay'); assert.equal(due.due, 1000); assert.match(due.label, /Take ₹1,000/);
  assert.equal(stageOf(bk({ status: 'sample_collected' }), inv(400)).due, 600, 'an advance counts');
  assert.equal(stageOf(bk({ status: 'sample_collected' }), inv(1000)).key, 'upload');
  // money the collector took at the visit counts before there is a bill, and becomes its first payment
  const col = bk({ status: 'sample_collected', amount_collected: 1000, collected_mode: 'Cash', collected_at: `${T}T05:00:00Z` });
  assert.equal(stageOf(col).key, 'upload'); assert.equal(billOf(col).paid, 1000);
  assert.deepEqual(collectorPayment(col, 1000).map((p) => [p.amount, p.mode]), [[1000, 'Cash']]);
  assert.equal(billOf(bk({ status: 'sample_collected', amount_collected: 500, collected_mode: 'Not paid' })).paid, 0, '"Not paid" is not money');
  assert.equal(collectorPayment({ ...col, amount_collected: 5000 }, 1000)[0].amount, 1000, 'never more than the bill');
  // report uploaded → send once; old reports count as sent
  const done = bk({ status: 'completed', report_path: 'x', report_uploaded_at: new Date().toISOString() });
  assert.equal(stageOf(done, inv(1000)).key, 'send');
  assert.equal(stageOf({ ...done, report_sent_at: new Date().toISOString() }, inv(1000)).key, 'done');
  assert.equal(stageOf({ ...done, report_uploaded_at: `${addDays(T, -30)}T10:00:00Z` }, inv(1000)).key, 'done');
  for (const st of ['cancelled', 'no_show', 'ghosted']) assert.equal(stageOf(bk({ status: st })).key, 'closed');
});
await test('payments are final: a recorded payment cannot be removed or changed; a paid invoice cannot be deleted', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 1);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const b = await api.createBooking({ patient_name: 'Paid Once', phone: '9123450009', collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total, status: 'confirmed' });
  const inv = await api.createInvoice(b.id, {});
  const p1 = await api.addPayment(inv.id, { amount: 50, mode: 'Cash', note: 'Advance' });
  await assert.rejects(api.updateInvoice(inv.id, { payments: [] }), /Payments are final/);
  await assert.rejects(api.updateInvoice(inv.id, { payments: [{ ...p1.payments[0], amount: 40 }] }), /Payments are final/);
  await assert.rejects(api.deleteInvoice(inv.id), /Payments are final/);
  const more = await api.updateInvoice(inv.id, { payments: [...p1.payments, { amount: 20, mode: 'UPI', paid_on: T, note: '' }] });
  assert.equal(more.amount_paid, 70, 'adding a payment still works');
});
await test('no-show: closes a booking before the visit; an advance is always kept; reopen goes back to confirmed', async () => {
  const { dueOf, writtenOffOf } = await import('../js/pricing.js');
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const items = (await api.listItems()).slice(0, 1);
  const t = cartTotals(items, [], null, await api.getSettings(), 'lab');
  const mk = () => api.createBooking({ patient_name: 'Missed Visit', phone: '9123450001', collection_type: 'lab', slot_date: T, slot_time: '', items: t.lines, subtotal: t.subtotal, offer_discount: 0, home_charge: 0, total: t.total, status: 'confirmed' });
  // advance kept as a no-show charge
  const b = await mk();
  const inv = await api.createInvoice(b.id, { payments: [{ amount: 150, mode: 'UPI', paid_on: T, note: 'Advance' }] });
  const n = await api.noShowBooking(b.id, { reason: 'Door locked' });
  assert.equal(n.status, 'no_show'); assert.match(n.admin_notes, /No-show .*advance ₹150 kept – Door locked/);
  let w = await api.getInvoice(inv.id);
  assert.equal(w.amount_paid, 150); assert.equal(w.written_off, true); assert.equal(dueOf(w), 0);
  assert.ok(!(await api.listBlacklist()).some((x) => x.phone === '9123450001'), 'not blacklisted unless asked');
  await assert.rejects(api.noShowBooking(b.id), /still waiting for its visit/);
  await assert.rejects(api.uploadReport(n, new Blob(['%PDF'])));
  const r = await api.reopenBooking(b.id, { unblacklist: true });
  assert.equal(r.status, 'confirmed'); assert.equal((await api.getInvoice(inv.id)).written_off, false);
  // no refunds: the advance stays even if a refund is asked for; number blacklisted with nothing owed
  const b2 = await mk();
  const inv2 = await api.createInvoice(b2.id, { payments: [{ amount: 200, mode: 'Cash', paid_on: T, note: 'Advance' }] });
  const n2 = await api.noShowBooking(b2.id, { refund: true, blacklist: true });
  assert.match(n2.admin_notes, /advance ₹200 kept/);
  w = await api.getInvoice(inv2.id);
  assert.equal(w.amount_paid, 200); assert.equal(writtenOffOf(w), w.total - 200);
  assert.ok((await api.listBlacklist()).some((x) => x.phone === '9123450001' && Number(x.amount_due) === 0));
  // no invoice at all; a collected sample can't be a no-show
  const b3 = await mk();
  assert.match((await api.noShowBooking(b3.id)).admin_notes, /no advance/);
  const b4 = await mk(); await api.updateBooking(b4.id, { status: 'sample_collected' });
  await assert.rejects(api.noShowBooking(b4.id), /still waiting for its visit/);
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.noShowBooking(b4.id), /Admin access only/);
});
await test('a customer can attach a prescription to their own booking only', async () => {
  globalThis.FileReader ??= class { readAsDataURL(b) { b.arrayBuffer().then((buf) => { this.result = `data:${b.type};base64,${Buffer.from(buf).toString('base64')}`; this.onload(); }); } };
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  const mine = (await api.listMyBookings()).find((x) => x.status !== 'cancelled');
  const file = new Blob(['rx'], { type: 'image/png' }); file.name = 'rx.png';
  const path = await api.uploadPrescription(file, mine);
  const saved = await api.attachPrescription(mine.id, path);
  assert.equal(saved.prescription_path, path);
  await assert.rejects(api.attachPrescription(mine.id, 'someone-else/x.png'), /again/);
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const other = (await api.listBookings()).find((x) => x.user_id && x.user_id !== mine.user_id && x.status !== 'cancelled');
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.attachPrescription(other.id, path), /not found/);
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
  assert.match(msg, /INV-2612-0001/); assert.match(msg, /Discount: −₹20/); assert.match(msg, /Paid by UPI/);
  const part = invoiceMessage({ patient_name: 'Asha', invoice_no: 'X', created_at: '2026-12-23T05:00:00Z', items: [], total: 1000, amount_paid: 400, payment_status: 'partial', payments: [{ amount: 400 }] }, { lab_name: 'Lab' });
  assert.match(part, /Paid ₹400 · balance ₹600/); assert.match(msg, /#\/invoice\/1/);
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
await test('labs: open now / closed, read from the daily timings in India time', async () => {
  const { openState, labsOpenState } = await import('../js/labs.js');
  const at = (hhmm) => new Date(`2026-12-24T${hhmm}:00+05:30`);
  const lab = { timings: 'Open every day: 7:00 AM – 9:00 PM' };
  assert.equal(openState(lab, at('06:59')).label, 'Closed · opens 7 AM');
  assert.equal(openState(lab, at('07:00')).label, 'Open now · till 9 PM');
  assert.equal(openState(lab, at('20:59')).open, true);
  assert.equal(openState(lab, at('21:00')).label, 'Closed · opens 7 AM tomorrow');
  assert.equal(openState({ timings: '8.30am - 1:30 pm daily' }, at('13:00')).label, 'Open now · till 1:30 PM');
  assert.equal(openState({ timings: 'Mon–Sat 9 AM – 5 PM' }, at('10:00')), null, 'weekday timings are not guessed');
  assert.equal(openState({ timings: '' }), null);
  const s = { labs: [{ timings: 'Every day 7 AM – 9 PM' }, { timings: 'Every day 8 AM – 10 PM' }] };
  assert.equal(labsOpenState(s, at('21:30')).label, 'Open now · till 10 PM');
  assert.equal(labsOpenState(s, at('06:00')).label, 'Closed · opens 7 AM');
  assert.equal(labsOpenState({ labs: [{ timings: 'call us' }] }), null);
});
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
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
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
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  let mine = (await api.listMyStops(T)).filter((x) => x.patient_name.startsWith('Stop '));
  assert.deepEqual(mine.map((x) => x.patient_name), ['Stop 3', 'Stop 1', 'Stop 2']);
  const one = (await api.listMyStops(T))[0];
  for (const k of ['admin_notes', 'referrer_id', 'referred_by', 'prescription_path', 'report_path', 'user_id', 'invoice_id', 'subtotal', 'sample_fee']) assert.ok(!(k in one), `a phlebotomist doesn’t get ${k}`);
  assert.deepEqual(Object.keys(one.items[0]).sort(), ['id', 'name']);
  assert.equal((await api.getBooking(a.id)).id, a.id); // assigned stop opens
  await assert.rejects(api.markCollected(a.id, { amount: -5, mode: 'Cash' }), /negative/);
  await api.markCollected(a.id, { amount: 100, mode: 'UPI' });
  await assert.rejects(api.markCollected(a.id, { amount: 100, mode: 'UPI' }), /can’t be marked collected/);
  await assert.rejects(api.updateBooking(b.id, { status: 'completed' }), /Admin access only/);
  await assert.rejects(api.listBookings(), /Admin access only/);
  mine = await api.listMyStops(T);
  const got = mine.find((x) => x.id === a.id);
  assert.equal(got.status, 'sample_collected'); assert.ok((await api.myEarnings(T, T)).samples.some((x) => x.id === a.id && x.fee === null), 'counts as their sample, fee not set yet'); assert.equal(got.amount_collected, 100); assert.equal(got.collected_mode, 'UPI'); assert.ok(got.collected_at);
  // back to customer: open stops are unassigned, done ones keep their history
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  await api.setRole(cust.id, 'customer');
  const after = await api.listBookings();
  assert.equal(after.find((x) => x.id === b.id).collector_id, null);
  assert.equal(after.find((x) => x.id === a.id).collector_id, cust.id);
  await api.signIn({ phone: '9123456789', password: 'pass1234' });
  await assert.rejects(api.markCollected(c.id, {}), /Collectors only/);
});

console.log('referrals, staff incentives & reviews');
const { referralReport, staffReport, readReferrer } = await import('../js/referrals.js');
const { httpsUrl, reviewUrlFor, reviewButtons, businessJsonLd } = await import('../js/reviews.js');
await test('referral report: paid invoices only, no home charge, payouts inside the period, kinds, typed names grouped, no incentive maths', () => {
  const referrers = [{ id: 'd1', kind: 'pharmacy', name: 'Maa Tara', incentive_pct: 10, active: true }, { id: 'd2', kind: 'doctor', name: 'Dr. B', incentive_pct: 0, active: true }, { id: 'd3', kind: 'doctor', name: 'Dr. Old', incentive_pct: 0, active: false }];
  const bk = (id, referrer_id, slot_date, extra = {}) => ({ id, referrer_id, slot_date, status: 'completed', phone: '9000000001', patient_name: 'P ' + id, referred_by: '', ...extra });
  const bookings = [
    bk('b1', 'd1', '2026-11-05'), bk('b2', 'd1', '2026-11-20', { patient_name: 'P b1' }), bk('b3', 'd1', '2026-12-01'),
    bk('b4', 'd1', '2026-11-10', { status: 'cancelled' }), bk('b5', 'd2', '2026-11-11'), bk('b6', null, '2026-11-12', { referred_by: 'Dr. K. Ghosh' }),
    bk('b7', null, '2026-11-13', { referred_by: 'dr k ghosh' }), bk('b8', null, '2026-11-14', { referred_by: 'Self' }),
  ];
  const invoices = [
    { booking_id: 'b1', payment_status: 'paid', total: 1100, home_charge: 100 },
    { booking_id: 'b2', payment_status: 'unpaid', total: 500, home_charge: 0 },
    { booking_id: 'b3', payment_status: 'paid', total: 9999, home_charge: 0 },
    { booking_id: 'b5', payment_status: 'paid', total: 700, home_charge: 0 },
  ];
  const payouts = [{ referrer_id: 'd1', period_from: '2026-11-01', period_to: '2026-11-30', amount: 40 }, { referrer_id: 'd1', period_from: '2026-10-01', period_to: '2026-10-31', amount: 999 }, { staff_id: 'd1', period_from: '2026-11-01', period_to: '2026-11-30', amount: 5 }];
  const r = referralReport({ referrers, bookings, invoices, payouts, from: '2026-11-01', to: '2026-11-30' });
  const a = r.rows.find((x) => x.referrer.id === 'd1');
  assert.deepEqual([a.bookings, a.patients, a.billed, a.unbilled, a.paid], [2, 1, 1000, 1, 40]);
  assert.ok(!('due' in a) && !('balance' in a), 'incentives are decided by the admin');
  assert.equal(r.rows.find((x) => x.referrer.id === 'd2').billed, 700);
  assert.ok(!r.rows.some((x) => x.referrer.id === 'd3'), 'hidden referrer with no bookings is left out');
  assert.equal(r.unmatched.length, 1); assert.equal(r.unmatched[0].ids.length, 2);
  assert.deepEqual([r.referred, r.total, r.totals.billed, r.totals.paid], [3, 6, 1700, 40]);
  const docs = referralReport({ referrers, bookings, invoices, from: '2026-11-01', to: '2026-11-30', kind: 'doctor' });
  assert.deepEqual(docs.rows.map((x) => x.referrer.id), ['d2']); assert.equal(docs.referred, 1);
});
await test('staff incentives: samples drawn in the period and payouts, owner samples counted apart', () => {
  const staff = [{ id: 's1', name: 'Ratan', incentive_per_sample: 30 }, { id: 's2', name: 'Bijoy', incentive_per_sample: 0 }];
  const b = (id, drawn_by, status, slot_date = '2026-11-10') => ({ id, drawn_by, status, slot_date });
  const bookings = [b(1, 's1', 'completed'), b(2, 's1', 'sample_collected'), b(3, 's1', 'confirmed'), b(4, 's1', 'cancelled'), b(5, 's1', 'completed', '2026-12-02'), b(6, 's2', 'completed'), b(7, null, 'completed'), b(8, null, 'pending')];
  const r = staffReport({ staff, bookings, payouts: [{ staff_id: 's1', period_from: '2026-11-01', period_to: '2026-11-30', amount: 20 }], from: '2026-11-01', to: '2026-11-30' });
  const ratan = r.rows.find((x) => x.staff.id === 's1');
  assert.deepEqual([ratan.samples, ratan.paid], [2, 20]);
  assert.equal(r.rows.find((x) => x.staff.id === 's2').samples, 1);
  assert.equal(r.byOwner, 1); assert.deepEqual(r.totals, { samples: 3, paid: 20 });
});
await test('referrer picker reads list choice, typed name or none', () => {
  const refs = [{ id: 'd1', name: 'Dr. A' }];
  const f = (choice, typed) => ({ elements: { ...(choice === undefined ? {} : { referrer_choice: { value: choice } }), referred_by: { value: typed } } });
  assert.deepEqual(readReferrer(f('d1', 'x'), refs), { referrer_id: 'd1', referred_by: 'Dr. A' });
  assert.deepEqual(readReferrer(f('other', ' Dr. Z '), refs), { referrer_id: null, referred_by: 'Dr. Z' });
  assert.deepEqual(readReferrer(f('', 'ignored'), refs), { referrer_id: null, referred_by: '' });
  assert.deepEqual(readReferrer(f(undefined, 'Dr. Q'), refs), { referrer_id: null, referred_by: 'Dr. Q' });
});
await test('demo referrers: customers get names only and can’t set a referrer; admins link listed ones; staff draws and rates', async () => {
  await api.signOut();
  const names = await api.listReferrerNames();
  assert.ok(names.some((d) => d.kind === 'pharmacy') && names.some((d) => d.kind === 'doctor') && names.some((d) => d.kind === 'lab'));
  assert.ok(names.every((d) => Object.keys(d).sort().join() === 'id,kind,name,place'), 'no phone or incentive % for the public');
  await assert.rejects(api.listReferrers(), /log in/);
  await api.signIn({ phone: '9876543210', password: 'demo123' });
  await assert.rejects(api.listReferrers(), /Admin access only/);
  await assert.rejects(api.saveReferrer({ name: 'Me Pharmacy', kind: 'pharmacy', incentive_pct: 50 }), /Admin access only/);
  await assert.rejects(api.listPayouts(), /Admin access only/);
  await assert.rejects(api.setStaffRate((await api.getProfile()).id, 100), /Admin access only/);
  assert.equal((await api.updateProfile({ incentive_per_sample: 500 })).incentive_per_sample, undefined);
  const it = (await api.listItems()).find((i) => i.active && i.type === 'test');
  const base = { patient_name: 'Ref Test', patient_age: 30, patient_gender: 'M', phone: '9876543210', collection_type: 'lab', slot_date: T, slot_time: '04:00 – 05:00 PM', items: [{ id: it.id }] };
  const pharmacy = names.find((d) => d.kind === 'pharmacy');
  const b = await api.createBooking({ ...base, referrer_id: pharmacy.id, referred_by: 'Someone else', drawn_by: 'me' });
  assert.equal(b.referrer_id, null); assert.equal(b.referred_by, '', 'only staff record who referred a patient'); assert.equal(b.drawn_by, null, 'customers can’t set who drew the blood');
  assert.equal((await api.createBooking({ ...base, referrer_id: 'nope' })).referrer_id, null);
  const typed = await api.createBooking({ ...base, referred_by: 'Dr. New' });
  assert.equal(typed.referrer_id, null); assert.equal(typed.referred_by, '');
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const full = (await api.listReferrers()).find((d) => d.id === pharmacy.id);
  assert.equal(full.phone, pharmacy.phone ?? full.phone);
  assert.equal((await api.saveReferrer({ name: 'Sourav Test', kind: 'phlebotomist' })).kind, 'phlebotomist');
  await assert.rejects(api.saveReferrer({ name: 'X' }), /enter the name/);
  await assert.rejects(api.saveReferrer({ name: 'Bad Kind', kind: 'shop' }), /doctor, pharmacy, lab or phlebotomist/);
  await assert.rejects(api.saveReferrer({ name: 'Dr. Pct', incentive_pct: 101 }), /never a % of the bill/);
  await assert.rejects(api.saveReferrer({ name: 'Dr. Ph', phone: '123' }), /10 digits/);
  await api.saveReferrer({ ...full, active: false });
  assert.ok(!(await api.listReferrerNames()).some((d) => d.id === full.id));
  assert.equal((await api.updateBooking(typed.id, { referrer_id: full.id })).referred_by, full.name, 'admins can link a hidden referrer');
  await assert.rejects(api.updateBooking(typed.id, { referrer_id: 'nope' }), /choose from the list/);
  await api.saveReferrer({ ...full, active: true });
  // staff: rate, payouts for a referrer or a staff member (never both)
  const ratan = (await api.listCollectors()).find((c) => c.phone === '9000000009');
  assert.equal(ratan.incentive_per_sample, 30);
  assert.equal((await api.setStaffRate(ratan.id, 40)).incentive_per_sample, 40);
  await assert.rejects(api.setStaffRate(ratan.id, -1), /negative/);
  const p = await api.savePayout({ staff_id: ratan.id, period_from: '2026-11-01', period_to: '2026-11-30', amount: 500, mode: 'Cash' });
  await assert.rejects(api.savePayout({ staff_id: ratan.id, referrer_id: full.id, period_from: '2026-11-01', period_to: '2026-11-30', amount: 1 }), /either/);
  await assert.rejects(api.savePayout({ referrer_id: full.id, period_from: '2026-11-30', period_to: '2026-11-01', amount: 1 }), /dates/);
  assert.ok((await api.listPayouts()).some((x) => x.id === p.id));
  await api.deletePayout(p.id);
  assert.ok(!(await api.listPayouts()).some((x) => x.id === p.id));
  // seeded draws: home visits count for the lab's collector
  const all = await api.listBookings();
  assert.ok(all.some((x) => x.drawn_by === ratan.id && x.collection_type === 'home'));
  assert.ok(all.every((x) => !x.drawn_by || ['sample_collected', 'completed'].includes(x.status)));
});
await test('review links: https only, per lab, hidden when not set', () => {
  assert.equal(httpsUrl('javascript:alert(1)'), ''); assert.equal(httpsUrl('http://g.page/x'), ''); assert.equal(httpsUrl('not a url'), '');
  assert.equal(httpsUrl(' https://g.page/r/abc/review '), 'https://g.page/r/abc/review');
  const none = { lab_name: 'L', labs: [{ id: 'a', name: 'A', address: 'x' }, { id: 'b', name: 'B', address: 'y' }] };
  assert.equal(reviewButtons(none), ''); assert.equal(reviewUrlFor(none, 'a'), '');
  const one = { ...none, labs: [{ ...none.labs[0], review_url: 'https://g.page/r/a/review' }, none.labs[1]] };
  assert.equal(reviewUrlFor(one, 'b'), 'https://g.page/r/a/review', 'the only link is used for the other lab too');
  assert.match(String(reviewButtons(one)), /Rate us on Google/);
  const two = { ...none, labs: [one.labs[0], { ...none.labs[1], review_url: 'https://g.page/r/b/review' }] };
  assert.equal(reviewUrlFor(two, 'b'), 'https://g.page/r/b/review');
  const both = reviewButtons(two).map(String).join('');
  assert.match(both, /Rate A on Google/); assert.match(both, /Rate B on Google/);
  assert.equal(reviewUrlFor(two, ''), '', 'two labs and no lab chosen: no guess');
});
await test('schema.org MedicalBusiness data for each lab', () => {
  const s = { lab_name: 'Lab', phone: '9800000000', email: 'a@b.in', labs: [{ id: 'a', name: 'Falakata', address: 'Main Rd, Falakata', map_query: 'Falakata', place_url: 'https://maps.app.goo.gl/x' }, { id: 'b', name: 'Jateswar', address: 'Jateswar', map_query: 'Jateswar' }] };
  const ld = businessJsonLd(s, 'https://example.in/');
  assert.equal(ld.length, 2);
  assert.equal(ld[0]['@type'], 'MedicalBusiness'); assert.equal(ld[0].name, 'Lab, Falakata');
  assert.equal(ld[0].address.streetAddress, 'Main Rd, Falakata'); assert.equal(ld[0].address.addressCountry, 'IN');
  assert.equal(ld[0].telephone, '+919800000000'); assert.deepEqual(ld[0].sameAs, ['https://maps.app.goo.gl/x']); assert.equal(ld[0].hasMap, 'https://maps.app.goo.gl/x');
  assert.match(ld[1].hasMap, /^https:\/\/www\.google\.com\/maps\/search\//); assert.ok(!ld[1].sameAs);
  assert.equal(ld[0].image, 'https://example.in/assets/icon-512.png');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(ld)));
});

console.log('\nlab locations & phone numbers');
await test('map pins: plain numbers or a Google Maps link; nonsense is refused', async () => {
  const { parsePin, labPlace, labMapQuery, labMapLink, mapsEmbed } = await import('../js/labs.js');
  assert.equal(parsePin('26.5210756, 89.2009618'), '26.5210756,89.2009618');
  assert.equal(parsePin("https://www.google.com/maps/place/TALUKDER'S+DIAGNOSTICS/@26.52,89.20,17z/data=!4m6!3m5!1s0x1:0x2!8m2!3d26.5210756!4d89.2009618!16s"), '26.5210756,89.2009618', 'the place, not the view');
  assert.equal(parsePin('https://www.google.com/maps/@26.6037297,89.1414483,17z'), '26.6037297,89.1414483');
  for (const bad of ['', 'Falakata', '126.5, 89.2', '26.5, 189.2', 'https://maps.app.goo.gl/abc']) assert.equal(parsePin(bad), '', bad);
  const lab = { name: 'Falakata', address: 'Main Road, Falakata', map_query: "TALUKDER'S DIAGNOSTICS, Falakata", pin: '26.5210756, 89.2009618' };
  assert.equal(labPlace(lab), '26.5210756,89.2009618', 'directions and routes use the exact pin');
  assert.equal(labMapQuery(lab), "TALUKDER'S DIAGNOSTICS, Falakata", 'the map shows the Google listing');
  assert.equal(labPlace({ ...lab, pin: '' }), lab.map_query);
  assert.match(labMapLink(lab), /maps\/search\/\?api=1&query=TALUKDER/);
  assert.equal(labMapLink({ ...lab, place_url: 'https://maps.google.com/?cid=1' }), 'https://maps.google.com/?cid=1');
  assert.match(mapsEmbed(labMapQuery(lab)), /^https:\/\/maps\.google\.com\/maps\?q=TALUKDER.*&output=embed$/, 'keyless embed when no API key');
});

await test('phone numbers: main and second, formatted, no repeats', async () => {
  const { phonesOf, fmtPhone } = await import('../js/ui.js');
  assert.deepEqual(phonesOf({ phone: '7602796041', phone2: '+91 74791 26549' }), ['7602796041', '7479126549']);
  assert.deepEqual(phonesOf({ phone: '7602796041', phone2: '7602796041' }), ['7602796041']);
  assert.deepEqual(phonesOf({ phone: '7602796041', phone2: '' }), ['7602796041']);
  assert.equal(fmtPhone('7602796041'), '+91 76027 96041');
});

await test('starting settings: real addresses, exact pins and both phone numbers', async () => {
  const { SETTINGS } = await import('../js/seed.js');
  const { parsePin } = await import('../js/labs.js');
  assert.equal(SETTINGS.phone, '7602796041'); assert.equal(SETTINGS.phone2, '7479126549');
  const [f, j] = SETTINGS.labs;
  assert.match(f.address, /Babupara, Falakata.*735211/); assert.equal(parsePin(f.pin), '26.5210756,89.2009618');
  assert.match(j.address, /Radha Rani Medical, Jateswar.*735216/); assert.equal(parsePin(j.pin), '26.6037297,89.1414483');
  const { businessJsonLd } = await import('../js/reviews.js');
  const ld = businessJsonLd(SETTINGS, 'https://example.in/');
  assert.deepEqual(ld[0].geo, { '@type': 'GeoCoordinates', latitude: 26.5210756, longitude: 89.2009618 });
  assert.equal(ld[0].address.postalCode, '735211'); assert.equal(ld[1].address.postalCode, '735216');
  assert.equal(ld[0].address.addressRegion, 'West Bengal');
});

console.log('\nstart-up files');
await test('index.html preloads every file the app needs at start-up, and nothing that is missing', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { posix } = await import('node:path');
  const root = new URL('../', import.meta.url);
  const read = (f) => readFileSync(new URL(f, root), 'utf8');
  const graph = new Set();
  (function walk(f) {
    if (graph.has(f)) return; graph.add(f);
    for (const m of read(f).matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]/gm)) walk(posix.join(posix.dirname(f), m[1]));
  })('js/app.js');
  graph.delete('js/app.js'); // loaded by its own <script> tag
  const preloaded = [...read('index.html').matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  for (const f of graph) assert.ok(preloaded.includes(f), `${f} is imported at start-up but not preloaded in index.html`);
  for (const f of preloaded) assert.ok(existsSync(new URL(f, root)), `index.html preloads ${f}, which doesn't exist`);
  // the live-mode files: the API and the pinned Supabase client
  for (const f of ['js/api/supabase.js', 'js/vendor/supabase.js']) assert.ok(preloaded.includes(f), `${f} not preloaded`);
});

await test('the pinned Supabase client matches the version in package.json', async () => {
  const { readFileSync } = await import('node:fs');
  const root = new URL('../', import.meta.url);
  const want = JSON.parse(readFileSync(new URL('node_modules/@supabase/supabase-js/package.json', root), 'utf8')).version;
  const head = readFileSync(new URL('js/vendor/supabase.js', root), 'utf8').slice(0, 200);
  assert.match(head, new RegExp(`@supabase/supabase-js ${want.replace(/\./g, '\\.')} `), 'run: npm run vendor');
  assert.equal(typeof (await import('../js/vendor/supabase.js')).createClient, 'function');
});

console.log('money');
const money = await import('../js/money.js');
await test('profit: payments received by their own day, minus expenses, rent & salaries and fees paid', () => {
  const invoices = [{ payments: [{ amount: 500, paid_on: '2026-11-28' }, { amount: 700, paid_on: '2026-12-02' }] }, { payments: [{ amount: 300, paid_on: '2026-12-10' }] }];
  const expenses = [{ spent_on: '2026-12-03', amount: 200, category: 'kits' }, { spent_on: '2026-12-05', amount: 8000, category: 'rent' }, { spent_on: '2026-11-30', amount: 99, category: 'other' }];
  const payouts = [{ paid_on: '2026-12-20', amount: 150 }];
  const p = money.profitFor({ invoices, expenses, payouts, from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(p, { received: 1000, expenses: 200, rentSalaries: 8000, fees: 150, profit: -7350 });
  assert.deepEqual(money.categoryTotals(expenses, '2026-12-01', '2026-12-31').map((c) => [c.key, c.total]), [['rent', 8000], ['kits', 200]]);
});
await test('months: add, last day, a rent line paid in parts, overdue only after its due day', () => {
  assert.equal(money.addMonths('2026-12-01', 1), '2027-01-01'); assert.equal(money.addMonths('2027-01-01', -1), '2026-12-01');
  assert.equal(money.lastDayOf('2027-02-01'), '2027-02-28'); assert.equal(money.monthOf('2026-12-17'), '2026-12-01');
  const lines = [{ id: 'r', kind: 'rent', name: 'Falakata', amount: 8000, due_day: 5, active: true }, { id: 's', kind: 'salary', name: 'Ratan', amount: 10000, due_day: 1, active: true }];
  const ex = [{ recurring_id: 's', for_month: '2026-12-01', amount: 2000, spent_on: '2026-11-25' }, { recurring_id: 's', for_month: '2026-12-01', amount: 8000, spent_on: '2026-12-01' }];
  let rows = money.recurringMonth(lines, ex, '2026-12-01', '2026-12-04');
  assert.deepEqual(rows.map((r) => [r.line.id, r.paid, r.left, r.overdue]), [['r', 0, 8000, false], ['s', 10000, 0, false]]);
  rows = money.recurringMonth(lines, ex, '2026-12-01', '2026-12-06');
  assert.equal(rows[0].overdue, true, 'rent past the 5th');
});
await test('service fees: the fee typed on each booking, for a phlebotomist or a pharmacy; due never below 0', () => {
  const staff = [{ id: 'u1', name: 'Ratan' }];
  const referrers = [{ id: 'p1', kind: 'pharmacy', name: 'Radha Rani', active: true }, { id: 'd1', kind: 'doctor', name: 'Dr X', active: true }];
  const B = (o) => ({ status: 'completed', slot_date: '2026-12-10', ...o });
  const bookings = [B({ drawn_by: 'u1', sample_fee: 30 }), B({ drawn_by: 'u1', sample_fee: null }), B({ drawn_by: 'u1', status: 'pending', sample_fee: 99 }),
    B({ sample_partner_id: 'p1', sample_fee: 15 }), B({ sample_partner_id: 'p1', status: 'ghosted', sample_fee: 25 }), B({ referrer_id: 'd1' }), B({})];
  const rep = money.feesReport({ staff, referrers, bookings, payouts: [{ staff_id: 'u1', amount: 50, period_from: '2026-12-01', period_to: '2026-12-31' }], from: '2026-12-01', to: '2026-12-31' });
  const by = Object.fromEntries(rep.rows.map((r) => [r.id, [r.samples, r.unpriced, r.earned, r.paid, r.due]]));
  assert.deepEqual(by, { u1: [2, 1, 30, 50, 0], p1: [2, 0, 40, 0, 40] }, 'doctors never appear');
  assert.equal(rep.totals.unpriced, 1);
  assert.equal(rep.byOwner, 2);
  assert.equal(money.workNote(rep.rows.find((r) => r.id === 'p1')), '2 samples collected');
});
await test('demo: expenses, rent lines, fees only for phlebotomists and collection points, never for doctors or labs', async () => {
  await api.signIn({ phone: '9999999999', password: 'admin123' });
  const e = await api.saveExpense({ category: 'kits', amount: 450, spent_on: T, mode: 'Cash', note: 'CBC reagent' });
  assert.equal((await api.saveExpense({ ...e, amount: 500 })).amount, 500);
  await assert.rejects(api.saveExpense({ category: 'kits', amount: 0, spent_on: T }), /amount/);
  await assert.rejects(api.saveExpense({ category: 'kits', amount: 5, spent_on: addDays(T, 1) }), /future/);
  const line = await api.saveRecurring({ kind: 'rent', name: 'Falakata lab', amount: 8000, due_day: 5 });
  const pay = await api.saveExpense({ recurring_id: line.id, for_month: money.monthOf(T), amount: 8000, spent_on: T, category: 'kits' });
  assert.equal(pay.category, 'rent', 'a rent payment is always rent');
  await api.deleteExpense(e.id); await api.deleteExpense(pay.id);
  assert.ok(!(await api.listExpenses()).some((x) => x.id === e.id || x.id === pay.id));
  await assert.rejects(api.saveReferrer({ kind: 'doctor', name: 'Dr Fee', fee_per_sample: 50 }), /doctors and labs can’t be paid/);
  await assert.rejects(api.saveReferrer({ kind: 'lab', name: 'Other Lab', fee_per_sample: 50 }), /doctors and labs can’t be paid/);
  await assert.rejects(api.saveReferrer({ kind: 'pharmacy', name: 'Pct Pharmacy', incentive_pct: 10 }), /never a % of the bill/);
  const doc = await api.saveReferrer({ kind: 'doctor', name: 'Dr Count Only' });
  await assert.rejects(api.savePayout({ referrer_id: doc.id, period_from: T, period_to: T, amount: 100 }), /Doctors and labs can’t be paid/);
  const ph = await api.saveReferrer({ kind: 'pharmacy', name: 'Corner Pharmacy', fee_per_sample: 20 });
  const b = (await api.listBookings())[0];
  await assert.rejects(api.updateBooking(b.id, { sample_partner_id: doc.id }), /phlebotomist or a pharmacy/);
  assert.equal((await api.updateBooking(b.id, { sample_partner_id: ph.id })).sample_partner_id, ph.id);
  await api.updateBooking(b.id, { sample_partner_id: null });
});

console.log('stock');
{
  const { needsFor, suggestUse, stockOf, stockTable, lowStock } = await import('../js/inventory.js');
  const { CATALOG, INVENTORY } = await import('../js/seed.js');
  const cat = (id) => CATALOG.find((i) => i.id === id);
  await test('needsFor: tube or container from the sample and category', () => {
    assert.deepEqual(needsFor(cat('cbc')), ['edta']);
    assert.deepEqual(needsFor(cat('hba1c')), ['edta']);
    assert.deepEqual(needsFor(cat('fbs')), ['fluoride']);
    assert.deepEqual(needsFor(cat('ptinr')), ['citrate']);
    assert.deepEqual(needsFor(cat('esr')), ['esr']);
    assert.deepEqual(needsFor(cat('lipid')), ['serum']);
    assert.deepEqual(needsFor(cat('ure')), ['urine']);
    assert.deepEqual(needsFor(cat('stool-routine')), ['stool']);
    assert.deepEqual(needsFor(cat('fnac')), []); // brought in, nothing drawn
    assert.deepEqual(needsFor(cat('pkg-full')).sort(), ['edta', 'fluoride', 'serum', 'urine']);
  });
  const stock = INVENTORY.map((x, i) => ({ ...x, id: `s${i}`, active: true }));
  const idOf = (k) => stock.find((s) => s.use_key === k).id;
  await test('suggestUse: one of each tube, a needle and swab for blood, one kit per rapid test', () => {
    const used = suggestUse([{ id: 'cbc' }, { id: 'lipid' }, { id: 'kft' }, { id: 'ns1' }], cat, stock);
    const q = Object.fromEntries(used.map((u) => [u.item_id, u.qty]));
    assert.equal(q[idOf('edta')], 1); assert.equal(q[idOf('serum')], 1); // lipid + kft share one serum tube
    assert.equal(q[idOf('needle')], 1); assert.equal(q[idOf('swab')], 1);
    assert.equal(q[stock.find((s) => s.name === 'Dengue NS1 rapid kit').id], 1);
    assert.equal(used.length, 5);
    assert.deepEqual(suggestUse([{ id: 'ure' }], cat, stock), [{ item_id: idOf('urine'), qty: 1 }]); // no needle for urine
    assert.deepEqual(suggestUse([{ id: 'cbc' }], cat, stock.map((s) => (s.use_key === 'edta' ? { ...s, active: false } : s))).map((u) => u.item_id), [idOf('needle'), idOf('swab')]);
  });
  await test('stockOf / stockTable / lowStock: per lab, low at or below the mark', () => {
    const labs = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    const edta = stock.find((s) => s.use_key === 'edta'); // low_at 50
    const moves = [{ item_id: edta.id, lab_id: 'a', qty: 100 }, { item_id: edta.id, lab_id: 'a', qty: -60 }, { item_id: edta.id, lab_id: 'b', qty: 51 }];
    assert.equal(stockOf(moves, edta.id, 'a'), 40);
    const row = stockTable([edta], moves, labs)[0];
    assert.deepEqual(row.byLab, { a: 40, b: 51 }); assert.deepEqual(row.low, ['a']);
    assert.deepEqual(lowStock([edta], moves, labs).map((x) => [x.lab, x.left]), [['a', 40]]);
    assert.deepEqual(lowStock([{ ...edta, low_at: 0 }], moves, labs), []); // no reminder set
    assert.deepEqual(lowStock([edta], [], labs), [], 'nothing entered anywhere: no reminders, not every item "low"');
    assert.deepEqual(lowStock([edta], moves.filter((m) => m.lab_id === 'a'), labs).map((x) => x.lab), ['a'], 'only the lab whose stock was entered');
    assert.deepEqual(stockTable([{ ...edta, active: false }], [], labs), []); // hidden and empty: left out
    assert.equal(stockTable([{ ...edta, active: false }], [], labs, { all: true }).length, 1); // the Stock page lists it, to show it again or delete it
  });
  await test('demo: an admin adds, hides, shows and deletes a stock item; its records go with it', async () => {
    const it = await api.saveStockItem({ name: 'Widal slide kit', kind: 'kit', unit: 'tests', low_at: 5 });
    const lab = (await api.getSettings()).labs[0].id;
    await api.addStockMove({ item_id: it.id, lab_id: lab, qty: 20, note: 'counted' });
    await api.saveStockItem({ ...it, active: false });
    let s = await api.listStock();
    assert.equal(s.items.find((i) => i.id === it.id).active, false);
    await api.saveStockItem({ ...it, active: true });
    await api.deleteStockItem(it.id);
    s = await api.listStock();
    assert.ok(!s.items.some((i) => i.id === it.id) && !s.moves.some((m) => m.item_id === it.id));
    await assert.rejects(api.deleteStockItem(it.id), /not found/);
  });
  await test('demo: buying stock records a Materials expense; the costs window takes off what a booking used', async () => {
    const { items, moves } = await api.listStock();
    assert.ok(items.length >= 30 && moves.length > 0);
    const labs = (await api.getSettings()).labs; const lab = labs[0].id;
    const edta = items.find((i) => i.use_key === 'edta');
    const before = stockOf(moves, edta.id, lab);
    const exId = await api.restock({ lab_id: lab, lines: [{ item_id: edta.id, qty: 100 }], cost: 850, mode: 'Cash', note: 'Medical supplier' });
    const ex = (await api.listExpenses()).find((e) => e.id === exId);
    assert.equal(ex.category, 'kits'); assert.equal(ex.amount, 850);
    assert.equal(stockOf((await api.listStock()).moves, edta.id, lab), before + 100);
    await assert.rejects(api.restock({ lab_id: lab, lines: [{ item_id: edta.id, qty: 0 }] }), /how many you bought/);
    await assert.rejects(api.restock({ lab_id: 'nowhere', lines: [{ item_id: edta.id, qty: 1 }] }), /Which lab/);
    const b = (await api.listBookings()).find((x) => x.lab_id === lab && x.status === 'completed');
    const ph = (await api.listReferrers()).find((r) => r.kind === 'pharmacy');
    const doc = (await api.listReferrers()).find((r) => r.kind === 'doctor');
    await assert.rejects(api.saveBookingCosts(b.id, { sample_partner_id: doc.id }), /phlebotomist or a pharmacy/);
    let saved = await api.saveBookingCosts(b.id, { sample_partner_id: ph.id, used: [{ item_id: edta.id, qty: 2 }], outside: 300, outside_note: 'GD Labs' });
    assert.equal(saved.sample_partner_id, ph.id); assert.ok(saved.costs_checked_at);
    assert.equal(stockOf((await api.listStock()).moves, edta.id, lab), before + 98);
    // saving again replaces what it used (no double count); the other lab's charge is a cost on the booking
    saved = await api.saveBookingCosts(b.id, { drawn_by: null, used: [{ item_id: edta.id, qty: 1 }] });
    assert.equal(saved.sample_partner_id, null);
    assert.equal(stockOf((await api.listStock()).moves, edta.id, lab), before + 99);
    assert.ok((await api.listExpenses()).some((e) => e.booking_id === b.id && e.category === 'outsourced' && e.amount === 300));
    const adj = await api.addStockMove({ item_id: edta.id, lab_id: lab, qty: -4, note: 'Broken' });
    assert.equal(stockOf((await api.listStock()).moves, edta.id, lab), before + 95);
    await api.deleteStockMove(adj.id);
    await assert.rejects(api.addStockMove({ item_id: edta.id, lab_id: lab, qty: 1.5 }), /whole numbers/);
    const it = await api.saveStockItem({ name: 'Test strips', kind: 'kit', unit: 'strips', low_at: 5 });
    assert.equal((await api.saveStockItem({ ...it, low_at: 10 })).low_at, 10);
    await assert.rejects(api.saveStockItem({ name: 'Bad', kind: 'spaceship' }), /kind of item/);
  });
  await test('demo: admin adds a phlebotomist; the fee is typed per booking; they see only their own samples and fees', async () => {
    await api.signOut(); await api.signIn({ phone: '9999999999', password: 'admin123' });
    await assert.rejects(api.createPhlebotomist({ name: 'X', phone: '9876543210', password: 'abcdefgh' }), /already has an account/);
    await assert.rejects(api.createPhlebotomist({ name: 'X', phone: '12', password: 'abcdefgh' }), /10-digit/);
    const ph = await api.createPhlebotomist({ name: 'Sourav Test', phone: '9123400001', password: 'sourav12', lab_id: 'falakata' });
    assert.equal(ph.role, 'collector');
    assert.ok((await api.listCollectors()).some((c) => c.id === ph.id));
    const b = (await api.listBookings()).find((x) => x.status === 'completed' && x.lab_id && !x.sample_partner_id);
    await api.saveBookingCosts(b.id, { drawn_by: ph.id, fee: 120 });
    assert.equal((await api.getBooking(b.id)).sample_fee, 120);
    const mine = (await api.listCollectors()).find((c) => c.id === ph.id);
    await api.saveBookingCosts(b.id, { drawn_by: (await api.getProfile()).id, fee: 50 }); // the owner: no fee
    assert.equal((await api.getBooking(b.id)).sample_fee, null);
    await api.saveBookingCosts(b.id, { drawn_by: mine.id, fee: 140 });
    await assert.rejects(api.saveBookingCosts(b.id, { drawn_by: mine.id, fee: -1 }), /negative/);
    await api.signOut(); await api.signIn({ phone: '9123400001', password: 'sourav12' });
    const e = await api.myEarnings('2000-01-01', '2099-12-31');
    assert.deepEqual(e.samples.map((x) => [x.id, x.fee]), [[b.id, 140]]);
    assert.ok(!('total' in e.samples[0]) && !('patient_name' in e.samples[0]), 'no bill, first name only');
    await api.signOut(); await api.signIn({ phone: '9999999999', password: 'admin123' });
  });
}

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
