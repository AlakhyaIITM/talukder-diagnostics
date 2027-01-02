// Admin panel browser tests (demo mode). Run: npm run test:e2e
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from '../tools/serve.mjs';

const server = await startServer(0, { demo: true });
const BASE = `http://127.0.0.1:${server.address().port}/`;
let browser;
for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel }); break; } catch { /* next */ } }
if (!browser) { console.error('Install Microsoft Edge or Google Chrome to run browser tests.'); process.exit(2); }

let passed = 0, failed = 0;
const errors = [];
const test = async (name, fn) => {
  const before = errors.length;
  try { await fn(); assert.equal(errors.length, before, `JS errors: ${errors.slice(before).join(' | ')}`); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.error('  ✗', name, '\n     ', e.message.split('\n').slice(0, 10).join('\n      '), (e.stack || '').split('\n').find((l) => l.includes('admin.test.mjs')) || ''); }
};
async function page(viewport = { width: 1280, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', ...extra }); // requests timed with page.route must not go through sw.js
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  // anything the site's Content-Security-Policy (from _headers) blocks fails the test
  await p.exposeFunction('__cspViolation', (v) => errors.push(`CSP blocked ${v}`));
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__cspViolation(`${e.effectiveDirective} ${e.blockedURI}`)));
  p.on('console', (m) => { if (m.type() === 'error' && !/maps|favicon|ERR_|net::/i.test(m.text()) && !/googleapis\.com/.test(m.location()?.url || '')) errors.push(`console: ${m.text()}`); });
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
  return p;
}
const hashIs = (p, re) => p.waitForFunction((s) => new RegExp(s).test(location.hash), re.source, { polling: 100, timeout: 10000 });
const nav = async (p, hash) => {
  const b = await p.evaluate(() => document.body?.dataset.nav || '').catch(() => '');
  if (p.url() === BASE + hash) await p.reload(); else await p.goto(BASE + hash);
  await p.waitForFunction((x) => document.body.dataset.nav && document.body.dataset.nav !== x, b, { polling: 100, timeout: 10000 });
};
const login = async (p, phone, pass) => {
  await nav(p, '#/login'); await p.fill('#f-phone', phone); await p.fill('#f-pass', pass);
  await p.click('#auth-form [type=submit]'); await p.waitForSelector('.user-chip');
};
const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')));
const openDetails = async (p) => { await p.waitForSelector('#details'); if (!(await p.$eval('#details', (d) => d.open))) await p.click('#details > summary'); };
const toastHas = (p, re) => p.waitForFunction((s) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(s).test(t.textContent)), re.source, { polling: 100, timeout: 8000 })
  .catch(async (e) => { const seen = await p.evaluate(() => [...document.querySelectorAll('.toast, .form-error:not([hidden])')].map((t) => t.textContent.trim())).catch(() => []); throw new Error(`no toast ${re} (seen: ${seen.join(' | ') || 'none'}) ${e.message.split('\n')[0]}`); });

const A = await page();
const ctx = {};
console.log('admin panel');

await test('customers cannot open the admin panel', async () => {
  const p = await page();
  await login(p, '9876543210', 'demo123');
  await nav(p, '#/admin/tests');
  assert.match(await p.textContent('#app'), /Admins only/);
  await p.context().close();
});

