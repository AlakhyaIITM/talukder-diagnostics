// Admin panel browser tests (demo mode). Run: npm run test:e2e
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from '../tools/serve.mjs';

const server = await startServer(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;
let browser;
for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel }); break; } catch { /* next */ } }
if (!browser) { console.error('Install Microsoft Edge or Google Chrome to run browser tests.'); process.exit(2); }

let passed = 0, failed = 0;
const errors = [];
const test = async (name, fn) => {
  const before = errors.length;
  try { await fn(); assert.equal(errors.length, before, `JS errors: ${errors.slice(before).join(' | ')}`); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.error('  ✗', name, '\n     ', e.message.split('\n').slice(0, 10).join('\n      ')); }
};
async function page(viewport = { width: 1280, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/maps|favicon|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`); });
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
const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v1')));
const toastHas = (p, re) => p.waitForFunction((s) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(s).test(t.textContent)), re.source, { polling: 100, timeout: 8000 });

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

await test('admin login lands on the dashboard with live numbers', async () => {
  await nav(A, '#/login'); await A.fill('#f-phone', '9999999999'); await A.fill('#f-pass', 'admin123'); await A.click('#auth-form [type=submit]');
  await hashIs(A, /#\/admin$/); await A.waitForSelector('.admin-stats');
  const d = await db(A);
  const remaining = d.bookings.filter((b) => ['pending', 'confirmed', 'sample_collected'].includes(b.status)).length;
  const tile = await A.$$eval('.admin-stat', (els) => els.map((e) => `${e.querySelector('b').textContent} ${e.querySelector('span').textContent}`));
  assert.ok(tile.includes(`${remaining} Remaining`), `tiles: ${tile.join(' | ')}`);
  assert.equal(await A.getAttribute('.admin-nav a[href="#/admin"]', 'aria-current'), 'page');
});

await test('bookings: filters, search, quick status change', async () => {
  await nav(A, '#/admin/bookings');
  const remaining = await A.$$eval('.admin-table tbody tr', (r) => r.length);
  await A.click('[data-status="all"]');
  const all = await A.$$eval('.admin-table tbody tr', (r) => r.length);
  assert.ok(all > remaining, 'All shows more than Remaining');
  assert.match(A.url(), /status=all/, 'filters kept in the URL');
  await A.fill('#bk-q', '9876543210');
  await A.waitForFunction(() => [...document.querySelectorAll('.admin-table tbody tr')].every((r) => r.textContent.includes('9876543210')));
  await A.fill('#bk-q', '');
  await A.click('[data-status="pending"]');
  await A.waitForSelector('[data-next][data-to="confirmed"]');
  const no = await A.$eval('.admin-table tbody tr', (r) => r.querySelector('.strong-link').textContent);
  await A.click('.admin-table tbody tr [data-next]');
  await toastHas(A, new RegExp(`${no}: Confirm`));
  assert.equal((await db(A)).bookings.find((b) => b.booking_no === no).status, 'confirmed');
});

await test('booking detail: notes, WhatsApp templates, report upload completes the booking', async () => {
  const d = await db(A);
  const b = d.bookings.find((x) => x.status === 'confirmed' && x.user_id);
  await nav(A, `#/admin/booking/${b.id}`);
  const hrefs = await A.$$eval('[data-wa]', (els) => els.map((e) => decodeURIComponent(e.href)));
  assert.equal(hrefs.length, 3);
  assert.ok(hrefs.every((h) => h.includes(b.booking_no) && h.startsWith('https://wa.me/91')));
  assert.ok(hrefs[2].includes(`#/account/booking/${b.id}`), 'report message links to the customer dashboard');
  await A.fill('#adm-notes', 'Gate code 1234'); await A.click('#notes-form [type=submit]'); await toastHas(A, /Notes saved/);
  await A.click('[data-status="sample_collected"]'); await toastHas(A, /Sample collected/);
  await A.waitForSelector('.steps li.current');
  await A.setInputFiles('#rep-file', { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await A.click('#report-form [type=submit]');
  await toastHas(A, /Report uploaded/);
  await A.waitForSelector('.report-row');
  const after = (await db(A)).bookings.find((x) => x.id === b.id);
  assert.equal(after.status, 'completed'); assert.ok(after.report_path); assert.equal(after.admin_notes, 'Gate code 1234');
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
  await A.click('[data-new="test"]'); await A.waitForSelector('#item-form');
  await A.click('#item-form [type=submit]');
  assert.match(await A.textContent('#item-form .form-error'), /name/);
  await A.fill('#it-name', 'lipid profile'); await A.fill('#it-price', '600'); await A.fill('#it-cat', 'Infections & Fever');
  await A.click('#item-form [type=submit]');
  assert.match(await A.textContent('#item-form .form-error'), /already exists/, 'duplicate names are refused');
  await A.fill('#it-name', 'Scrub Typhus IgM'); await A.fill('#it-price', '600'); await A.fill('#it-mrp', '900'); await A.fill('#it-cat', 'Infections & Fever');
  await A.fill('#it-prep', 'No fasting needed');
  await A.click('#item-form [type=submit]'); await toastHas(A, /Scrub Typhus IgM saved/);
  let d = await db(A);
  const added = d.items.find((i) => i.name === 'Scrub Typhus IgM');
  assert.equal(added.id, 'scrub-typhus-igm'); assert.equal(added.category, 'Infections & Fever');

  await A.click('[data-new="package"]'); await A.waitForSelector('#item-form');
  await A.fill('#it-name', 'Fever Plus'); await A.fill('#it-price', '1100');
  await A.fill('#inc-q', 'scrub'); await A.check('#inc-list input[value="scrub-typhus-igm"]');
  await A.fill('#inc-q', 'cbc'); await A.check('#inc-list input[value="cbc"]');
  assert.match(await A.textContent('#inc-worth'), /Separately these cost/);
  await A.click('#item-form [type=submit]'); await toastHas(A, /Fever Plus saved/);

  // a test inside a package can't be deleted
  await A.fill('#ct-q', 'scrub typhus');
  await A.click('[data-del="scrub-typhus-igm"]');
  assert.match(await A.textContent('.modal'), /part of Fever Plus/);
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
  await nav(A, '#/admin/offers');
  await A.click('[data-new="coupon"]'); await A.waitForSelector('#offer-form');
  await A.fill('#of-title', 'Staff family 30%'); await A.fill('#of-code', 'first100'); await A.fill('#of-value', '30');
  await A.click('#offer-form [type=submit]');
  assert.match(await A.textContent('#offer-form .form-error'), /already used/);
  await A.fill('#of-code', 'staff30'); await A.fill('#of-max', '300');
  await A.selectOption('#of-applies', 'selected'); await A.fill('#of-items-q', 'lipid'); await A.check('#of-items input[value="lipid"]');
  await A.click('#offer-form [type=submit]'); await toastHas(A, /Staff family 30% saved/);
  assert.match(await A.textContent('.offer-admin-list'), /STAFF30/);

  // a customer uses it
  const c = await page();
  await c.goto(BASE + '#/test/lipid'); await c.click('aside [data-cart-id="lipid"]');
  await c.evaluate((offers) => { const d = JSON.parse(localStorage.getItem('td_demo_v1')); d.offers = offers; localStorage.setItem('td_demo_v1', JSON.stringify(d)); }, (await db(A)).offers);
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
  await c.goto(BASE); await c.waitForSelector('.hero'); await c.evaluate((u) => { const d = JSON.parse(localStorage.getItem('td_demo_v1')); d.users = u; localStorage.setItem('td_demo_v1', JSON.stringify(d)); }, users);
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
  await A.click('[data-inv-new]'); await A.waitForSelector('#invoice-form');
  assert.equal(await A.$$eval('#inv-lines li', (l) => l.length), b.items.length);
  // charge ₹10 less on the first line; add an ESR done at the visit
  const first = A.locator('#inv-lines [data-line="0"]');
  const charged = Number(await first.inputValue()) - 10;
  await first.fill(String(charged));
  await A.fill('#inv-q', 'esr'); await A.click('#inv-results [data-add="esr"]');
  assert.equal(await A.$$eval('#inv-lines li', (l) => l.length), b.items.length + 1);
  // extra discount needs a reason; "paid" needs a mode
  await A.fill('#inv-disc', '50');
  await A.click('#invoice-form [type=submit]');
  assert.match(await A.textContent('#invoice-form .form-error'), /reason/);
  await A.fill('#inv-note', 'Regular patient');
  await A.check('input[name="payment_status"][value="paid"]');
  await A.click('#invoice-form [type=submit]');
  assert.match(await A.textContent('#invoice-form .form-error'), /How was it paid/);
  await A.selectOption('#inv-mode', 'UPI');
  const shown = await A.textContent('#inv-total');
  await A.click('#invoice-form [type=submit]');
  await hashIs(A, /#\/invoice\//); await A.waitForSelector('.invoice-sheet');
  d = await db(A);
  const inv = d.invoices.find((i) => i.booking_id === b.id);
  const esr = d.items.find((i) => i.id === 'esr');
  const lines = b.items.reduce((s, l) => s + l.final, 0) - 10 + esr.price;
  const before = lines - Math.min(b.coupon_discount || 0, lines);
  assert.equal(inv.extra_discount, 50); assert.equal(inv.total, before - 50 + (b.home_charge || 0));
  assert.equal(inv.payment_status, 'paid'); assert.equal(inv.payment_mode, 'UPI'); assert.equal(inv.discount_note, 'Regular patient');
  assert.equal(d.bookings.find((x) => x.id === b.id).items.length, b.items.length, 'booking lines unchanged');
  // the printed page
  const sheet = await A.textContent('.invoice-sheet');
  assert.ok(sheet.includes(shown.trim()), `total ${shown} on the sheet`);
  assert.match(sheet, /Rupees .* Only/); assert.match(sheet, /Regular patient/); assert.match(sheet, new RegExp(inv.invoice_no));
  assert.match(await A.textContent('.inv-stamp'), /Paid/);
  assert.ok(await A.isVisible('[data-print]'));
  assert.match(decodeURIComponent(await A.getAttribute('.invoice-tools .btn-wa', 'href')), new RegExp(`${inv.invoice_no}[\\s\\S]*paid by UPI`));
  assert.ok(!(await A.$('[data-delete]')), 'paid invoices have no delete button');
  ctx.inv = inv;
});

await test('invoices list: filters, totals, mark paid, CSV', async () => {
  await nav(A, '#/admin/invoices?period=all');
  await A.waitForSelector('#iv-list tbody tr');
  const all = (await db(A)).invoices;
  assert.match(await A.textContent('#iv-count'), new RegExp(`^${all.length} invoice`));
  await A.click('[data-pay="unpaid"]');
  const unpaid = all.filter((i) => i.payment_status !== 'paid');
  await A.waitForFunction((n) => document.querySelectorAll('#iv-list tbody tr').length === n || (n === 0 && document.querySelector('#iv-list .empty')), unpaid.length);
  assert.match(A.url(), /pay=unpaid/);
  // make one unpaid invoice for the test if the demo data has none
  if (!unpaid.length) {
    await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v1')); d.invoices[0].payment_status = 'unpaid'; d.invoices[0].payment_mode = ''; localStorage.setItem('td_demo_v1', JSON.stringify(d)); });
    await nav(A, '#/admin/invoices?period=all&pay=unpaid');
  }
  const id = await A.getAttribute('#iv-list [data-paid] >> nth=0', 'data-paid');
  await A.click(`[data-paid="${id}"]`); await A.click('.modal [data-mode="Cash"]');
  await toastHas(A, /paid by Cash/);
  assert.equal((await db(A)).invoices.find((i) => i.id === id).payment_mode, 'Cash');
  assert.ok(!(await A.$(`[data-paid="${id}"]`)));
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
  await A.click('[data-inv-new]'); await A.waitForSelector('#invoice-form');
  await A.click('#invoice-form [type=submit]'); await hashIs(A, /#\/invoice\//); await A.waitForSelector('.invoice-sheet');
  assert.match(await A.textContent('.inv-stamp'), /Unpaid/);
  const invId = (await A.evaluate(() => location.hash)).split('/').pop();
  await A.click('[data-delete]'); await A.click('.modal [data-ok]');
  await hashIs(A, /#\/admin\/booking\//); await A.waitForSelector('[data-inv-new]');
  assert.ok(!(await db(A)).invoices.some((i) => i.id === invId));
  // another customer can't open someone else's invoice
  const c = await page();
  await c.goto(BASE); await c.waitForSelector('.hero');
  await c.evaluate((data) => localStorage.setItem('td_demo_v1', data), JSON.stringify({ ...(await db(A)), session: null }));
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

await test('admin pages fit a phone screen', async () => {
  const p = await page({ width: 375, height: 760 }, { isMobile: true, hasTouch: true });
  await login(p, '9999999999', 'admin123');
  for (const h of ['#/admin', '#/admin/bookings', '#/admin/invoices?period=all', '#/admin/new', '#/admin/tests', '#/admin/offers', '#/admin/customers', '#/admin/settings']) {
    await nav(p, h);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${h} overflows by ${overflow}px`);
  }
  await p.context().close();
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