await test('admin login lands on Today: the work queue, menu of five', async () => {
  await nav(A, '#/login'); await A.fill('#f-phone', '9999999999'); await A.fill('#f-pass', 'admin123'); await A.click('#auth-form [type=submit]');
  await hashIs(A, /#\/admin(\?|$)/); await A.waitForSelector('.stage-tabs');
  const d = await db(A);
  const pending = d.bookings.filter((b) => b.status === 'pending').length;
  assert.equal((await A.textContent('[data-count="confirm"]')).trim(), String(pending || ''));
  assert.equal(await A.getAttribute('[data-tab="confirm"]', 'aria-pressed'), pending ? 'true' : 'false', 'opens on the first step with work');
  assert.equal(await A.getAttribute('.admin-nav a[href="#/admin"]', 'aria-current'), 'page');
  assert.deepEqual(await A.$$eval('.admin-nav a:not(.nav-new) span.t-long', (s) => s.map((x) => x.textContent)), ['Today', 'Home visits', 'Money', 'Patients', 'Setup']);
  assert.ok(!(await A.isVisible('#site-footer')), 'no site footer on admin pages');
});

await test('admins see the public site without shopping: no cart, "Book for a patient" opens New booking', async () => {
  await nav(A, '#/test/vitd'); await A.waitForSelector('.buy-box');
  assert.ok(!(await A.$('.cart-btn')) && !(await A.$('.buy-box [data-cart-id]')), 'no cart for admins');
  assert.ok(await A.$('.header-admin'));
  assert.ok(!(await A.$('.wa-float')), 'no chat bubble for admins');
  await A.click('.buy-box a[href^="#/admin/new?item="]');
  await hashIs(A, /#\/admin\/new/); await A.waitForSelector('#wk-items li');
  assert.match(await A.textContent('#wk-items'), /Vitamin D/i);
  await nav(A, '#/cart'); await hashIs(A, /#\/admin\/new$/);
  await nav(A, '#/account'); await hashIs(A, /#\/admin(\?|$)/);
  await nav(A, '#/account/profile'); await hashIs(A, /#\/account\/profile$/);
});

await test('today: step tabs, search, All with filters, old links, confirm from a row', async () => {
  await nav(A, '#/admin?tab=all');
  const all = await A.$$eval('#td-list tbody tr', (r) => r.length);
  await A.click('[data-tab="confirm"]');
  assert.ok(await A.$$eval('#td-list tbody tr', (r) => r.every((x) => x.querySelector('[data-act="confirm"]'))), 'every row on Confirm has the Confirm button');
  assert.ok((await A.$$eval('#td-list tbody tr', (r) => r.length)) < all);
  assert.match(A.url(), /tab=confirm/, 'the tab is kept in the URL');
  await A.click('[data-tab="all"]'); await A.waitForSelector('#td-all:not([hidden])');
  await A.selectOption('#td-status', 'completed');
  await A.waitForFunction(() => [...document.querySelectorAll('#td-list tbody tr')].every((r) => /Completed/.test(r.textContent)));
  await A.selectOption('#td-status', 'any');
  await A.fill('#td-q', '9876543210');
  await A.waitForFunction(() => [...document.querySelectorAll('#td-list tbody tr')].every((r) => r.textContent.includes('9876543210')));
  await A.fill('#td-q', '');
  // old addresses still work
  await nav(A, '#/admin/bookings?status=pending&when=all'); await A.waitForSelector('[data-tab="confirm"][aria-pressed="true"]');
  await nav(A, '#/admin/reports'); await A.waitForSelector('[data-tab="upload"][aria-pressed="true"]');
  // confirm from a row: the check + Referred by dialog
  await nav(A, '#/admin?tab=confirm');
  const no = await A.$eval('#td-list tbody tr', (r) => r.querySelector('.strong-link').textContent);
  await A.click('#td-list tbody tr [data-act="confirm"]');
  await A.waitForSelector('#confirm-form'); assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), new RegExp(no));
  await A.click('#confirm-form [type=submit]'); await toastHas(A, /Confirmed/);
  assert.equal((await db(A)).bookings.find((b) => b.booking_no === no).status, 'confirmed');
});

await test('booking sheet: one button at a time, from sample taken to report sent; the bill makes itself', async () => {
  const d = await db(A);
  const b = d.bookings.find((x) => x.status === 'confirmed' && x.user_id && !d.invoices.some((i) => i.booking_id === x.id));
  await nav(A, `#/admin/booking/${b.id}`);
  const hrefs = await A.$$eval('[data-wa]', (els) => els.map((e) => decodeURIComponent(e.href)));
  assert.ok(hrefs.length >= 3 && hrefs.every((h) => h.includes(b.booking_no) && h.startsWith('https://wa.me/91')));
  assert.ok(hrefs.some((h) => h.includes(`#/account/booking/${b.id}`)), 'report message links to the customer dashboard');
  assert.equal(await A.getAttribute('.sheet-contact > [data-wa]', 'data-wa'), 'confirm', 'before the visit: the confirmation message up front');
  // Details is folded; notes live there
  assert.ok(!(await A.isVisible('#adm-notes')));
  await A.click('#details > summary'); await A.fill('#adm-notes', 'Gate code 1234'); await A.click('#notes-form [type=submit]'); await toastHas(A, /Notes saved/);
  assert.doesNotMatch(await A.textContent('#app'), /Create invoice/, 'no separate invoice step');
  // sample taken, part paid: the bill is made with that payment
  await A.click('.sheet-step [data-act="collect"]'); await A.waitForSelector('#collect-form');
  await A.click('#collect-form .pay-chip:has-text("Part paid")'); await A.fill('#cl-amount', '100');
  await A.click('#collect-form [type=submit]'); await toastHas(A, /Sample taken · ₹100 received/);
  await A.waitForFunction(() => /Take ₹/.test(document.querySelector('.sheet-step [data-act]')?.textContent || ''));
  let inv = (await db(A)).invoices.find((i) => i.booking_id === b.id);
  assert.ok(inv, 'bill made automatically'); assert.equal(inv.amount_paid, 100);
  assert.match(decodeURIComponent(await A.getAttribute('.sheet-contact > [data-wa]', 'href')), /Balance to pay: ₹/);
  assert.ok(!(await A.$('.sheet-step [data-act="upload"]')), 'no upload while money is due');
  // take the balance
  await A.click('.sheet-step [data-act="pay"]'); await A.waitForSelector('#pay-form');
  await A.click('#pay-form [type=submit]'); await toastHas(A, /fully paid/);
  // upload: asks for a file, then completes the booking
  await A.waitForSelector('.sheet-step [data-act="upload"]'); await A.click('.sheet-step [data-act="upload"]'); await A.waitForSelector('#report-form');
  await A.click('#report-form [type=submit]'); await toastHas(A, /Choose the report file/);
  await A.setInputFiles('#rep-file', { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await A.click('#report-form [type=submit]'); await toastHas(A, /Report uploaded/);
  // then the costs window: who took the sample, materials (suggested from the tests), another lab's charge
  await A.waitForSelector('#costs-form');
  assert.ok(await A.$$eval('#co-used [data-use]', (els) => els.length) >= 2, 'materials suggested from the booked tests');
  assert.match(await A.textContent('#costs-form'), /Doctors and referrers are never paid/);
  const firstUse = await A.getAttribute('#co-used [data-use]', 'data-use');
  await A.click(`#co-used [data-use="${firstUse}"] [data-step="1"]`);
  await A.fill('#co-outside', '250'); await A.fill('#co-note', 'Vitamin D sent out');
  // someone other than the owner took it: their fee is typed for this booking, with its profit shown
  await A.selectOption('#co-who', 'me'); assert.ok(await A.isHidden('#co-fee-f'), 'no fee when I took it');
  const ratanId = (await db(A)).users.find((u) => u.phone === '9000000009').id;
  await A.selectOption('#co-who', `staff:${ratanId}`); assert.ok(await A.isVisible('#co-fee'));
  assert.match(await A.textContent('#co-profit'), /bill ₹[\d,]+ − other lab ₹250 = profit ₹/);
  await A.click('#costs-form [type=submit]'); assert.match(await A.textContent('#costs-form .form-error'), /Ratan Barman’s fee/);
  await A.fill('#co-fee', '60');
  await A.click('#costs-form [type=submit]'); await toastHas(A, /Costs saved/);
  await A.waitForSelector('.used-line');
  const dc = await db(A);
  const usedMoves = dc.inventory_moves.filter((m) => m.booking_id === b.id && m.reason === 'used');
  assert.ok(usedMoves.length >= 2 && usedMoves.every((m) => m.qty < 0 && m.lab_id === b.lab_id));
  assert.equal(usedMoves.find((m) => m.item_id === firstUse).qty, -2, 'the stepper added one');
  assert.ok(dc.bookings.find((x) => x.id === b.id).costs_checked_at);
  assert.equal(dc.bookings.find((x) => x.id === b.id).sample_fee, 60);
  assert.ok(dc.expenses.some((e) => e.booking_id === b.id && e.category === 'outsourced' && e.amount === 250));
  assert.match(await A.textContent('[data-act="costs"]'), /Change costs/);
  // last step: tell the patient
  await A.waitForSelector('.sheet-step [data-act="send"]');
  assert.match(decodeURIComponent(await A.getAttribute('.sheet-step [data-act="send"]', 'href')), /is ready/);
  const [wa] = await Promise.all([A.waitForEvent('popup'), A.click('.sheet-step [data-act="send"]')]); await wa.close();
  await A.waitForSelector('.step-done');
  const after = (await db(A)).bookings.find((x) => x.id === b.id);
  assert.equal(after.status, 'completed'); assert.ok(after.report_path); assert.ok(after.report_sent_at); assert.equal(after.admin_notes, 'Gate code 1234');
  // the report opens
  const [popup] = await Promise.all([A.waitForEvent('popup'), A.click('[data-report]')]);
  await popup.waitForURL(/^blob:/); await popup.close();
});

await test('today: take payment, upload and send straight from the rows; collector cash goes on the bill', async () => {
  let d = await db(A);
  const invOf = (b) => d.invoices.find((x) => x.booking_id === b.id);
  const waiting = d.bookings.filter((x) => x.status === 'sample_collected' && !x.report_path && (x.items || []).length);
  let b = waiting.find((x) => invOf(x) && invOf(x).payment_status !== 'paid') || waiting.find((x) => !invOf(x) && !Number(x.amount_collected));
  if (!b) b = waiting[0];
  if (!invOf(b)) { // billed with an advance, as at the blood draw
    await A.evaluate(async (id) => {
      const { api } = await import('./js/api/index.js'); const { todayISO } = await import('./js/ui.js');
      await api.createInvoice(id, { payments: [{ amount: 100, mode: 'Cash', paid_on: todayISO(), note: 'Advance at blood draw' }] });
    }, b.id);
    d = await db(A);
  }
  await nav(A, `#/admin?tab=pay&q=${b.booking_no}`);
  await A.waitForFunction(() => document.querySelectorAll('#td-list tbody tr').length === 1);
  assert.match(await A.textContent('#td-list [data-act="pay"]'), /Take ₹/);
  await A.click('#td-list [data-act="pay"]'); await A.waitForSelector('#pay-form');
  // a price changed after the blood was drawn: Change prices opens the bill, then the payment comes back with the new total
  const before = (await db(A)).invoices.find((x) => x.booking_id === b.id);
  await A.click('#pay-form ~ * [data-reprice], .modal [data-reprice]'); await A.waitForSelector('#invoice-form');
  const first = A.locator('#inv-lines [data-line="0"]');
  await first.fill(String(Number(await first.inputValue()) + 50)); await first.dispatchEvent('input');
  await A.click('#invoice-form [type=submit]'); await A.waitForSelector('#pay-form');
  const after = (await db(A)).invoices.find((x) => x.booking_id === b.id);
  assert.equal(Number(after.total), Number(before.total) + 50, 'the new price is on the bill');
  assert.equal(Number(await A.inputValue('#pay-amount')), Number(after.total) - Number(after.amount_paid || 0), 'the balance asked for is the new one');
  await A.click('#pay-form .pay-chip:has-text("UPI")'); await A.click('#pay-form [type=submit]'); await toastHas(A, /fully paid/);
  await A.click('[data-tab="upload"]');
  await A.waitForFunction(() => document.querySelectorAll('#td-list [data-act="upload"]').length === 1);
  await A.click('#td-list [data-act="upload"]'); await A.waitForSelector('#report-form');
  await A.setInputFiles('#rep-file', { name: 'cbc-report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await A.click('#report-form [type=submit]');
  await A.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.report_path, b.id, { polling: 100, timeout: 8000 });
  await A.waitForSelector('#costs-form'); await A.click('#costs-form [data-close]'); // later
  await A.waitForSelector('#costs-form', { state: 'detached' });
  await A.click('[data-tab="send"]');
  await A.waitForFunction(() => document.querySelectorAll('#td-list a[data-act="send"]').length === 1);
  const msg = decodeURIComponent(await A.getAttribute('#td-list a[data-act="send"]', 'href'));
  assert.ok(msg.includes(b.booking_no) && /is ready/.test(msg)); assert.doesNotMatch(msg, /Balance to pay/);
  const [wa] = await Promise.all([A.waitForEvent('popup'), A.click('#td-list a[data-act="send"]')]); await wa.close();
  await A.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.report_sent_at, b.id);
  // a home visit where the collector took the full amount: straight to Upload, and the money becomes the bill's payment
  d = await db(A);
  const cash = d.bookings.find((x) => x.status === 'sample_collected' && !x.report_path && !invOf(x) && Number(x.amount_collected) >= Number(x.total) && x.collected_mode && x.collected_mode !== 'Not paid');
  if (cash) {
    await nav(A, `#/admin?tab=upload&q=${cash.booking_no}`);
    await A.click('#td-list [data-act="upload"]'); await A.waitForSelector('#report-form');
    d = await db(A);
    const made = invOf(cash);
    assert.ok(made, 'bill made from the booking'); assert.equal(made.payment_status, 'paid');
    assert.equal(made.payments[0].note, 'Paid at the blood draw'); assert.equal(made.payments[0].mode, cash.collected_mode);
    await A.keyboard.press('Escape');
  }
});

await test('customer ghosted: close unpaid, blacklist, warning on walk-in, reopen', async () => {
  let d = await db(A);
  const invOf = (b) => d.invoices.find((x) => x.booking_id === b.id);
  const fits = (x) => !x.report_path && /^[6-9]\d{9}$/.test(x.phone || '') && (x.items || []).length && invOf(x)?.payment_status !== 'paid' && !Number(x.amount_collected);
  let b = d.bookings.find((x) => x.status === 'sample_collected' && fits(x));
  if (!b) { // take a confirmed one to sample taken, nothing paid
    b = d.bookings.find((x) => x.status === 'confirmed' && fits(x));
    await A.evaluate(async (id) => { const { api } = await import('./js/api/index.js'); await api.markCollected(id, {}); }, b.id);
    d = await db(A); b = d.bookings.find((x) => x.id === b.id);
  }
  if (!invOf(b)) {
    await A.evaluate(async (id) => {
      const { api } = await import('./js/api/index.js'); const { todayISO } = await import('./js/ui.js');
      await api.createInvoice(id, { payments: [{ amount: 100, mode: 'Cash', paid_on: todayISO(), note: 'Advance at blood draw' }] });
    }, b.id);
    d = await db(A);
  }
  const inv = invOf(b);
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('.status-more [data-act="unpaid"]'); await A.waitForSelector('#ghost-form');
  assert.match(await A.textContent('.modal .ghost-sum'), /Bill[\s\S]*Paid[\s\S]*Written off/);
  const before = d.bookings.filter((x) => x.id !== b.id && x.phone === b.phone && ['ghosted', 'no_show'].includes(x.status)).length;
  const paidSoFar = Number(invOf(b)?.amount_paid || 0);
  assert.equal(await A.isChecked('#ghost-form input[name="blacklist"]'), before > 0 || paidSoFar <= 0, 'blacklist is suggested only for repeats or when nothing was paid');
  if (!before) assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /First time for \+91/);
  await A.check('#ghost-form input[name="blacklist"]');
  await A.fill('#gh-reason', 'Not answering calls');
  await A.click('#ghost-form [type=submit]'); await toastHas(A, /blacklisted/);
  await hashIs(A, new RegExp(`#/admin/booking/${b.id}`)); await A.waitForSelector('.closed-note');
  d = await db(A);
  assert.equal(d.bookings.find((x) => x.id === b.id).status, 'ghosted');
  assert.equal(invOf(b).written_off, true);
  assert.ok(d.blacklist.some((x) => x.phone === b.phone));
  assert.match(await A.textContent('.badge.st-ghosted'), /Closed – unpaid/);
  assert.ok(!(await A.$('[data-act="unpaid"]')) && !(await A.$('[data-act="upload"]')), 'closed: no upload, no closing actions');
  assert.match(await A.textContent('.closed-note'), /Closed as unpaid/);
  // the invoice shows as written off, and it no longer counts as a balance due
  await nav(A, `#/admin/invoices?period=all&q=${inv.invoice_no}`);
  await A.waitForFunction(() => document.querySelectorAll('#iv-list tbody tr').length === 1);
  assert.match(await A.textContent('#iv-list tbody tr'), /Written off/);
  assert.ok(!(await A.$('#iv-list [data-paid]')));
  // Patients: the blacklist; walk-in: a warning for this number
  await nav(A, '#/admin/customers'); await A.waitForSelector('.black-list');
  assert.match(await A.textContent('.black-list'), new RegExp(b.phone));
  await nav(A, '#/admin/new'); await A.fill('#wk-phone', b.phone);
  await A.waitForSelector('#wk-black:not([hidden])');
  assert.match(await A.textContent('#wk-black'), /Blacklisted/);
  // they came back: reopen, balance due again, off the blacklist
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('.sheet-step [data-act="reopen"]'); await A.waitForSelector('#reopen-form');
  await A.click('#reopen-form [type=submit]'); await toastHas(A, /reopened/);
  await A.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.status === 'sample_collected', b.id);
  d = await db(A);
  assert.equal(invOf(b).written_off, false); assert.ok(!d.blacklist.some((x) => x.phone === b.phone));
});

await test('no-show: before the visit, the advance always kept, repeat history suggests the blacklist, reopen', async () => {
  let d = await db(A);
  const phone = '9123450002';
  const mk = () => A.evaluate(async (phone) => {
    const { api } = await import('./js/api/index.js'); const { todayISO } = await import('./js/ui.js');
    const it = (await api.listItems())[0];
    const b = await api.createBooking({ patient_name: 'Nobody Home', phone, collection_type: 'home', address: 'Ward 4, Falakata', slot_date: todayISO(), slot_time: '07:30 – 08:30 AM', items: [{ id: it.id, name: it.name, price: it.price, final: it.price }], subtotal: it.price, offer_discount: 0, home_charge: 0, total: it.price, status: 'confirmed' });
    await api.createInvoice(b.id, { payments: [{ amount: 100, mode: 'UPI', paid_on: todayISO(), note: 'Advance' }] });
    return b.id;
  }, phone);
  const first = await mk();
  await nav(A, `#/admin/booking/${first}`);
  await A.click('.status-more [data-act="noshow"]'); await A.waitForSelector('.modal-backdrop:not(.closing) #noshow-form');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /First time for \+91 9123450002/);
  assert.match(await A.textContent('.modal-backdrop:not(.closing) #noshow-form .noshow-advance'), /₹100 is kept as a no-show charge/);
  assert.ok(!(await A.$('.modal-backdrop:not(.closing) #noshow-form input[value="refund"]')), 'no refund option');
  assert.ok(!(await A.isChecked('.modal-backdrop:not(.closing) #noshow-form input[name="blacklist"]')), 'first time: not blacklisted by default');
  await A.click('.modal-backdrop:not(.closing) #noshow-form [type=submit]'); await toastHas(A, /no-show; ₹100 kept/);
  await A.waitForSelector('.badge.st-ghosted');
  assert.match(await A.textContent('.badge.st-ghosted'), /No-show/);
  assert.ok(!(await A.$('.status-more')) && !(await A.$('[data-act="upload"]')), 'closed: no closing actions, no upload');
  // a second missed visit from the same number: history shown, blacklist suggested
  const second = await mk();
  const secondNo = (await db(A)).bookings.find((x) => x.id === second).booking_no;
  await nav(A, `#/admin/booking/${second}`);
  await A.waitForFunction((no) => document.querySelector('.admin-head h1')?.textContent.includes(no), secondNo); // the new page, not the one just closed
  await A.click('.status-more [data-act="noshow"]'); await A.waitForSelector('.modal-backdrop:not(.closing) #noshow-form');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /2nd time for \+91 9123450002/);
  assert.ok(await A.isChecked('.modal-backdrop:not(.closing) #noshow-form input[name="blacklist"]'), 'repeat: blacklist ticked');
  await A.click('.modal-backdrop:not(.closing) #noshow-form [type=submit]'); await toastHas(A, /₹100 kept; \+91 9123450002 is blacklisted/);
  d = await db(A);
  const inv2 = d.invoices.find((i) => i.booking_id === second);
  assert.equal(inv2.amount_paid, 100); assert.equal(inv2.written_off, true);
  assert.ok(d.blacklist.some((x) => x.phone === phone && Number(x.amount_due) === 0));
  await nav(A, '#/admin/new'); await A.fill('#wk-phone', phone);
  await A.waitForSelector('#wk-black:not([hidden])');
  assert.match(await A.textContent('#wk-black'), /missed a booking/);
  // All, filtered to no-shows
  await nav(A, '#/admin?tab=all&st=no_show');
  await A.waitForFunction(() => document.querySelectorAll('#td-list tbody tr').length >= 2);
  // reopen: back to confirmed and off the blacklist
  await nav(A, `#/admin/booking/${second}`);
  await A.click('.sheet-step [data-act="reopen"]'); await A.waitForSelector('#reopen-form');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /Confirmed/);
  await A.click('#reopen-form [type=submit]'); await toastHas(A, /reopened/);
  await A.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.status === 'confirmed', second);
  assert.ok(!(await db(A)).blacklist.some((x) => x.phone === phone));
});

await test('confirm dialog: shows the booking and sets Referred by, or adds a new referrer', async () => {
  const d = await db(A);
  const b = d.bookings.find((x) => x.status === 'pending' && !x.referrer_id);
  const ref = d.referrers.find((r) => r.active !== false);
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('.sheet-step [data-act="confirm"]'); await A.waitForSelector('#confirm-form');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), new RegExp(b.patient_name));
  await A.selectOption('#cf-ref', ref.id);
  await A.click('#confirm-form [type=submit]'); await toastHas(A, new RegExp(`Confirmed.* · referred by ${ref.name}`));
  await A.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.status === 'confirmed', b.id);
  assert.equal((await db(A)).bookings.find((x) => x.id === b.id).referrer_id, ref.id);
  // from the queue, with a brand-new referrer
  const p2 = (await db(A)).bookings.find((x) => x.status === 'pending');
  if (!p2) return;
  await nav(A, `#/admin?tab=confirm&q=${p2.booking_no}`);
  await A.waitForFunction(() => document.querySelectorAll('#td-list tbody tr').length === 1);
  await A.click('#td-list [data-act="confirm"]'); await A.waitForSelector('#confirm-form');
  await A.selectOption('#cf-ref', 'new'); await A.waitForSelector('#referrer-form');
  await A.fill('#referrer-form [name="name"]', 'Dr Test Confirm');
  await A.click('#referrer-form [type=submit]');
  await A.waitForFunction(() => document.querySelector('#cf-ref')?.selectedOptions[0]?.textContent.includes('Dr Test Confirm'));
  await A.click('#confirm-form [type=submit]'); await toastHas(A, /referred by Dr Test Confirm/);
});

await test('walk-in booking for an existing customer shows in their dashboard', async () => {
  await nav(A, '#/admin/new');
  await A.click('#walkin [type=submit]');
  assert.match(await A.textContent('#wk-error'), /mobile number/);
  await A.fill('#wk-phone', '9876543210');
  await A.waitForSelector('#wk-match.ok');
  assert.equal(await A.inputValue('#wk-name'), 'Amit Kumar', 'name filled from the account');
  await A.fill('#wk-search', 'thyroid');
  await A.waitForSelector('#wk-results [data-add]');
  await A.click('#wk-results [data-add] >> nth=0');
  await A.fill('#wk-search', 'cbc'); await A.click('#wk-results [data-add="cbc"]');
  assert.equal(await A.$$eval('#wk-items li', (l) => l.length), 2);
  await A.selectOption('#wk-status', 'sample_collected');
  assert.equal(await A.isChecked('#wk-match [name=link_account]'), false, 'not linked until staff check with the patient');
  await A.check('#wk-match [name=link_account]');
  await A.click('#walkin [type=submit]');
  await hashIs(A, /#\/admin\/booking\//); await toastHas(A, /created/);
  const d = await db(A);
  const b = d.bookings.at(-1);
  const amit = d.users.find((u) => u.phone === '9876543210');
  assert.equal(b.user_id, amit.id); assert.equal(b.source, 'walkin'); assert.equal(b.status, 'sample_collected');
  assert.equal(b.items.length, 2); assert.ok(b.total > 0);
});

await test('catalogue: inline price edit and hide show up on the public site', async () => {
  await nav(A, '#/admin/tests');
  const countBefore = await A.textContent('#ct-count');
  await A.fill('#ct-q', 'vitamin d');
  await A.waitForFunction((c) => document.querySelector('#ct-count').textContent !== c, countBefore); // search is debounced
  const row = A.locator('tr[data-row="vitd"]');
  await row.locator('[data-field="price"]').fill('999'); await row.locator('[data-field="price"]').press('Enter');
  await toastHas(A, /saved/);
  await row.locator('.switch:has([data-field="active"])').click();
  await toastHas(A, /hidden from the site/);
  const d = await db(A);
  const it = d.items.find((i) => i.id === 'vitd');
  assert.equal(it.price, 999); assert.equal(it.active, false);
  await nav(A, '#/tests?q=vitamin%20d');
  assert.ok(!(await A.$('[data-cart-id="vitd"]')), 'hidden test not listed');
  await nav(A, '#/admin/tests'); await A.fill('#ct-q', 'vitamin d');
  await A.locator('tr[data-row="vitd"] .switch:has([data-field="active"])').click(); await toastHas(A, /is visible/);
  await nav(A, '#/test/vitd');
  // the running 15% vitamin offer applies on top of the new price: 999 − 15% = 849
  assert.match(await A.textContent('aside .price-now'), /849/);
});

await test('catalogue: add a test and a package, delete rules, bulk % change', async () => {
  await nav(A, '#/admin/tests');
  await A.click('[data-new="test"]'); await A.waitForSelector('.modal-backdrop:not(.closing) #item-form');
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) #item-form .form-error'), /name/);
  await A.fill('#it-name', 'lipid profile'); await A.fill('#it-price', '600'); await A.fill('#it-cat', 'Infections & Fever');
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) #item-form .form-error'), /already exists/, 'duplicate names are refused');
  await A.fill('#it-name', 'Scrub Typhus IgM'); await A.fill('#it-price', '600'); await A.fill('#it-mrp', '900'); await A.fill('#it-cat', 'Infections & Fever');
  await A.fill('#it-prep', 'No fasting needed');
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); await toastHas(A, /Scrub Typhus IgM saved/);
  let d = await db(A);
  const added = d.items.find((i) => i.name === 'Scrub Typhus IgM');
  assert.equal(added.id, 'scrub-typhus-igm'); assert.equal(added.category, 'Infections & Fever');

  await A.click('[data-new="package"]'); await A.waitForSelector('.modal-backdrop:not(.closing) #item-form');
  await A.fill('#it-name', 'Fever Plus'); await A.fill('#it-price', '1100');
  await A.fill('#inc-q', 'scrub'); await A.check('.modal-backdrop:not(.closing) #inc-list input[value="scrub-typhus-igm"]');
  await A.fill('#inc-q', 'cbc'); await A.check('.modal-backdrop:not(.closing) #inc-list input[value="cbc"]');
  assert.match(await A.textContent('#inc-worth'), /Separately these cost/);
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); await toastHas(A, /Fever Plus saved/);

  // a test inside a package can't be deleted
  await A.fill('#ct-q', 'scrub typhus');
  await A.click('[data-del="scrub-typhus-igm"]');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /part of Fever Plus/);
  await A.click('.modal [data-ok]');
  // delete the package, then the test
  await A.fill('#ct-q', 'fever plus'); await A.click('[data-del="fever-plus"]'); await A.click('.modal [data-ok]'); await toastHas(A, /Fever Plus deleted/);
  await A.fill('#ct-q', 'scrub typhus'); await A.click('[data-del="scrub-typhus-igm"]'); await A.click('.modal [data-ok]'); await toastHas(A, /Scrub Typhus IgM deleted/);

  // +10% on one category, rounded to ₹10
  d = await db(A);
  const before = d.items.filter((i) => i.category === 'Thyroid').map((i) => [i.id, i.price]);
  await A.fill('#ct-q', '');
  await A.click('[data-bulk]'); await A.selectOption('#bk-scope', 'cat:Thyroid'); await A.fill('#bk-pct', '10');
  assert.match(await A.textContent('#bk-preview'), new RegExp(`${before.length} item`));
  await A.click('#bulk-form [type=submit]'); await toastHas(A, /prices updated/);
  d = await db(A);
  for (const [id, old] of before) assert.equal(d.items.find((i) => i.id === id).price, Math.round((old * 1.1) / 10) * 10);
  assert.ok(d.items.find((i) => i.id === before[0][0]).name, 'other fields kept');
});

await test('offers: create a secret coupon, use it, switch it off', async () => {
  await nav(A, '#/admin/offers'); await A.waitForSelector('.offer-admin-list');
  await A.click('[data-new="coupon"]'); await A.waitForSelector('#offer-form');
  // let the dialog finish opening (it moves focus into itself) before typing, or CI can type into a field that is then reset
  await A.waitForFunction(() => document.activeElement?.closest('.modal'), null, { polling: 50, timeout: 5000 });
  await A.fill('#of-title', 'Staff family 30%'); await A.fill('#of-code', 'first100'); await A.fill('#of-value', '30');
  assert.equal(await A.inputValue('#of-code'), 'first100');
  await A.click('#offer-form [type=submit]');
  assert.match(await A.textContent('#offer-form .form-error'), /already used/);
  await A.fill('#of-code', 'staff30'); await A.fill('#of-max', '300');
  await A.selectOption('#of-applies', 'selected'); await A.fill('#of-items-q', 'lipid'); await A.check('#of-items input[value="lipid"]');
  await A.click('#offer-form [type=submit]'); await toastHas(A, /Staff family 30% saved/);
  assert.match(await A.textContent('.offer-admin-list'), /STAFF30/);

  // a customer uses it
  const c = await page();
  await c.goto(BASE + '#/test/lipid'); await c.click('aside [data-cart-id="lipid"]');
  await c.evaluate((offers) => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.offers = offers; localStorage.setItem('td_demo_v5', JSON.stringify(d)); }, (await db(A)).offers);
  await c.goto(BASE + '#/cart'); await c.reload(); await c.waitForSelector('#coupon-form');
  await c.fill('#coupon-form input', 'staff30'); await c.click('#coupon-form button');
  await c.waitForSelector('.coupon-applied');
  assert.ok(!(await c.$('[data-apply="STAFF30"]')), 'secret coupon not advertised');
  await c.context().close();

  // switch off
  const id = (await db(A)).offers.find((o) => o.coupon_code === 'STAFF30').id;
  await A.click(`.switch:has([data-toggle="${id}"])`); await toastHas(A, /switched off/);
  assert.equal((await db(A)).offers.find((o) => o.id === id).active, false);
});

await test('customers: reset password lets the customer log in with the new one', async () => {
  await nav(A, '#/admin/customers');
  await A.fill('#cu-q', '9876543210');
  await A.waitForFunction(() => document.querySelectorAll('.admin-table tbody tr').length === 1);
  await A.click('[data-reset]'); await A.fill('#rp-pass', 'fresh123'); await A.click('.modal [data-do]');
  await A.waitForSelector('.modal .btn-wa');
  assert.match(decodeURIComponent(await A.getAttribute('.modal .btn-wa', 'href')), /New password: fresh123/);
  const users = (await db(A)).users;
  const c = await page();
  await c.goto(BASE); await c.waitForSelector('.hero'); await c.evaluate((u) => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.users = u; localStorage.setItem('td_demo_v5', JSON.stringify(d)); }, users);
  await c.reload(); await login(c, '9876543210', 'fresh123');
  await c.context().close();
});

await test('settings: free-above rule and lab name reach the site', async () => {
  await nav(A, '#/admin/settings');
  await A.check('input[name="free_rule"][value="above"]'); await A.fill('input[name="free_above"]', '999');
  await A.fill('#st-lab_name', 'Talukder Diagnostics Lab');
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.match(await A.textContent('#site-header .brand-name'), /Talukder Diagnostics Lab/);
  const s = (await db(A)).settings;
  assert.equal(s.free_home_collection_above, 999);
  // validation
  await A.fill('#st-phone', '12345'); await A.click('#settings-form [type=submit]');
  assert.match(await A.textContent('#st-error'), /valid 10-digit phone/);
  await A.fill('#st-phone', '9800000000');
  await A.check('input[name="free_rule"][value="always"]'); await A.fill('#st-lab_name', "Talukder's Diagnostics");
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.free_home_collection_above, 0);
});

await test('invoice: create from a booking with an edited price, extra discount and payment; print page', async () => {
  let d = await db(A);
  const b = d.bookings.find((x) => !x.invoice_id && x.status !== 'cancelled' && x.items.length >= 1 && x.user_id);
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('[data-act="edit_bill"]'); await A.waitForSelector('#invoice-form');
  assert.equal(await A.$$eval('#inv-lines li', (l) => l.length), b.items.length);
  // charge ₹10 less on the first line; add an ESR done at the visit
  const first = A.locator('#inv-lines [data-line="0"]');
  const charged = Number(await first.inputValue()) - 10;
  await first.fill(String(charged));
  await A.fill('#inv-q', 'esr'); await A.click('#inv-results [data-add="esr"]');
  assert.equal(await A.$$eval('#inv-lines li', (l) => l.length), b.items.length + 1);
  // extra discount needs a reason; a payment needs a mode
  await A.fill('#inv-disc', '50');
  await A.click('#invoice-form [type=submit]');
  assert.match(await A.textContent('#invoice-form .form-error'), /reason/);
  await A.fill('#inv-note', 'Regular patient');
  // an advance at the blood draw; the note fills itself in
  const autoNote = !(await A.inputValue('#inv-pnote')); // a home visit pre-fills "Collected at home visit" instead
  await A.fill('#inv-paid', '200');
  const note = await A.inputValue('#inv-pnote');
  if (autoNote) assert.equal(note, 'Advance at blood draw');
  await A.selectOption('#inv-mode', '');
  await A.click('#invoice-form [type=submit]');
  assert.match(await A.textContent('#invoice-form .form-error'), /How was it paid/);
  await A.selectOption('#inv-mode', 'UPI');
  assert.match(await A.textContent('#inv-due'), /₹/);
  const shown = await A.textContent('#inv-total');
  await A.click('#invoice-form [type=submit]'); await toastHas(A, /created/);
  await A.waitForSelector('#bill-box a[href^="#/invoice/"]'); // the bill stays on the booking page
  await A.click('#bill-box a[href^="#/invoice/"]');
  await hashIs(A, /#\/invoice\//); await A.waitForSelector('.invoice-sheet');
  d = await db(A);
  const inv = d.invoices.find((i) => i.booking_id === b.id);
  const esr = d.items.find((i) => i.id === 'esr');
  const lines = b.items.reduce((s, l) => s + l.final, 0) - 10 + esr.price;
  const before = lines - Math.min(b.coupon_discount || 0, lines);
  assert.equal(inv.extra_discount, 50); assert.equal(inv.total, before - 50 + (b.home_charge || 0));
  assert.equal(inv.payment_status, 'partial'); assert.equal(inv.amount_paid, 200); assert.equal(inv.discount_note, 'Regular patient');
  assert.deepEqual([inv.payments.length, inv.payments[0].mode, inv.payments[0].note], [1, 'UPI', note]);
  assert.equal(d.bookings.find((x) => x.id === b.id).items.length, b.items.length, 'booking lines unchanged');
  // the printed page
  const sheet = await A.textContent('.invoice-sheet');
  assert.ok(sheet.includes(shown.trim()), `total ${shown} on the sheet`);
  assert.match(sheet, /Rupees .* Only/); assert.match(sheet, /Regular patient/); assert.match(sheet, new RegExp(inv.invoice_no));
  assert.match(await A.textContent('.inv-stamp'), /Part paid/);
  assert.ok(sheet.includes(note)); assert.match(sheet, /payable when you collect the report/);
  assert.ok(await A.isVisible('[data-print]'));
  assert.match(decodeURIComponent(await A.getAttribute('.invoice-tools .btn-wa', 'href')), new RegExp(`${inv.invoice_no}[\\s\\S]*Paid ₹200 · balance`));
  assert.ok(!(await A.$('[data-delete]')), 'invoices with payments have no delete button');
  // the balance, when the report is collected
  await A.click('.invoice-tools [data-paid]'); await A.waitForSelector('#pay-form');
  assert.equal(Number(await A.inputValue('#pay-amount')), inv.total - 200);
  assert.equal(await A.inputValue('#pay-note'), 'Balance at report pickup');
  await A.click('#pay-form .pay-chip:has-text("Cash")');
  await A.click('#pay-form [type=submit]'); await toastHas(A, /fully paid/);
  await A.waitForFunction(() => /^Paid$/i.test(document.querySelector('.inv-stamp')?.textContent.trim()));
  const full = (await db(A)).invoices.find((i) => i.id === inv.id);
  assert.equal(full.payment_status, 'paid'); assert.deepEqual(full.payments.map((x) => x.mode), ['UPI', 'Cash']);
  assert.ok(!(await A.$('.invoice-tools [data-paid]')), 'nothing left to record');
  ctx.inv = full;
});

await test('invoices list: filters, totals, record payment, CSV', async () => {
  await nav(A, '#/admin/invoices?period=all');
  await A.waitForSelector('#iv-list tbody tr');
  const all = (await db(A)).invoices;
  assert.match(await A.textContent('#iv-count'), new RegExp(`^${all.length} invoice`));
  await A.click('[data-pay="due"]');
  const unpaid = all.filter((i) => i.payment_status !== 'paid' && !i.written_off); // written off (unpaid / no-show) isn't due
  await A.waitForFunction((n) => document.querySelectorAll('#iv-list tbody tr').length === n || (n === 0 && document.querySelector('#iv-list .empty')), unpaid.length);
  assert.match(A.url(), /pay=due/);
  // make one unpaid invoice for the test if the demo data has none
  if (!unpaid.length) {
    await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); Object.assign(d.invoices[0], { payments: [], amount_paid: 0, payment_status: 'unpaid', payment_mode: '' }); localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
    await nav(A, '#/admin/invoices?period=all&pay=due');
  }
  const id = await A.getAttribute('#iv-list [data-paid] >> nth=0', 'data-paid');
  const before = (await db(A)).invoices.find((i) => i.id === id);
  const balance = before.total - (before.amount_paid || 0);
  await A.click(`[data-paid="${id}"]`); await A.waitForSelector('#pay-form');
  await A.fill('#pay-amount', String(balance + 1)); await A.click('#pay-form [type=submit]');
  assert.match(await A.textContent('#pay-form .form-error'), /more than the balance/);
  await A.fill('#pay-amount', String(balance)); await A.click('#pay-form .pay-chip:has-text("UPI")');
  await A.click('#pay-form [type=submit]'); await toastHas(A, /fully paid/);
  const after = (await db(A)).invoices.find((i) => i.id === id);
  assert.equal(after.payment_status, 'paid'); assert.equal(after.payments.at(-1).mode, 'UPI'); assert.equal(after.payments.at(-1).amount, balance);
  await A.waitForFunction((x) => !document.querySelector(`[data-paid="${x}"]`), id);
  // search
  await A.click('[data-pay="all"]'); await A.fill('#iv-q', ctx.inv.invoice_no);
  await A.waitForFunction(() => document.querySelectorAll('#iv-list tbody tr').length === 1);
  // CSV
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('[data-csv]')]);
  const csv = await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  assert.match(csv, /^\ufeffInvoice,Date,Booking/); assert.match(csv, new RegExp(ctx.inv.invoice_no));
  // custom dates far in the past: nothing
  await A.fill('#iv-q', ''); await A.click('[data-period="custom"]');
  await A.fill('#iv-from', '2001-01-01'); await A.fill('#iv-to', '2001-01-31'); await A.locator('#iv-to').dispatchEvent('change');
  await A.waitForSelector('#iv-list .empty');
});

await test('unpaid invoice can be deleted and the booking billed again; customer sees only their own', async () => {
  const d = await db(A);
  const b = d.bookings.find((x) => !x.invoice_id && x.status !== 'cancelled' && x.user_id === d.users.find((u) => u.phone === '9876543210').id)
    || d.bookings.find((x) => !x.invoice_id && x.status !== 'cancelled');
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('[data-act="edit_bill"]'); await A.waitForSelector('#invoice-form');
  await A.click('[data-pay-none]');
  await A.click('#invoice-form [type=submit]'); await toastHas(A, /created/);
  await A.click('#bill-box a[href^="#/invoice/"]'); await hashIs(A, /#\/invoice\//); await A.waitForSelector('.invoice-sheet');
  assert.match(await A.textContent('.inv-stamp'), /Unpaid/);
  const invId = (await A.evaluate(() => location.hash)).split('/').pop();
  await A.click('[data-delete]'); await A.click('.modal [data-ok]');
  await hashIs(A, /#\/admin\/booking\//); await A.waitForSelector('[data-act="edit_bill"]');
  assert.ok(!(await db(A)).invoices.some((i) => i.id === invId));
  // another customer can't open someone else's invoice
  const c = await page();
  await c.goto(BASE); await c.waitForSelector('.hero');
  await c.evaluate((data) => localStorage.setItem('td_demo_v5', data), JSON.stringify({ ...(await db(A)), session: null }));
  await c.reload(); await login(c, '9876543210', 'fresh123');
  const amit = (await db(c)).users.find((u) => u.phone === '9876543210');
  const others = (await db(c)).invoices.find((i) => i.user_id && i.user_id !== amit.id);
  await nav(c, `#/invoice/${others.id}`);
  assert.match(await c.textContent('#app'), /Invoice not found/);
  const mine = (await db(c)).invoices.find((i) => i.user_id === amit.id);
  if (mine) {
    await nav(c, `#/invoice/${mine.id}`); await c.waitForSelector('.invoice-sheet');
    assert.ok(!(await c.$('[data-edit]')) && !(await c.$('[data-paid]')), 'customers get no admin buttons');
    assert.ok(await c.isVisible('[data-print]'));
  }
  await c.context().close();
});

await test('settings: labs editor adds a lab that customers can then pick; contact page shows every lab', async () => {
  await nav(A, '#/admin/settings');
  await A.waitForSelector('#st-labs [data-lab-row="falakata"]');
  await A.click('[data-add-l]');
  await A.click('#settings-form [type=submit]');
  await A.waitForSelector('#st-error:not([hidden])');
  assert.match(await A.textContent('#st-error'), /name and an address/);
  await A.fill('#lb-name-2', 'Birpara'); await A.fill('#lb-address-2', 'Birpara Chowpathi, Alipurduar');
  await A.click('#settings-form [type=submit]');
  await toastHas(A, /Settings saved/);
  const labs = (await db(A)).settings.labs;
  assert.deepEqual(labs.map((l) => l.id), ['falakata', 'jateswar', 'birpara']);
  await nav(A, '#/contact');
  assert.equal(await A.$$eval('.lab-card', (c) => c.length), 3);
  assert.match(await A.textContent('.lab-cards'), /Birpara Chowpathi/);
  assert.ok(await A.$('.lab-card[data-lab="jateswar"] a[href*="destination=26.6037297%2C89.1414483"]'), 'directions to the exact pin');
  // remove it again (asks first)
  await nav(A, '#/admin/settings');
  await A.click('[data-lab-row="birpara"] [data-del-l]');
  await A.click('.modal [data-ok]');
  await A.waitForFunction(() => !document.querySelector('[data-lab-row="birpara"]'));
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.labs.length, 2);
});

await test('Google reviews: key in settings → live reviews with author and Google Maps credit; own quotes when Google fails', async () => {
  const calls = [];
  let fail = false; let noTexts = false;
  await A.route('https://places.googleapis.com/**', async (r) => {
    const req = r.request();
    calls.push({ url: req.url(), key: req.headers()['x-goog-api-key'], mask: req.headers()['x-goog-fieldmask'], body: req.postData() });
    if (fail) return r.fulfill({ status: 429, body: '{}' });
    if (req.url().endsWith('places:searchText')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ places: [{ id: 'ChIJtest123' }] }) });
    if (noTexts) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'ChIJtest123', rating: 5, userRatingCount: 28, googleMapsUri: 'https://maps.google.com/?cid=1' }) });
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({
      id: 'ChIJtest123', rating: 4.8, userRatingCount: 132, googleMapsUri: 'https://maps.google.com/?cid=1',
      reviews: [
        { rating: 5, relativePublishTimeDescription: 'a week ago', text: { text: 'Quick home collection <b>and</b> report on time.' }, authorAttribution: { displayName: 'Real Patient', uri: 'https://www.google.com/maps/contrib/1', photoUri: 'https://lh3.googleusercontent.com/a/x' }, googleMapsUri: 'https://www.google.com/maps/reviews/1' },
        { rating: 4, relativePublishTimeDescription: '2 months ago', text: { text: 'Polite staff.' }, authorAttribution: { displayName: 'Second Patient', uri: 'javascript:alert(1)' } },
        { rating: 5, text: { text: '' }, authorAttribution: { displayName: 'Stars only' } },
      ] }) });
  });
  await A.route('https://lh3.googleusercontent.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: '' }));
  await nav(A, '#/admin/settings');
  await A.fill('#st-google_api_key', 'AIza-test-key');
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.google_api_key, 'AIza-test-key');
  // Settings → Test key asks Google with the typed key and says what came back
  await A.click('[data-g-test]'); await A.waitForSelector('#g-test-out[data-state="ok"]');
  assert.match(await A.textContent('#g-test-out'), /accepts the key: 4\.8 ★ from 132 reviews, 2 shown/);
  fail = true; await A.click('[data-g-test]'); await A.waitForSelector('#g-test-out[data-state="error"]'); fail = false;
  assert.match(await A.textContent('#g-test-out'), /daily limit/);
  calls.length = 0;
  await A.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('td_place_id:')).forEach((k) => localStorage.removeItem(k)));
  await nav(A, '#/');
  await A.locator('#reviews').scrollIntoViewIfNeeded();
  await A.waitForSelector('#reviews .g-review');
  assert.equal(await A.$$eval('#reviews .g-review', (x) => x.length), 2, 'reviews without text are left out');
  const txt = await A.textContent('#reviews');
  assert.match(txt, /Quick home collection <b>and<\/b> report on time\./, 'review text is shown as text, never as HTML');
  assert.match(txt, /Real Patient/); assert.match(txt, /a week ago/); assert.match(txt, /4\.8.*132 reviews/); assert.match(txt, /Reviews from Google Maps/);
  assert.equal(await A.getAttribute('#reviews .g-review a[href*="contrib"]', 'rel'), 'noopener nofollow');
  assert.equal(await A.$('#reviews a[href^="javascript"]'), null, 'unsafe author links are dropped');
  const [search, details] = calls;
  assert.match(search.url, /places:searchText$/); assert.equal(search.mask, 'places.id', 'the lookup asks for the ID only (free)');
  assert.match(JSON.parse(search.body).textQuery, /TALUKDER'S DIAGNOSTICS.*Falakata/);
  assert.match(details.url, /\/places\/ChIJtest123\?/); assert.equal(details.key, 'AIza-test-key'); assert.match(details.mask, /reviews/);
  // the place ID is kept, so the next visit makes one call only
  calls.length = 0;
  await nav(A, '#/'); await A.locator('#reviews').scrollIntoViewIfNeeded(); await A.waitForSelector('#reviews .g-review');
  assert.equal(calls.length, 1); assert.match(calls[0].url, /\/places\/ChIJtest123/);
  // Google fails (e.g. the day's quota is used up): the lab's own quotes stay, or the section goes
  fail = true;
  await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings.testimonials = [{ name: 'Own Quote', text: 'Asked and agreed.', rating: 5 }]; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await A.reload(); await A.waitForSelector('#reviews');
  await A.locator('#reviews').scrollIntoViewIfNeeded(); await A.waitForTimeout(600);
  assert.match(await A.textContent('#reviews'), /Own Quote/); assert.equal(await A.$('#reviews .g-review'), null);
  // Google gives the rating but no review texts: the own quotes stay, with the real Google rating under them
  fail = false; noTexts = true;
  await A.reload(); await A.waitForSelector('#reviews'); await A.locator('#reviews').scrollIntoViewIfNeeded();
  await A.waitForFunction(() => /28 Google reviews/.test(document.querySelector('#reviews')?.textContent || ''));
  assert.match(await A.textContent('#reviews'), /Own Quote[\s\S]*5\.0 ★ from 28 Google reviews · Read them on Google Maps/);
  noTexts = false; fail = true;
  await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings.testimonials = []; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await A.reload(); await A.waitForSelector('.hero h1');
  await A.locator('#contact').scrollIntoViewIfNeeded();
  await A.waitForFunction(() => !document.querySelector('#reviews'));
  // switch it off again
  await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings.google_api_key = ''; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await A.reload(); await A.waitForSelector('.hero h1');
  await A.unroute('https://places.googleapis.com/**'); await A.unroute('https://lh3.googleusercontent.com/**');
});

await test('live admin lists: a change in another tab shows up without reloading; a new booking is announced', async () => {
  await nav(A, '#/admin?tab=all');
  await A.waitForSelector('.admin-table tbody tr');
  const other = await A.context().newPage();
  await other.goto(BASE + '#/admin'); await other.waitForSelector('.admin-head');
  // the other tab adds a booking (a copy of the first, with a new id and name) and changes one
  const before = await A.$$eval('.admin-table tbody tr', (r) => r.length);
  await other.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('td_demo_v5'));
    const b = { ...d.bookings[0], id: 'live-test-1', booking_no: 'TD-LIVE1', patient_name: 'Live Update Patient', status: 'pending', created_at: new Date().toISOString(), slot_date: new Date().toISOString().slice(0, 10) };
    d.bookings.push(b);
    localStorage.setItem('td_demo_v5', JSON.stringify(d));
  });
  await toastHas(A, /New booking: Live Update Patient/);
  await A.waitForFunction((n) => document.querySelectorAll('.admin-table tbody tr').length === n + 1, before);
  assert.match(A.url(), /tab=all/, 'tab kept');
  // while typing in the search box, nothing jumps: a "Refresh" pill appears instead
  await A.click('#td-q'); await A.keyboard.type('Live Upd');
  await other.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.bookings.find((x) => x.id === 'live-test-1').patient_name = 'Live Update Renamed'; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await A.waitForSelector('.live-pill');
  assert.equal(await A.inputValue('#td-q'), 'Live Upd', 'what was typed is kept');
  await A.click('.live-pill button');
  await A.waitForFunction(() => !document.querySelector('.live-pill') && /Live Update Renamed/.test(document.querySelector('.admin-table')?.textContent || ''));
  // a half-filled form is never redrawn away, even after focus has left it
  await nav(A, '#/admin/booking/live-test-1'); await openDetails(A);
  await A.fill('#adm-notes', 'Unsaved note'); await A.click('.admin-head h1');
  await other.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.bookings.find((x) => x.id === 'live-test-1').status = 'confirmed'; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await A.waitForSelector('.live-pill');
  assert.equal(await A.inputValue('#adm-notes'), 'Unsaved note');
  await other.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.bookings = d.bookings.filter((x) => x.id !== 'live-test-1'); localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await other.close();
  await nav(A, '#/admin');
});

await test('settings: the partner-lab section on the home page can be hidden and shown again', async () => {
  await nav(A, '#/');
  await A.waitForSelector('#partner');
  assert.match(await A.textContent('#partner'), /GD Labs/);
  assert.match(await A.textContent('#partner'), /NABL/);
  assert.equal(await A.getAttribute('#partner a[href^="https://gd-lab.com"]', 'rel'), 'noopener');
  await nav(A, '#/admin/settings');
  await A.uncheck('[name=partner_show]');
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.partner.show, false);
  assert.equal((await db(A)).settings.partner.name, 'GD Labs', 'the rest of the partner details are kept');
  await nav(A, '#/');
  await A.waitForSelector('.hero h1');
  assert.equal(await A.$('#partner'), null);
  assert.equal(await A.$('.hero-trust'), null);
  await nav(A, '#/admin/settings');
  await A.check('[name=partner_show]');
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.partner.show, true);
});

await test('customers: make a customer a phlebotomist for Jateswar, then a customer again', async () => {
  await nav(A, '#/admin/customers');
  await A.fill('#cu-q', '9876543210');
  await A.waitForFunction(() => document.querySelectorAll('#cu-list tbody tr').length === 1);
  await A.click('#cu-list [data-role]');
  await A.selectOption('#rl-lab', 'jateswar');
  await A.click('.modal [data-promote]');
  await toastHas(A, /is now a phlebotomist/);
  let amit = (await db(A)).users.find((u) => u.phone === '9876543210');
  assert.equal(amit.role, 'collector'); assert.equal(amit.lab_id, 'jateswar');
  assert.match(await A.textContent('#cu-list'), /Phlebotomist · Jateswar/);
  await A.click('#cu-list [data-role]');
  await A.click('.modal [data-demote]');
  await toastHas(A, /customer again/);
  amit = (await db(A)).users.find((u) => u.phone === '9876543210');
  assert.equal(amit.role, 'customer'); assert.equal(amit.lab_id, '');
});

await test('routes: assign a home visit, reorder, open the route in Maps; booking page shows the collector', async () => {
  // a fresh unassigned home visit today at Falakata
  await A.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('td_demo_v5'));
    const src = d.bookings.find((b) => b.collection_type === 'home');
    d.bookings.push({ ...src, id: 'route-test', booking_no: 'TD9001', patient_name: 'Route Tester', lab_id: 'falakata', collector_id: null, route_order: null, status: 'confirmed', collected_at: null, slot_date: new Date(Date.now() + 19800000).toISOString().slice(0, 10), address: 'Ward 9, Falakata', lat: 26.52, lng: 89.2 });
    localStorage.setItem('td_demo_v5', JSON.stringify(d));
  });
  await A.reload();
  await nav(A, '#/admin/routes?lab=falakata');
  await A.waitForSelector('[data-stop="route-test"] [data-assign]');
  const ratan = (await db(A)).users.find((u) => u.phone === '9000000009');
  await A.selectOption('[data-stop="route-test"] [data-assign]', ratan.id);
  await toastHas(A, /Added to Ratan Barman/);
  await A.waitForSelector(`[data-collector="${ratan.id}"] [data-stop="route-test"]`);
  const order = () => A.$$eval(`[data-collector="${ratan.id}"] .stop:not(.stop-done)`, (els) => els.map((e) => e.dataset.stop));
  let ids = await order();
  assert.equal(ids[ids.length - 1], 'route-test', 'new stop goes last');
  if (ids.length > 1) {
    await A.click('[data-stop="route-test"] [data-move="-1"]');
    await A.waitForFunction(([cid]) => { const s = [...document.querySelectorAll(`[data-collector="${cid}"] .stop:not(.stop-done)`)].map((e) => e.dataset.stop); return s[s.length - 2] === 'route-test'; }, [ratan.id]);
    ids = await order();
    const d = await db(A);
    assert.deepEqual(ids, d.bookings.filter((b) => ids.includes(b.id)).sort((a, b) => a.route_order - b.route_order).map((b) => b.id));
  }
  const href = await A.getAttribute(`[data-collector="${ratan.id}"] a[href*="google.com/maps/dir"]`, 'href');
  assert.match(href, /origin=26\.5210756%2C89\.2009618/, 'the route starts at the lab’s exact pin');
  assert.match(href, /26\.52%2C89\.2/, 'exact location used for the stop');
  await nav(A, '#/admin/booking/route-test'); await openDetails(A);
  assert.equal(await A.$eval('#bk-collector', (s) => s.selectedOptions[0].textContent), 'Ratan Barman · Falakata');
  const fieldBox = await A.$eval('#bk-collector', (s) => s.closest('dl, section').getBoundingClientRect().height);
  await A.selectOption('#bk-collector', '');
  await toastHas(A, /Phlebotomist removed/);
  // the change says it saved, over the end of the field: nothing below it moves
  await A.waitForSelector('#bk-collector + .save-state[data-state="ok"]');
  assert.match(await A.textContent('#bk-collector + .save-state'), /Saved/);
  assert.equal(await A.$eval('#bk-collector', (s) => s.closest('dl, section').getBoundingClientRect().height), fieldBox);
  assert.equal(await A.$eval('#bk-collector', (s) => s.disabled), false);
  assert.equal((await db(A)).bookings.find((b) => b.id === 'route-test').collector_id, null);
  await A.selectOption('#bk-collector', ratan.id);
  await toastHas(A, /Assigned to Ratan Barman/);
});

await test('collector app: sees only own route, marks a visit collected with payment, admin sees it', async () => {
  const c = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await c.goto(BASE);
  await c.evaluate((data) => localStorage.setItem('td_demo_v5', data), JSON.stringify({ ...(await db(A)), session: null }));
  await c.reload();
  await nav(c, '#/login'); await c.fill('#f-phone', '9000000009'); await c.fill('#f-pass', 'collect123'); await c.click('#auth-form [type=submit]');
  await hashIs(c, /#\/collector$/);
  await c.waitForSelector('[data-visit="route-test"]');
  const d = await db(c);
  const ratan = d.users.find((u) => u.phone === '9000000009');
  const shown = await c.$$eval('[data-visit]', (els) => els.map((e) => e.dataset.visit));
  assert.ok(shown.every((id) => d.bookings.find((b) => b.id === id).collector_id === ratan.id), 'only own visits');
  assert.ok(await c.$('[data-visit="route-test"] a[href*="google.com/maps/dir"]'), 'navigate button');
  assert.ok(await c.$('[data-visit="route-test"] a[href*="wa.me"]'), 'on my way button');
  assert.ok(await c.$('.route-links a[href*="origin=26.5210756"]'), 'full route');
  assert.equal(await c.$$eval('.visit-next', (e) => e.length), 1, 'the first stop is marked up next');
  assert.match(await c.textContent('#cl-bag'), /Needles\s*×\d/, 'what to carry, from the tests booked');
  assert.ok(await c.$('[data-visit="route-test"] .visit-problem[href*="wa.me"]'), 'can’t collect: tell the lab');
  assert.ok(!(await c.$('.cart-btn')), 'no cart for staff');
  const cash = async () => Number((await c.textContent('#cl-sum')).match(/₹([\d,]+)/)[1].replace(/,/g, ''));
  const cashBefore = await cash();
  await c.click('[data-collect="route-test"]');
  await c.click('.modal .pay-chip:has(input[value="UPI"])');
  await c.fill('#cl-amount', '450');
  await c.click('#collect-form [type=submit]');
  await toastHas(c, /Marked collected/);
  const b = (await db(c)).bookings.find((x) => x.id === 'route-test');
  assert.equal(b.status, 'sample_collected'); assert.equal(b.amount_collected, 450); assert.equal(b.collected_mode, 'UPI');
  assert.match(await c.textContent('[data-visit="route-test"]'), /₹450.*UPI/s);
  assert.equal(await cash(), cashBefore + 450, 'the cash in hand adds what was just taken');
  await c.click('[data-day="later"]'); await c.waitForSelector('#cl-days [data-day="later"][aria-selected="true"]');
  assert.match(c.url(), /day=later/);
  await c.click('[data-tab="earnings"]'); await c.waitForSelector('#cl-earn');
  assert.match(await c.textContent('#cl-earn'), /Still to get from the lab/);
  // collectors can't open the admin panel
  await nav(c, '#/admin');
  assert.match(await c.textContent('#app'), /Admins only/);
  // admin sees what was collected
  await A.evaluate((data) => localStorage.setItem('td_demo_v5', data), JSON.stringify({ ...(await db(c)), session: (await db(A)).session }));
  await A.reload();
  await nav(A, '#/admin/booking/route-test');
  assert.match(await A.textContent('.detail-facts'), /Sample taken.*by Ratan Barman.*₹450.*UPI/s);
  await c.context().close();
});

await test('referrers: add a pharmacy, pick it on a walk-in, type another name, add a new one from the booking and the walk-in, hide one from the list', async () => {
  await nav(A, '#/admin/referrals?tab=list');
  await A.waitForSelector('[data-referrer]');
  assert.ok(await A.isHidden('[data-csv]'), 'no CSV on the list tab');
  await A.click('.admin-actions [data-add-ref]');
  await A.click('#referrer-form [type=submit]');
  assert.match(await A.textContent('#referrer-form .form-error'), /name/);
  assert.ok(await A.isVisible('#rr-nmc'), 'NMC note for doctors');
  await A.click('#referrer-form label.pay-chip:has(input[value="pharmacy"])');
  assert.ok(await A.isHidden('#rr-nmc'), 'no NMC note for pharmacies');
  await A.fill('#rr-name', 'Roy Medicos'); await A.fill('#rr-place', 'College Para, Falakata'); await A.fill('#rr-phone', '12345');
  assert.equal(await A.$('#rr-pct'), null, 'no incentive % (incentives are decided from profit)');
  await A.click('#referrer-form [type=submit]');
  assert.match(await A.textContent('#referrer-form .form-error'), /10-digit/);
  await A.fill('#rr-phone', '9800033333');
  await A.click('#referrer-form [type=submit]'); await toastHas(A, /Roy Medicos added/);
  await A.waitForFunction(() => [...document.querySelectorAll('[data-referrer]')].some((r) => r.textContent.includes('Roy Medicos')));
  const roy = (await db(A)).referrers.find((d) => d.name === 'Roy Medicos');
  assert.deepEqual([roy.kind, roy.phone], ['pharmacy', '9800033333']);
  // a phlebotomist can be a referrer; the lab's real ones are on the list
  const d0 = await db(A);
  assert.ok(d0.referrers.some((r) => r.name === 'Sourav Shil' && r.kind === 'phlebotomist'));
  assert.ok(d0.referrers.some((r) => r.name === 'Radha Rani Medical' && r.kind === 'pharmacy'));
  await A.click('.admin-actions [data-add-ref]'); await A.click('#referrer-form label.pay-chip:has(input[value="phlebotomist"])');
  await A.fill('#rr-name', 'Test Phlebo'); await A.click('#referrer-form [type=submit]'); await toastHas(A, /Test Phlebo added/);
  assert.equal((await db(A)).referrers.find((r) => r.name === 'Test Phlebo').kind, 'phlebotomist');
  // walk-in with a listed referrer, then a typed name; "drawn by" only for collected samples
  const walk = async (pick) => {
    await nav(A, '#/admin/new');
    await A.fill('#wk-phone', '9000000077'); await A.fill('#wk-name', 'Referral Patient');
    await A.fill('#wk-search', 'cbc'); await A.click('#wk-results [data-add="cbc"]');
    await pick();
    await A.click('#walkin [type=submit]'); await hashIs(A, /#\/admin\/booking\//); await toastHas(A, /created/);
    return (await db(A)).bookings.at(-1);
  };
  const ratan = (await db(A)).users.find((u) => u.phone === '9000000009');
  let b = await walk(async () => {
    await A.selectOption('#wk-ref', roy.id);
    assert.ok(await A.isHidden('#wk-drawn-box'));
    await A.selectOption('#wk-status', 'sample_collected'); await A.selectOption('#wk-drawn', ratan.id);
  });
  assert.equal(b.referrer_id, roy.id); assert.equal(b.referred_by, 'Roy Medicos'); assert.equal(b.drawn_by, ratan.id);
  b = await walk(async () => { await A.selectOption('#wk-ref', 'other'); await A.fill('#wk-ref-name', 'Dr. T. Paul'); });
  assert.equal(b.referrer_id, null); assert.equal(b.referred_by, 'Dr. T. Paul'); assert.equal(b.drawn_by, null);
  // the booking page links the typed name, and records who drew the sample
  await openDetails(A);
  assert.match(await A.textContent('#bk-referrer option:checked'), /Dr\. T\. Paul.*not on your list/);
  await A.selectOption('#bk-referrer', roy.id); await toastHas(A, /Referred by Roy Medicos/);
  await A.selectOption('#bk-drawn', ratan.id); await toastHas(A, /Drawn by Ratan/);
  const after = (await db(A)).bookings.find((x) => x.id === b.id);
  assert.equal(after.referrer_id, roy.id); assert.equal(after.drawn_by, ratan.id);
  // "+ Add a new referrer…" on the booking: cancel keeps the choice; saving adds them and links the booking
  await A.selectOption('#bk-referrer', 'new'); await A.waitForSelector('#referrer-form');
  await A.click('#referrer-form [data-close]'); await A.waitForSelector('#referrer-form', { state: 'detached' });
  assert.equal(await A.inputValue('#bk-referrer'), roy.id, 'cancel puts the previous choice back');
  await A.selectOption('#bk-referrer', 'new'); await A.waitForSelector('#referrer-form');
  await A.fill('#rr-name', 'Dr. New Clinic'); await A.fill('#rr-place', 'Falakata');
  await A.click('#referrer-form [type=submit]'); await toastHas(A, /Referred by Dr\. New Clinic/);
  await A.waitForFunction(() => /Dr\. New Clinic/.test(document.querySelector('#bk-referrer option:checked')?.textContent || ''));
  const nc = (await db(A)).referrers.find((r) => r.name === 'Dr. New Clinic');
  assert.ok(nc); assert.equal((await db(A)).bookings.find((x) => x.id === b.id).referrer_id, nc.id);
  // and on the walk-in form: the new one is picked for the booking being made
  b = await walk(async () => {
    await A.selectOption('#wk-ref', 'new'); await A.waitForSelector('#referrer-form');
    await A.click('#referrer-form label.pay-chip:has(input[value="pharmacy"])'); await A.fill('#rr-name', 'Walk-in Medicos');
    await A.click('#referrer-form [type=submit]'); await A.waitForSelector('#referrer-form', { state: 'detached' });
    assert.match(await A.textContent('#wk-ref option:checked'), /Walk-in Medicos/);
  });
  assert.equal(b.referred_by, 'Walk-in Medicos'); assert.ok(b.referrer_id);
  // hidden referrers leave the Referred by list
  await nav(A, '#/admin/referrals?tab=list');
  await A.click(`[data-active="${roy.id}"]`); await toastHas(A, /hidden from the Referred by list/);
  const names = await A.evaluate(async () => (await import('./js/api/index.js')).api.listReferrerNames());
  assert.ok(!names.some((d) => d.id === roy.id) && names.length >= 6 && names.every((d) => !('incentive_pct' in d)));
  await A.click(`[data-active="${roy.id}"]`); await toastHas(A, /on the Referred by list/);
});

await test('referral report: a count only (nobody is paid from it), kinds filter, link typed names, CSV, print', async () => {
  await nav(A, '#/admin/referrals?tab=report&period=all');
  await A.waitForSelector('#rf-table');
  assert.match(await A.textContent('#rf-title'), /Referral report · All time/);
  const d0 = await db(A);
  const billedOf = (id) => d0.bookings.filter((b) => b.referrer_id === id && b.status !== 'cancelled').map((b) => d0.invoices.find((i) => i.booking_id === b.id))
    .filter((i) => i?.payment_status === 'paid').reduce((s, i) => s + i.total - i.home_charge, 0);
  const tara = d0.referrers.filter((d) => d.kind === 'pharmacy').sort((a, b) => billedOf(b.id) - billedOf(a.id))[0];
  const mine = d0.bookings.filter((b) => b.referrer_id === tara.id && b.status !== 'cancelled');
  const billed = billedOf(tara.id);
  assert.ok(billed > 0, 'demo pharmacy has paid invoices');
  const cells = await A.$$eval(`[data-row="${tara.id}"] td`, (t) => t.map((x) => x.textContent.trim()));
  assert.equal(Number(cells[1]), mine.length, `bookings: ${cells.join(' | ')}`);
  assert.match(cells[3], new RegExp(`^₹${Math.round(billed).toLocaleString('en-IN')}`));
  assert.equal(cells.length, 4, 'bookings, patients, billed: no paid column, no pay button');
  assert.equal(await A.$('#rf-body [data-pay-fee]'), null);
  assert.match(await A.textContent('#rf-body'), /count only: nobody is paid for referring/);
  await A.click('[data-kind="doctor"]');
  const kinds = await A.$$eval('#rf-table tbody .mini-tag', (t) => [...new Set(t.map((x) => x.textContent))]);
  assert.deepEqual(kinds, ['Doctor']);
  assert.match(await A.textContent('#rf-body'), /NMC/);
  await A.click('[data-kind=""]');
  await A.waitForSelector('#rf-unmatched');
  const ghostIds = d0.bookings.filter((b) => !b.referrer_id && /ghosh/i.test(b.referred_by || '') && b.status !== 'cancelled').map((b) => b.id);
  assert.ok(ghostIds.length >= 2, 'demo has typed names');
  const row = A.locator('[data-unmatched]', { hasText: /Ghosh/ });
  assert.match(await row.textContent(), new RegExp(`${ghostIds.length} bookings`));
  await row.locator('[data-add-unmatched]').click();
  assert.match(await A.inputValue('#rr-name'), /Ghosh/);
  assert.ok(await A.isChecked('#referrer-form input[value="doctor"]'), 'a “Dr.” name is a doctor');
  assert.ok(await A.isHidden('#rr-fee-f'), 'no fee field for a doctor');
  await A.click('#referrer-form [type=submit]');
  await A.waitForFunction(() => !document.querySelector('#rf-unmatched') || !/Ghosh/.test(document.querySelector('#rf-unmatched').textContent));
  const d1 = await db(A);
  const ghosh = d1.referrers.find((d) => /Ghosh/.test(d.name));
  assert.ok(ghostIds.every((id) => d1.bookings.find((b) => b.id === id).referrer_id === ghosh.id), 'typed bookings linked');
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('[data-csv]')]);
  const fs = await import('node:fs/promises');
  const csv = await fs.readFile(await dl.path(), 'utf8');
  assert.match(csv, /^\ufeffReferred by,Type,Place,Bookings/); assert.match(csv, new RegExp(`${tara.name},Pharmacy`)); assert.doesNotMatch(csv, /Paid to them|Incentive/);
  await A.emulateMedia({ media: 'print' });
  assert.equal(await A.$eval('.admin-nav', (e) => getComputedStyle(e).display), 'none');
  assert.equal(await A.$eval('.rf-tabs', (e) => getComputedStyle(e).display), 'none');
  assert.notEqual(await A.$eval('#rf-title', (e) => getComputedStyle(e).display), 'none');
  await A.emulateMedia({ media: 'screen' });
});

await test('service fees: the fee typed on each booking adds up per phlebotomist and pharmacy; pay what is due; no fee for doctors or labs', async () => {
  await nav(A, '#/admin/referrals?period=all');
  await A.waitForSelector('#rf-fees');
  assert.ok(await A.isHidden('#rf-kinds'));
  let d = await db(A);
  const ratan = d.users.find((u) => u.phone === '9000000009');
  const DRAWN = ['sample_collected', 'completed', 'ghosted'];
  const mine = d.bookings.filter((b) => b.drawn_by === ratan.id && !b.sample_partner_id && DRAWN.includes(b.status));
  const earned = mine.reduce((s2, b) => s2 + Number(b.sample_fee || 0), 0);
  const unpriced = mine.filter((b) => b.sample_fee == null).length;
  assert.ok(mine.length > 0 && earned > 0, 'demo has samples with fees');
  const cells = () => A.$$eval(`[data-fee="${ratan.id}"] td`, (t) => t.map((x) => x.textContent.trim()));
  const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
  let c = await cells();
  assert.equal(Number(c[1]), mine.length); assert.ok(c[2].startsWith(inr(earned)));
  if (unpriced) { assert.match(c[2], new RegExp(`${unpriced} without a fee`)); assert.ok(await A.isVisible('#rf-unpriced')); }
  assert.match(await A.textContent('#rf-fees thead'), /^(?!.*Rate)/s, 'no rate column');
  // all time can't be paid: choose a period
  await A.click(`[data-pay-fee="${ratan.id}"]`); await toastHas(A, /Choose a month/);
  await A.click('[data-period="custom"]');
  await A.fill('#rf-from', '2000-01-01'); await A.dispatchEvent('#rf-from', 'change');
  await A.fill('#rf-to', '2099-12-31'); await A.dispatchEvent('#rf-to', 'change');
  await A.click(`[data-pay-fee="${ratan.id}"]`); await A.waitForSelector('#payout-form');
  assert.equal(await A.inputValue('#po-amount'), String(earned), 'the amount due is filled in');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), new RegExp(`${mine.length} samples drawn, fees ${inr(earned)}`));
  await A.fill('#po-amount', '100'); await A.click('#payout-form [type=submit]'); await toastHas(A, /Payment saved/);
  const p = (await db(A)).payouts.at(-1);
  assert.deepEqual([p.staff_id, p.amount, p.work_note], [ratan.id, 100, `${mine.length} samples drawn`]);
  c = await cells(); assert.match(c[3], /₹100/); assert.match(c[4], new RegExp(inr(earned - 100)));
  // a pharmacy has no fixed rate: no fee field on its record
  const radha = d.referrers.find((r) => r.name === 'Radha Rani Medical');
  await nav(A, '#/admin/referrals?tab=list'); await A.waitForSelector('#rf-list');
  await A.click(`[data-edit="${radha.id}"]`); await A.waitForSelector('#referrer-form');
  assert.ok(!(await A.$('#rr-fee')), 'no fee per sample'); assert.match(await A.textContent('#rr-fee-hint'), /type the fee on the booking/);
  await A.click('#referrer-form .pay-chip:has-text("Lab")'); assert.ok(await A.isHidden('#rr-fee-hint'));
  await A.click('#referrer-form [data-close]');
  // the pharmacy collected a sample: its fee is typed in the costs window
  d = await db(A);
  const bk = d.bookings.find((b) => b.status === 'completed' && b.lab_id && !b.sample_partner_id);
  await nav(A, `#/admin/booking/${bk.id}`);
  await A.click('[data-act="costs"]'); await A.waitForSelector('#costs-form');
  await A.selectOption('#co-who', `partner:${radha.id}`);
  await A.fill('#co-fee', '25'); await A.click('#costs-form [type=submit]'); await toastHas(A, /Costs saved/);
  const after = (await db(A)).bookings.find((b) => b.id === bk.id);
  assert.deepEqual([after.sample_partner_id, after.sample_fee], [radha.id, 25]);
  await openDetails(A); assert.match(await A.textContent('#details'), /Fee for taking it\s*₹25/);
  await nav(A, '#/admin/referrals?period=custom&from=2000-01-01&to=2099-12-31'); await A.waitForSelector('#rf-fees');
  const rc = await A.$$eval(`[data-fee="${radha.id}"] td`, (t) => t.map((x) => x.textContent.trim()));
  assert.ok(Number(rc[1]) >= 1); assert.match(rc[2], /₹25/); assert.match(rc[0], /Collection point/);
  const [dl] = await Promise.all([A.waitForEvent('download'), A.click('[data-csv]')]);
  const fs = await import('node:fs/promises');
  assert.match(await fs.readFile(await dl.path(), 'utf8'), /^\ufeffName,Role,Phone,Samples,Without a fee,Earned,Paid,Due/);
});

const stripNum = async (p, name) => {
  const t = await p.textContent(`#profit-strip .profit-tile:has-text("${name}") b`);
  return Number(t.replace(/[^\d.-]/g, '').replace(/^-?/, (m) => m)) * (/−/.test(t) ? 1 : 1);
};
await test('expenses: add, edit and delete; the profit strip on every Money tab follows', async () => {
  await nav(A, '#/admin/expenses'); await A.waitForSelector('#profit-strip');
  const tabs = await A.$$eval('.sub-tabs a', (a) => a.map((x) => (x.getAttribute('aria-label') || x.textContent).trim()));
  assert.deepEqual(tabs, ['Bills', 'Expenses', 'Stock', 'Rent & salaries', 'Service fees']);
  const exp0 = await stripNum(A, 'Expenses'); const profit0 = await stripNum(A, 'Profit');
  await A.click('.admin-actions [data-add]'); await A.waitForSelector('#expense-form');
  await A.click('#expense-form [type=submit]'); assert.match(await A.textContent('#expense-form .form-error'), /amount/);
  await A.click('#expense-form .pay-chip:has-text("Materials & kits")');
  await A.fill('#ex-amount', '500'); await A.fill('#ex-note', 'CBC reagent');
  await A.click('#expense-form [type=submit]'); await toastHas(A, /₹500 added/);
  await A.waitForFunction((n) => /₹/.test(document.querySelector('#profit-strip')?.textContent) && document.querySelector('#ex-table'), null);
  assert.equal(await stripNum(A, 'Expenses'), exp0 + 500); assert.equal(await stripNum(A, 'Profit'), profit0 - 500);
  const e = (await db(A)).expenses.at(-1);
  assert.deepEqual([e.category, e.amount, e.note, e.booking_id], ['kits', 500, 'CBC reagent', null]);
  await A.click(`[data-edit="${e.id}"]`); await A.fill('#ex-amount', '600'); await A.click('#expense-form [type=submit]'); await toastHas(A, /Expense saved/);
  assert.equal((await db(A)).expenses.find((x) => x.id === e.id).amount, 600);
  await A.click('[data-cat="kits"]'); assert.match(A.url(), /cat=kits/);
  assert.equal(await A.locator('#ex-table tbody tr').count(), (await db(A)).expenses.filter((x) => x.category === 'kits').length);
  // the strip is the same on Bills, and links to its tabs
  await nav(A, '#/admin/invoices'); await A.waitForSelector('#profit-strip');
  assert.equal(await stripNum(A, 'Profit'), profit0 - 600);
  assert.equal(await A.getAttribute('#profit-strip .profit-tile:has-text("Expenses")', 'href'), '#/admin/expenses');
  await nav(A, '#/admin/expenses');
  await A.click(`[data-del="${e.id}"]`); await A.click('.modal [data-ok]'); await toastHas(A, /Expense deleted/);
  assert.ok(!(await db(A)).expenses.some((x) => x.id === e.id));
});

await test('rent & salaries: set up once, pay an advance then the rest, overdue shows on Today, counts in profit', async () => {
  await nav(A, '#/admin/rent'); await A.waitForSelector('#rs-rent');
  await A.click('.admin-actions [data-add="rent"]'); await A.waitForSelector('#line-form');
  await A.fill('#ln-name', 'Falakata lab'); await A.fill('#ln-amount', '8000'); await A.fill('#ln-day', '1');
  await A.click('#line-form [type=submit]'); await toastHas(A, /Falakata lab added/);
  const line = (await db(A)).recurring_costs.find((l) => l.name === 'Falakata lab');
  const li = `[data-line="${line.id}"]`;
  await A.waitForSelector(`${li} [data-pay]`);
  assert.match(await A.textContent(`${li} [data-pay]`), /Pay ₹8,000/);
  const rent0 = await stripNum(A, 'Rent & salaries');
  await A.click(`${li} [data-pay]`); await A.waitForSelector('#rent-pay-form');
  assert.equal(await A.inputValue('#rp-amount'), '8000');
  await A.fill('#rp-amount', '3000'); await A.click('#rent-pay-form [type=submit]'); await toastHas(A, /₹3,000 paid/);
  await A.waitForFunction((s) => /Pay ₹5,000/.test(document.querySelector(s)?.textContent || ''), li);
  assert.match(await A.textContent(li), /Advance/);
  const today = new Date().toISOString().slice(0, 10);
  if (Number(today.slice(8)) > 1) { // due on the 1st: overdue from the 2nd
    await nav(A, '#/admin'); await A.waitForSelector('.today-notes');
    assert.match(await A.textContent('.today-notes'), /1\s*rent or salary past the due day/);
    await nav(A, '#/admin/rent'); await A.waitForSelector(li);
    assert.match(await A.textContent(li), /Overdue/);
  }
  // the open dialog, not the one still leaving (on the 1st nothing above reloads the page in between)
  await A.click(`${li} [data-pay]`); await A.waitForSelector('.modal-backdrop:not(.closing) #rent-pay-form');
  assert.equal(await A.inputValue('.modal-backdrop:not(.closing) #rp-amount'), '5000');
  await A.click('.modal-backdrop:not(.closing) #rent-pay-form [type=submit]'); await toastHas(A, /₹5,000 paid/);
  await A.waitForFunction((s) => /Paid/.test(document.querySelector(s)?.textContent || '') && !/Overdue/.test(document.querySelector(s).textContent), li);
  const pays = (await db(A)).expenses.filter((x) => x.recurring_id === line.id);
  assert.deepEqual(pays.map((x) => [x.category, x.amount, x.for_month.slice(8)]), [['rent', 3000, '01'], ['rent', 5000, '01']]);
  assert.equal(await stripNum(A, 'Rent & salaries'), rent0 + 8000);
  // a salary for a staff member: picking them fills the name
  await A.click('.admin-actions [data-add="salary"]'); await A.waitForSelector('#line-form');
  const ratan = (await db(A)).users.find((u) => u.phone === '9000000009');
  await A.selectOption('#ln-staff', ratan.id); assert.equal(await A.inputValue('#ln-name'), 'Ratan Barman');
  await A.fill('#ln-amount', '10000'); await A.click('#line-form [type=submit]'); await toastHas(A, /Ratan Barman added/);
  assert.equal((await db(A)).recurring_costs.find((l) => l.kind === 'salary').staff_id, ratan.id);
  // previous month: nothing paid; next month is the future
  await A.click('[data-month="-1"]'); await A.waitForFunction(() => /month=/.test(location.hash));
  assert.match(await A.textContent(li), /Pay ₹8,000/);
  assert.ok(!(await A.isDisabled('[data-month="1"]')));
  await A.click('[data-month="1"]'); assert.ok(await A.isDisabled('[data-month="1"]'));
});

await test('booking: + Add cost records an expense for that booking and shows the margin', async () => {
  const d = await db(A);
  const b = d.bookings.find((x) => x.status === 'completed' && !d.expenses.some((e) => e.booking_id === x.id));
  await nav(A, `#/admin/booking/${b.id}`);
  await A.click('[data-add-cost]'); await A.waitForSelector('#expense-form');
  assert.ok(await A.isChecked('#expense-form input[value="outsourced"]'), 'a booking cost starts as an outsourced test');
  await A.fill('#ex-amount', '600'); await A.fill('#ex-note', 'Sent to GD Lab');
  await A.click('#expense-form [type=submit]'); await toastHas(A, /₹600 added/);
  await A.waitForSelector('#cost-box .cost-margin');
  const total = Number((await A.textContent('.summary-line.total .num')).replace(/[^\d.]/g, ''));
  assert.match(await A.textContent('#cost-box'), new RegExp(`Sent to GD Lab[\\s\\S]*Cost ₹600 · Margin ₹${(total - 600).toLocaleString('en-IN')}`));
  const e = (await db(A)).expenses.at(-1);
  assert.deepEqual([e.booking_id, e.category, e.amount], [b.id, 'outsourced', 600]);
  await nav(A, '#/admin/expenses?cat=outsourced'); await A.waitForSelector('#ex-table');
  assert.match(await A.textContent(`[data-expense="${e.id}"]`), new RegExp(b.booking_no));
});

await test('Google reviews: https link per lab in settings, buttons on site, completed booking, WhatsApp ask, structured data', async () => {
  await nav(A, '#/admin/settings');
  await A.waitForSelector('#lb-review_url-0');
  await A.fill('#lb-review_url-0', 'http://g.page/r/falakata/review');
  await A.click('#settings-form [type=submit]');
  await A.waitForSelector('#st-error:not([hidden])');
  assert.match(await A.textContent('#st-error'), /https/);
  await A.fill('#lb-review_url-0', 'https://g.page/r/falakata/review');
  await A.fill('#lb-place_url-0', 'https://maps.app.goo.gl/falakata');
  await A.click('#settings-form [type=submit]'); await toastHas(A, /Settings saved/);
  assert.equal((await db(A)).settings.labs[0].review_url, 'https://g.page/r/falakata/review');
  // public site: home, footer, contact card (only Falakata has links)
  await nav(A, '#/');
  assert.equal(await A.getAttribute('.section-head .review-btn', 'href'), 'https://g.page/r/falakata/review');
  assert.match(await A.textContent('#site-footer'), /Rate us on Google/);
  await nav(A, '#/contact');
  assert.ok(await A.$('.lab-card[data-lab="falakata"] [data-review]'));
  assert.ok(!(await A.$('.lab-card[data-lab="jateswar"] [data-review]')), 'no link set for Jateswar');
  assert.ok(await A.$('.lab-card[data-lab="falakata"] a[href="https://maps.app.goo.gl/falakata"]'));
  // schema.org data in <head>
  const ld = JSON.parse(await A.$eval('#ld-business', (e) => e.textContent));
  assert.equal(ld.length, 2); assert.equal(ld[0]['@type'], 'MedicalBusiness'); assert.deepEqual(ld[0].sameAs, ['https://maps.app.goo.gl/falakata']);
  // admin: completed booking gets "Ask for a Google review"; report message ends with the link
  const d = await db(A);
  const done = d.bookings.find((b) => b.status === 'completed' && b.lab_id === 'falakata' && b.user_id);
  await nav(A, `#/admin/booking/${done.id}`);
  const keys = await A.$$eval('[data-wa]', (els) => els.map((e) => e.dataset.wa));
  assert.ok(keys.includes('review'), keys.join());
  assert.match(decodeURIComponent(await A.getAttribute('[data-wa="review"]', 'href')), /g\.page\/r\/falakata\/review/);
  assert.match(decodeURIComponent(await A.getAttribute('[data-wa="report"]', 'href')), /rate us on Google: https:\/\/g\.page/);
  const open = d.bookings.find((b) => b.status === 'confirmed');
  await nav(A, `#/admin/booking/${open.id}`);
  assert.ok(!(await A.$('[data-wa="review"]')), 'only completed bookings ask for a review');
  // the customer sees "How was your visit?" on a completed booking
  const c = await page();
  await c.goto(BASE); await c.evaluate((data) => localStorage.setItem('td_demo_v5', data), JSON.stringify({ ...(await db(A)), session: null }));
  await c.reload();
  await login(c, '9876543210', 'fresh123'); // password changed by the reset-password test
  const amit = (await db(c)).users.find((u) => u.phone === '9876543210');
  const mineDone = (await db(c)).bookings.find((b) => b.user_id === amit.id && b.status === 'completed' && b.lab_id === 'falakata');
  const mineOpen = (await db(c)).bookings.find((b) => b.user_id === amit.id && b.status !== 'completed');
  if (mineDone) {
    await nav(c, `#/account/booking/${mineDone.id}`);
    await c.waitForSelector('#review-card [data-review]');
  }
  if (mineOpen) { await nav(c, `#/account/booking/${mineOpen.id}`); assert.ok(!(await c.$('#review-card'))); }
  assert.ok(mineDone || mineOpen);
  await c.context().close();
});

await test('packages with no tests listed: dashboard prompt, catalogue filter, editor lists chosen tests first', async () => {
  // make sure one visible package is empty, and one test is in another package
  await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); const pk = d.items.filter((i) => i.type === 'package' && i.active); pk[0].includes = []; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  const empty = (await db(A)).items.filter((i) => i.type === 'package' && i.active && !(i.includes || []).length);
  await nav(A, '#/admin');
  const row = A.locator('.today-notes a', { hasText: /no tests listed/ });
  assert.match(await row.textContent(), new RegExp(`${empty.length}\\s*package`));
  await row.click(); await hashIs(A, /missing=tests/); await A.waitForSelector('.catalog-table');
  const names = await A.$$eval('.catalog-table tbody tr b', (els) => els.map((e) => e.textContent));
  assert.deepEqual(names.sort(), empty.map((p) => p.name).sort());
  assert.match(await A.textContent('#ct-missing'), /no tests listed/);
  // tick two tests in the first one; it leaves the list and the editor shows them first next time
  await A.click(`[data-edit="${empty[0].id}"]`); await A.waitForSelector('.modal-backdrop:not(.closing) #inc-list');
  const boxes = A.locator('.modal-backdrop:not(.closing) #inc-list input[name=includes]');
  const last = await boxes.nth(-1).getAttribute('value');
  await boxes.nth(-1).check(); await boxes.nth(2).check();
  assert.match(await A.textContent('.modal-backdrop:not(.closing) #inc-count'), /2 selected/);
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); await toastHas(A, /saved/);
  assert.ok(!(await A.$(`[data-row="${empty[0].id}"]`)), 'filled package left the missing list');
  await A.click('[data-missing="off"]'); await A.waitForSelector(`[data-row="${empty[0].id}"]`); // the full list is drawn again
  await A.click(`[data-edit="${empty[0].id}"]`); await A.waitForSelector('.modal-backdrop:not(.closing) #inc-list');
  const firstTwo = await A.$$eval('.modal-backdrop:not(.closing) #inc-list input[name=includes]', (els) => els.slice(0, 2).map((e) => [e.value, e.checked]));
  assert.ok(firstTwo.every(([, c]) => c) && firstTwo.some(([v]) => v === last), `chosen tests first: ${JSON.stringify(firstTwo)}`);
  await A.click('.modal-backdrop:not(.closing) #item-form [data-close]');
});

await test('settings: lab photos upload, caption and order reach the home page; samples come back when removed', async () => {
  await nav(A, '#/admin/settings');
  assert.match(await A.textContent('#st-photos'), /sample pictures/);
  await A.setInputFiles('#st-photo-file', ['assets/gallery/reception.webp', 'assets/gallery/collection.webp']);
  await toastHas(A, /2 photos added/);
  let ph = (await db(A)).settings.photos;
  assert.equal(ph.length, 2); assert.match(ph[0].url, /^data:image\/jpeg;base64,/);
  await A.fill('#ph-c-1', 'Falakata front desk'); await A.press('#ph-c-1', 'Tab'); await toastHas(A, /Photo saved/);
  await A.click('[data-ph-move="1"][data-dir="-1"]'); await toastHas(A, /order saved/);
  ph = (await db(A)).settings.photos;
  assert.equal(ph[0].caption, 'Falakata front desk');
  const c = await page();
  await c.goto(BASE); await c.waitForSelector('.hero'); await c.evaluate((st) => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings = st; localStorage.setItem('td_demo_v5', JSON.stringify(d)); }, (await db(A)).settings);
  await c.reload(); await c.waitForSelector('.gal-grid');
  assert.equal(await c.locator('.gal-grid li').count(), 2);
  assert.match(await c.textContent('.gal-grid figcaption'), /Falakata front desk/);
  assert.equal(await c.locator('.gal-tag').count(), 0);
  await c.context().close();
  for (let i = 0; i < 2; i++) { await A.click('[data-ph-del="0"]'); await A.click('.modal [data-ok], .modal .btn-danger'); await toastHas(A, /Photo removed/); await A.waitForTimeout(150); }
  assert.equal((await db(A)).settings.photos.length, 0);
  await nav(A, '#/'); await A.waitForSelector('.gal-grid');
  assert.equal(await A.locator('.gal-tag').count(), 4);
});

await test('bestseller: only one item has the label; moving it asks first, and the site follows', async () => {
  await nav(A, '#/admin/tests?type=package');
  const pk = (await db(A)).items.filter((i) => i.type === 'package' && i.active);
  const cur = (await db(A)).settings.bestseller_id;
  const next = pk.find((p) => p.id !== cur);
  assert.equal(await A.locator('.best-btn[aria-pressed=true]').count(), cur ? 1 : 0);
  await A.click(`[data-best="${next.id}"]`);
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), cur ? /Only one item can be the bestseller/ : /Only one item/);
  await A.click('.modal [data-close], .modal .btn-ghost'); // cancel keeps it as it was
  assert.equal((await db(A)).settings.bestseller_id, cur);
  await A.click(`[data-best="${next.id}"]`); await A.click('.modal [data-ok]'); await toastHas(A, /is now the bestseller/);
  assert.equal((await db(A)).settings.bestseller_id, next.id);
  assert.equal(await A.locator('.best-btn[aria-pressed=true]').count(), 1);
  assert.equal(await A.getAttribute(`[data-best="${next.id}"]`, 'aria-pressed'), 'true');
  await nav(A, '#/packages'); await A.waitForSelector('.pkg-card');
  assert.equal(await A.locator('.pkg-card .tag-accent', { hasText: 'Bestseller' }).count(), 1);
  assert.match(await A.locator('.pkg-card', { has: A.locator('.tag-accent', { hasText: 'Bestseller' }) }).textContent(), new RegExp(next.name.slice(0, 12)));
  // and off again
  await nav(A, '#/admin/tests?type=package');
  await A.click(`[data-best="${next.id}"]`); assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /Remove the Bestseller label/);
  await A.click('.modal [data-ok]'); await toastHas(A, /no longer the bestseller/);
  assert.equal((await db(A)).settings.bestseller_id, null);
  if (cur) { await A.click(`[data-best="${cur}"]`); await A.click('.modal [data-ok]'); await toastHas(A, /is now the bestseller/); }
});

await test('stock: low reminder, buy stock (with its expense), correct a count, add, edit, hide and delete an item', async () => {
  // Today points at what is running low and at reports without costs
  await nav(A, '#/admin');
  await A.waitForSelector('a[href="#/admin/stock"]');
  assert.match(await A.textContent('#app'), /running low/i);
  await nav(A, '#/admin?tab=all&costs=todo'); await A.waitForSelector('#td-costs');
  await nav(A, '#/admin/stock'); await A.waitForSelector('#st-tube');
  assert.match(await A.textContent('#st-low'), /EDTA/);
  let d = await db(A);
  const edta = d.inventory_items.find((i) => i.use_key === 'edta');
  const lab2 = (await A.$$eval('[data-lab]', (els) => els.map((e) => e.dataset.lab))).filter(Boolean)[1];
  const count = async () => Number(await A.textContent(`tr[data-stock="${edta.id}"] td:nth-child(2) b`)); // one lab shown
  assert.ok(await A.$(`tr[data-stock="${edta.id}"] .badge`), 'EDTA flagged low');
  // buy what's low: the dialog comes ready for that lab and item
  const exp0 = (await db(A)).expenses.length;
  await A.click('[data-buy-low]'); await A.waitForSelector('#buy-form');
  assert.equal(await A.inputValue('#buy-lab'), lab2);
  assert.equal(await A.inputValue('#buy-lines li:first-child select'), edta.id);
  await A.click('#buy-form [type=submit]'); assert.match(await A.textContent('#buy-form .form-error'), /how many/);
  await A.fill('#buy-lines li:first-child input', '100'); await A.fill('#buy-cost', '450'); await A.fill('#buy-note', 'Medico Surgicals');
  await A.click('#buy-form [type=submit]'); await toastHas(A, /Stock added · ₹450 in Expenses/);
  await A.waitForFunction((id) => !document.querySelector(`tr[data-stock="${id}"] .badge`), edta.id);
  d = await db(A);
  const exp = d.expenses.at(-1);
  assert.equal(d.expenses.length, exp0 + 1); assert.deepEqual([exp.category, exp.amount], ['kits', 450]);
  assert.ok(d.inventory_moves.some((m) => m.item_id === edta.id && m.lab_id === lab2 && m.qty === 100 && m.reason === 'purchase' && m.expense_id === exp.id));
  // correct a count at one lab
  await A.click(`[data-lab="${lab2}"]`); await A.waitForFunction(() => location.hash.includes('lab='));
  const before = await count();
  await A.click(`[data-adjust="${edta.id}"]`); await A.waitForSelector('#adjust-form');
  assert.equal(await A.inputValue('#adj-lab'), lab2);
  await A.fill('#adj-qty', '3'); await A.fill('#adj-note', 'Broken');
  await A.click('#adjust-form [type=submit]'); await toastHas(A, /Count corrected/);
  await A.waitForFunction(([id, n]) => Number(document.querySelector(`tr[data-stock="${id}"] td:nth-child(2) b`)?.textContent) === n, [edta.id, before - 3]);
  // undo it from Recent changes
  await A.click('#st-move-list li:first-child [data-del-move]'); await A.click('.modal [data-ok]'); await toastHas(A, /Correction undone/);
  await A.waitForFunction(([id, n]) => Number(document.querySelector(`tr[data-stock="${id}"] td:nth-child(2) b`)?.textContent) === n, [edta.id, before]);
  // add an item, then edit it
  await A.click('.admin-actions [data-item]'); await A.waitForSelector('.modal-backdrop:not(.closing) #item-form');
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); assert.match(await A.textContent('.modal-backdrop:not(.closing) #item-form .form-error'), /name/);
  await A.fill('#it-name', 'Dengue NS1 kit'); await A.selectOption('#it-kind', 'kit'); await A.fill('#it-unit', 'tests'); await A.fill('#it-low', '5');
  await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); await toastHas(A, /Item added/);
  await A.waitForSelector('#st-kit tr:has-text("Dengue NS1 kit")');
  const kit = (await db(A)).inventory_items.find((i) => i.name === 'Dengue NS1 kit');
  assert.deepEqual([kit.kind, kit.unit, kit.low_at], ['kit', 'tests', 5]);
  await A.waitForSelector('.modal-backdrop:not(.closing) #item-form', { state: 'detached' }); // the Add dialog has finished closing
  await A.click(`[data-edit="${kit.id}"]`); await A.fill('#it-low', '8'); await A.click('.modal-backdrop:not(.closing) #item-form [type=submit]'); await toastHas(A, /Item saved/);
  assert.equal((await db(A)).inventory_items.find((i) => i.id === kit.id).low_at, 8);
  // hide it from the Shown switch (it stays listed), show it again
  await A.click(`tr[data-stock="${kit.id}"] .switch`); await toastHas(A, /Dengue NS1 kit hidden/);
  await A.waitForSelector(`tr.is-hidden[data-stock="${kit.id}"]`);
  assert.equal((await db(A)).inventory_items.find((i) => i.id === kit.id).active, false);
  await A.click(`tr[data-stock="${kit.id}"] .switch`); await toastHas(A, /Dengue NS1 kit shown/);
  // add straight into a section: the kind comes chosen
  await A.click('[data-item="container"]'); await A.waitForSelector('.modal-backdrop:not(.closing) #item-form');
  assert.equal(await A.inputValue('#it-kind'), 'container');
  await A.click('.modal [data-close]');
  // delete it: the warning counts its records
  await A.click(`[data-adjust="${kit.id}"]`); await A.fill('#adj-qty', '2'); await A.click('#adjust-form .pay-chip:nth-child(2)'); await A.click('#adjust-form [type=submit]'); await toastHas(A, /Count corrected/);
  await A.waitForSelector('#adjust-form', { state: 'detached' });
  await A.click(`[data-del-item="${kit.id}"]`); await A.waitForSelector('.modal [data-ok]');
  assert.match(await A.textContent('.modal-backdrop:not(.closing) .modal'), /1 stock record/);
  await A.click('.modal [data-ok]'); await toastHas(A, /Dengue NS1 kit deleted/);
  await A.waitForFunction((id) => !document.querySelector(`tr[data-stock="${id}"]`), kit.id);
  d = await db(A);
  assert.ok(!d.inventory_items.some((i) => i.id === kit.id) && !d.inventory_moves.some((m) => m.item_id === kit.id));
});

await test('feel: an action on Today redraws in place (no reload), the row leaves and its neighbours slide up; busy buttons keep their width; a choice reveals its fields with a fade', async () => {
  await nav(A, '#/admin?tab=confirm'); await A.waitForSelector('#td-list tr[data-key] [data-act="confirm"]');
  const nav0 = await A.evaluate(() => document.body.dataset.nav);
  const live0 = await A.evaluate(() => document.body.dataset.live || '');
  const id = await A.$eval('#td-list tr[data-key]', (r) => r.dataset.key);
  await A.click(`tr[data-key="${id}"] [data-act="confirm"]`); await A.waitForSelector('#confirm-form');
  await A.click('#confirm-form [type=submit]'); await toastHas(A, /Confirmed/);
  await A.waitForFunction((x) => !document.querySelector(`#td-list tr[data-key="${x}"]`), id);
  assert.equal(await A.evaluate(() => document.body.dataset.nav), nav0, 'the page was not opened again (no spinner, no jump to the top)');
  assert.notEqual(await A.evaluate(() => document.body.dataset.live || ''), live0, 'it was redrawn in place');
  // busy(): same width, its own label, the original comes back
  const b = await A.evaluate(async () => {
    const { busy } = await import('/js/ui.js');
    const el = document.createElement('button'); el.className = 'btn btn-primary'; el.innerHTML = '<svg width="16" height="16"></svg> Save the changes'; document.body.append(el);
    const w = el.offsetWidth; busy(el, true, 'Saving…'); const w2 = el.offsetWidth; const t = el.textContent; const dis = el.disabled;
    busy(el, true, 'Uploading…'); const t2 = el.textContent;
    busy(el, false); const back = el.innerHTML.includes('Save the changes') && !el.disabled && !el.style.minWidth; el.remove();
    return { w, w2, t, t2, dis, back };
  });
  assert.ok(b.w2 >= b.w, `busy button shrank: ${b.w} → ${b.w2}`);
  assert.deepEqual([b.t, b.t2, b.dis, b.back], ['Saving…', 'Uploading…', true, true]);
  // reveal(): the address appears with a fade when "home" is chosen, not on the first draw
  await nav(A, '#/admin/new'); await A.waitForSelector('#walkin');
  assert.equal(await A.$eval('#wk-addr-box', (el) => el.getAnimations().length), 0);
  const anims = await A.evaluate(() => { document.querySelector('label.option-card:has(input[name="collection"][value="home"])').click(); const el = document.querySelector('#wk-addr-box'); return el.hidden ? -1 : el.getAnimations().length; });
  assert.ok(anims > 0, 'the address box fades in');
  // the page spinner waits 300ms before it shows, so a quick page never flashes it
  const sp = await A.evaluate(() => { const w = document.createElement('div'); w.className = 'page-loading'; w.innerHTML = '<div class="spinner"></div>'; document.body.append(w); const cs = getComputedStyle(w.firstChild); const r = [cs.opacity, cs.animationDelay]; w.remove(); return r; });
  assert.equal(sp[0], '0'); assert.match(sp[1], /0\.3s/);
});

await test('admin pages fit a phone screen', async () => {
  const p = await page({ width: 375, height: 760 }, { isMobile: true, hasTouch: true });
  await login(p, '9999999999', 'admin123');
  for (const h of ['#/admin', '#/admin?tab=all', '#/admin?tab=upload', '#/admin?tab=send', '#/admin/invoices?period=all', '#/admin/routes', '#/collector', '#/admin/new', '#/admin/tests', '#/admin/offers', '#/admin/customers', '#/admin/referrals?period=all', '#/admin/referrals?tab=report&period=all', '#/admin/referrals?tab=list', '#/admin/expenses?period=all', '#/admin/rent', '#/admin/stock', '#/admin/settings']) {
    await nav(p, h);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${h} overflows by ${overflow}px`);
  }
  await p.context().close();
});

await test('long lists open 50 at a time, a slow page shows its outline (never blank), and an empty lab is told what to do', async () => {
  const p = await page();
  await login(p, '9999999999', 'admin123');
  // 130 more bookings: the All list draws 50, then 50 more on request (focus on the first new row); a search starts again at 50
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); const src = d.bookings[0];
    for (let i = 0; i < 130; i++) d.bookings.push({ ...src, id: `bulk-${i}`, booking_no: `TD8${String(i).padStart(3, '0')}`, patient_name: `Bulk Patient ${i}`, invoice_id: null });
    localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.user-chip');
  await nav(p, '#/admin?tab=all'); await p.waitForSelector('#td-list tbody tr');
  const total = (await db(p)).bookings.length;
  assert.equal(await p.$$eval('#td-list tbody tr', (r) => r.length), 50);
  assert.match(await p.textContent('[data-more-rows]'), new RegExp(`Show 50 more · ${total - 50} left`));
  assert.match(await p.textContent('#td-count'), new RegExp(`${total} bookings`), 'the count still covers every row');
  await p.click('[data-more-rows]');
  assert.equal(await p.$$eval('#td-list tbody tr', (r) => r.length), 100);
  assert.ok(await p.evaluate(() => document.activeElement.closest('tr') === document.querySelectorAll('#td-list tbody tr')[50]), 'focus on the first new row');
  await p.fill('#td-q', 'Bulk Patient'); await p.waitForFunction(() => /130 bookings/.test(document.querySelector('#td-count').textContent));
  assert.equal(await p.$$eval('#td-list tbody tr', (r) => r.length), 50, 'a new search starts at 50 again');
  // a slow page: the outline fades in after 300ms, then the page replaces it
  await p.route('**/js/pages/admin/rent.js', (r) => setTimeout(() => r.continue().catch(() => {}), 900));
  await p.evaluate(() => { location.hash = '#/admin/rent'; });
  await p.waitForSelector('#app .sk-page .sk-row');
  assert.equal(await p.$eval('#app .sk-page', (el) => getComputedStyle(el).animationDelay), '0.3s');
  assert.ok(await p.$eval('#app .sk-page .sk-row', (el) => el.getBoundingClientRect().width > 300), 'outline rows span the page');
  await p.waitForSelector('#app .sk-page', { state: 'detached', timeout: 8000 });
  assert.match(await p.textContent('#app'), /Rent & salaries/);
  // an empty lab: Today explains itself, Stock asks for the first count instead of 62 "running low" alarms
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.bookings = []; d.invoices = []; d.inventory_moves = []; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.user-chip');
  await nav(p, '#/admin?tab=all'); await p.waitForSelector('#td-list .empty');
  assert.match(await p.textContent('#td-list'), /No bookings yet/);
  assert.doesNotMatch(await p.textContent('#app'), /running low/);
  await nav(p, '#/admin/stock'); await p.waitForSelector('#st-list');
  assert.match(await p.textContent('#st-low'), /Stock not entered yet at Falakata and Jateswar/);
  assert.doesNotMatch(await p.textContent('#st-low'), /Running low/);
  await p.context().close();
});

await test('customer pages lose the loading outline once they draw', async () => {
  const p = await page();
  await login(p, '9876543210', 'demo123');
  for (const h of ['#/account', '#/account/tests', '#/account/family', '#/cart']) {
    await nav(p, h); await p.waitForTimeout(150);
    assert.equal(await p.$('#app .sk-page'), null, `${h} still shows the outline`);
  }
  await p.context().close();
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
