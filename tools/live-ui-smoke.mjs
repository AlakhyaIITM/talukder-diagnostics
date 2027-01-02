// Browser smoke test of the real customer and admin flows against a LOCAL Supabase (Docker).
// Needs `npx supabase start` first. Run: npm run test:local-ui
// The site is served with the local URL + anon key injected in place of js/config.js,
// so no keys are ever written to the repo.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { startServer } from './serve.mjs';

const env = Object.fromEntries(execSync('npx supabase status -o env').toString().split('\n')
  .filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
if (!env.API_URL || !env.ANON_KEY) { console.error('Local Supabase is not running. Start it with: npx supabase start'); process.exit(2); }

const srv = await startServer(0);
const B = `http://127.0.0.1:${srv.address().port}/`;
let browser;
for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel }); break; } catch { /* next */ } }
// no service worker: it would fetch the real js/config.js (the hosted project) past the route below
const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
// failed HTTP calls, except the deliberate wrong-password login (Supabase answers 400 invalid_grant)
p.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 400 && /\/auth\/v1\/token\?grant_type=password|\/rpc\/change_my_password/.test(r.url()) && expectBadLogin)) errs.push(`${r.status()} ${r.request().method()} ${r.url().replace(B, '/')}`); });
let expectBadLogin = false;
await p.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
  `export const CONFIG = { SUPABASE_URL: '${env.API_URL}', SUPABASE_ANON_KEY: '${env.ANON_KEY}', PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in', COUNTRY_CODE: '91', CURRENCY: 'INR' }; export const DEMO_MODE = false;` }));
await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));

const hash = (re) => p.waitForFunction((s) => new RegExp(s).test(location.hash), re, { polling: 100, timeout: 15000 });
const text = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#app')?.textContent || ''), re, { polling: 100, timeout: 15000 });
let n = 0;
const step = (m) => console.log(`  ✓ ${++n}. ${m}`);

try {
  // the catalog is kept between visits: a returning visitor sees the tests even while Supabase is slow to answer
  await p.goto(B + '#/tests'); await p.waitForSelector('.item-card');
  if (!(await p.evaluate(() => JSON.parse(localStorage.getItem('td_catalog_v1') || 'null')?.items?.length))) throw new Error('catalog not saved');
  const slow = (r) => setTimeout(() => r.continue().catch(() => {}), 4000);
  await p.route(/\/rest\/v1\/(items|offers|settings)/, slow);
  const t0 = Date.now(); await p.reload(); await p.waitForSelector('.item-card', { timeout: 3000 });
  const ms = Date.now() - t0; await p.unroute(/\/rest\/v1\/(items|offers|settings)/, slow);
  step(`catalog from the saved copy while the API is slow (${ms} ms)`);

  // register
  const phone = '8' + String(Date.now()).slice(-9);
  await p.goto(B + '#/register'); await p.waitForSelector('#f-name');
  if (!(await p.$eval('#demo-banner', (e) => e.hidden))) throw new Error('still in demo mode');
  await p.fill('#f-name', 'Smoke Tester'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'secret12'); await p.check('#auth-form [name=consent]');
  await p.click('#auth-form [type=submit]'); await hash('account$'); await text('No upcoming bookings');
  step('register → empty dashboard');

  // cart + hidden coupon + checkout with prescription
  await p.goto(B + '#/test/lipid'); await p.click('aside [data-cart-id="lipid"]');
  await p.goto(B + '#/cart'); await p.fill('#coupon-form input', 'SENIOR15'); await p.click('#coupon-form button');
  await p.waitForSelector('.coupon-applied'); step('hidden coupon via RPC');
  await p.click('#to-checkout'); await hash('checkout$'); await p.waitForSelector('#checkout');
  await p.fill('#c-age', '64'); await p.selectOption('#c-gender', 'M'); await p.fill('#c-addr', '22 Station Road, Falakata');
  await p.setInputFiles('#c-rx', { name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
  await p.click('.date-chip:nth-child(3)'); await p.waitForSelector('.slot-chip:not(.disabled)'); await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.check('#checkout [name=consent]'); await p.click('#checkout [type=submit]');
  await Promise.race([hash('booked/'), p.waitForSelector('#co-error:not([hidden])').then(async () => { throw new Error(await p.textContent('#co-error')); })]);
  await p.waitForSelector('.booking-no');
  const total = (await p.textContent('.booked-facts')).match(/₹[\d,]+/)[0];
  if (total !== '₹608') throw new Error(`server price ${total}, expected ₹608 (Lipid Profile ₹715 − 15%, rounded)`);
  step(`checkout → ${await p.textContent('.booking-no')} at ${total} (priced by the server), prescription uploaded`);

  // dashboard, detail, cancel
  await p.goto(B + '#/account'); await p.waitForSelector('.booking-card'); step('booking listed on the dashboard');
  await p.click('.booking-card'); await hash('account/booking/'); await p.waitForSelector('.timeline');
  await p.click('[data-rx]').catch(() => {}); // opens a signed URL in a new tab
  await p.click('[data-cancel]'); await p.click('.modal [data-ok]'); await text('This booking was cancelled');
  step('detail + cancel (RPC)');

  // family
  await p.goto(B + '#/account/family'); await p.click('.empty [data-add]');
  await p.fill('#m-name', 'Live Mum'); await p.fill('#m-age', '55'); await p.click('#member-form [type=submit]');
  await p.waitForSelector('[aria-label="Remove Live Mum"]');
  await p.click('[aria-label="Remove Live Mum"]'); await p.click('.modal [data-ok]'); await text('No family members yet');
  step('family add + remove');

  // profile + password
  await p.goto(B + '#/account/profile'); await p.waitForSelector('#profile-form');
  await p.fill('#p-dob', '1995-03-10'); await p.click('#profile-form [type=submit]');
  await p.waitForFunction(() => document.querySelector('#p-dob')?.value === '1995-03-10' && /Profile saved/.test(document.body.textContent));
  expectBadLogin = true;
  await p.fill('#pw-cur', 'nope123'); await p.fill('#pw-new', 'secret23'); await p.click('#pass-form [type=submit]');
  await p.waitForSelector('#pass-form .form-error:not([hidden])');
  expectBadLogin = false;
  await p.fill('#pw-cur', 'secret12'); await p.fill('#pw-new', 'secret23'); await p.click('#pass-form [type=submit]');
  await p.waitForFunction(() => /Password updated/.test(document.body.textContent), null, { timeout: 15000 });
  await p.click('.profile-grid [data-logout]'); await p.waitForSelector('.header-login');
  await p.goto(B + '#/login'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'secret23'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  step('profile save, wrong-password check, password change, login with the new one');

  // ---------- admin panel against the real database (RLS + RPCs) ----------
  // The admin is made the same way SETUP.md says: sign up, then promote with SQL (here: service key).
  const { createClient } = await import('@supabase/supabase-js');
  const adminPhone = '7' + String(Date.now()).slice(-9);
  const anonSb = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const su = await anonSb.auth.signUp({ email: `91${adminPhone}@phone.talukderdiagnostics.in`, password: 'adminX12', options: { data: { name: 'Smoke Admin', phone: adminPhone } } });
  if (su.error) throw su.error;
  const service = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const pr = await service.from('profiles').update({ role: 'admin' }).eq('id', su.data.user.id);
  if (pr.error) throw pr.error;
  await p.goto(B + '#/account/profile'); await p.click('.profile-grid [data-logout]'); await p.waitForSelector('.header-login');
  await p.goto(B + '#/login'); await p.waitForSelector('#f-phone');
  await p.fill('#f-phone', adminPhone); await p.fill('#f-pass', 'adminX12'); await p.click('#auth-form [type=submit]');
  await hash('admin$'); await p.waitForSelector('#td-list');
  step('admin login → Today');

  // walk-in for the smoke customer → linked to their account; then move it along
  await p.goto(B + '#/admin/new'); await p.waitForSelector('#walkin');
  await p.fill('#wk-phone', phone); await p.waitForSelector('#wk-match.ok');
  await p.check('#wk-match [name=link_account]'); // staff checked with the patient that the account is theirs
  await p.fill('#wk-search', 'cbc'); await p.click('#wk-results [data-add="cbc"]');
  await p.click('#walkin [type=submit]'); await hash('admin/booking/');
  await p.click('.sheet-step [data-act="collect"]'); await p.waitForSelector('#collect-form');
  await p.click('#collect-form .pay-chip:has-text("Nothing yet")'); await p.click('#collect-form [type=submit]');
  await p.waitForSelector('.sheet-step [data-act="pay"]', { timeout: 15000 });
  const wk = await service.from('bookings').select('*').eq('id', decodeURIComponent((await p.evaluate(() => location.hash)).split('/').pop())).single();
  if (wk.error || wk.data.status !== 'sample_collected' || wk.data.source !== 'walkin' || !wk.data.user_id) throw new Error('walk-in not saved as expected: ' + JSON.stringify(wk.data || wk.error));
  step(`walk-in ${wk.data.booking_no} linked to the customer, marked sample collected`);

  // invoice for the walk-in: ₹20 extra discount, paid by UPI; the customer can read it, nobody else
  await p.waitForLoadState('networkidle'); // the booking page has finished re-rendering after the status change
  await p.click('[data-act="edit_bill"]'); await p.waitForSelector('#invoice-form');
  await p.fill('#inv-disc', '20'); await p.fill('#inv-note', 'Smoke test');
  await p.click('[data-pay-full]'); await p.selectOption('#inv-mode', 'UPI');
  await p.click('#invoice-form [type=submit]'); await p.waitForSelector('#invoice-form', { state: 'detached' });
  await p.click('#bill-box a[href^="#/invoice/"]'); await hash('invoice/'); await p.waitForSelector('.invoice-sheet');
  const invRow = await service.from('invoices').select('*').eq('booking_id', wk.data.id).single();
  if (invRow.error || Number(invRow.data.total) !== Number(wk.data.total) - 20 || invRow.data.payment_mode !== 'UPI' || invRow.data.payment_status !== 'paid' || Number(invRow.data.amount_paid) !== Number(invRow.data.total)) throw new Error('invoice not saved as expected: ' + JSON.stringify(invRow.data || invRow.error));
  if (!/Rupees .* Only/.test(await p.textContent('.invoice-sheet'))) throw new Error('amount in words missing');
  step(`invoice ${invRow.data.invoice_no} created (${invRow.data.total}), printable page shown`);

  // bookings list sees both bookings (paged fetch)
  await p.goto(B + '#/admin?tab=all'); await p.waitForSelector('#td-q');
  await p.fill('#td-q', phone); await p.waitForFunction(() => document.querySelectorAll('.admin-table tbody tr').length === 2, null, { polling: 100, timeout: 15000 });
  step('Today list (All) + search');

  // catalogue price edit goes through RLS and back
  await p.goto(B + '#/admin/tests'); await p.waitForSelector('#ct-q');
  await p.fill('#ct-q', 'ESR'); // the list shows 60 rows at a time; find the row first
  const row = p.locator('tr[data-row="esr"]'); await row.waitFor();
  const old = await row.locator('[data-field="price"]').inputValue();
  await row.locator('[data-field="price"]').fill(String(Number(old) + 1)); await row.locator('[data-field="price"]').press('Enter');
  await p.waitForFunction(() => /saved/.test(document.querySelector('.toast-wrap')?.textContent || document.body.textContent), null, { polling: 100, timeout: 15000 });
  const esr = await service.from('items').select('price').eq('id', 'esr').single();
  if (esr.data?.price !== Number(old) + 1) throw new Error(`price not saved: ${JSON.stringify(esr.data)}`);
  await row.locator('[data-field="price"]').fill(old); await row.locator('[data-field="price"]').press('Enter');
  for (let i = 0; i < 50 && (await service.from('items').select('price').eq('id', 'esr').single()).data?.price !== Number(old); i++) await p.waitForTimeout(100);
  step('catalogue inline price edit saved in the database');

  // reset the customer's password (RPC), then the customer logs in with it
  await p.goto(B + '#/admin/customers'); await p.waitForSelector('#cu-q');
  await p.fill('#cu-q', phone); await p.waitForFunction(() => document.querySelectorAll('.admin-table tbody tr').length === 1, null, { polling: 100, timeout: 15000 });
  await p.click('[data-reset]'); await p.fill('#rp-pass', 'fresh123'); await p.click('.modal [data-do]'); await p.waitForSelector('.modal .btn-wa');
  const cust = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const li = await cust.auth.signInWithPassword({ email: `91${phone}@phone.talukderdiagnostics.in`, password: 'fresh123' });
  if (li.error) throw new Error('customer could not log in with the reset password: ' + li.error.message);
  if ((await cust.from('invoices').select('id')).data?.length) throw new Error('a customer read the invoices table');
  const own = await cust.from('my_invoices').select('id, invoice_no');
  if (own.error || own.data.length !== 1 || own.data[0].id !== invRow.data.id) throw new Error('customer should see exactly their one invoice: ' + JSON.stringify(own.data || own.error));
  step('admin password reset (RPC) → customer logs in with it and sees only their invoice');

  // collector: admin makes a staff account a collector, routes a home visit to them, they mark it collected on their phone
  const colPhone = '6' + String(Date.now()).slice(-9);
  const cs = await anonSb.auth.signUp({ email: `91${colPhone}@phone.talukderdiagnostics.in`, password: 'collect1', options: { data: { name: 'Smoke Collector', phone: colPhone } } });
  if (cs.error) throw cs.error;
  await p.keyboard.press('Escape'); // close the password dialog
  await p.goto(B + '#/admin'); await p.waitForSelector('#td-list');
  await p.goto(B + '#/admin/customers'); await p.waitForSelector('#cu-q');
  await p.fill('#cu-q', colPhone); await p.waitForFunction(() => document.querySelectorAll('.admin-table tbody tr').length === 1, null, { polling: 100, timeout: 15000 });
  await p.click('[data-role]'); await p.selectOption('#rl-lab', 'falakata'); await p.click('.modal [data-promote]');
  await text('Phlebotomist · Falakata');
  const colRow = await service.from('profiles').select('role, lab_id').eq('id', cs.data.user.id).single();
  if (colRow.data?.role !== 'collector' || colRow.data?.lab_id !== 'falakata') throw new Error('collector role not saved: ' + JSON.stringify(colRow.data || colRow.error));
  await p.goto(B + '#/admin/new'); await p.waitForSelector('#walkin');
  await p.fill('#wk-phone', phone); await p.waitForSelector('#wk-match.ok');
  await p.fill('#wk-search', 'cbc'); await p.click('#wk-results [data-add="cbc"]');
  await p.click('label.option-card:has(input[name="collection"][value="home"])');
  await p.fill('#wk-addr', '5 Hospital Para, Falakata'); await p.selectOption('#wk-lab', 'falakata');
  await p.click('#walkin [type=submit]'); await hash('admin/booking/');
  const homeId = decodeURIComponent((await p.evaluate(() => location.hash)).split('/').pop());
  const hb = await service.from('bookings').select('slot_date, lab_id').eq('id', homeId).single();
  await p.goto(B + `#/admin/routes?date=${hb.data.slot_date}&lab=falakata`);
  await p.waitForSelector(`[data-stop="${homeId}"] [data-assign]`);
  await p.selectOption(`[data-stop="${homeId}"] [data-assign]`, cs.data.user.id);
  await p.waitForSelector(`[data-collector="${cs.data.user.id}"] [data-stop="${homeId}"]`);
  step('make collector (RPC), home walk-in at Falakata, assigned on the Routes page (RPC)');

  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const cp = await cctx.newPage();
  cp.on('pageerror', (e) => errs.push('collector: ' + e.message));
  await cp.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
    `export const CONFIG = { SUPABASE_URL: '${env.API_URL}', SUPABASE_ANON_KEY: '${env.ANON_KEY}', PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in', COUNTRY_CODE: '91', CURRENCY: 'INR' }; export const DEMO_MODE = false;` }));
  await cp.goto(B + '#/login'); await cp.waitForSelector('#f-phone');
  await cp.fill('#f-phone', colPhone); await cp.fill('#f-pass', 'collect1'); await cp.click('#auth-form [type=submit]');
  await cp.waitForFunction(() => /#\/collector$/.test(location.hash), null, { polling: 100, timeout: 15000 });
  if (hb.data.slot_date !== (await cp.evaluate(() => new Date(Date.now() + 19800000).toISOString().slice(0, 10)))) await cp.click('[data-day]:nth-child(2)');
  await cp.waitForSelector(`[data-collect="${homeId}"]`, { timeout: 15000 });
  await cp.click(`[data-collect="${homeId}"]`); await cp.fill('#cl-amount', '300'); await cp.click('#collect-form [type=submit]');
  await cp.waitForSelector(`[data-visit="${homeId}"].visit-done`, { timeout: 15000 });
  const done = await service.from('bookings').select('status, amount_collected, collected_mode, collected_at').eq('id', homeId).single();
  if (done.data?.status !== 'sample_collected' || Number(done.data.amount_collected) !== 300 || done.data.collected_mode !== 'Cash' || !done.data.collected_at) throw new Error('collection not saved: ' + JSON.stringify(done.data || done.error));
  await cctx.close();
  step('collector logs in → My route → marks the visit collected, ₹300 cash (RPC)');

  // referrals: add a pharmacy in the UI, pick it on a walk-in drawn by the collector; both reports count it
  await p.goto(B + '#/admin/referrals?tab=list'); await p.waitForSelector('.admin-actions [data-add-ref]');
  const refName = `Smoke Pharmacy ${colPhone.slice(-4)}`;
  await p.click('.admin-actions [data-add-ref]'); await p.click('#referrer-form label.pay-chip:has(input[value="pharmacy"])');
  await p.fill('#rr-name', refName); await p.click('#referrer-form [type=submit]');
  await text(refName);
  const rr = await service.from('referrers').select('id, kind, fee_per_sample, active').eq('name', refName).single();
  if (rr.error || rr.data.kind !== 'pharmacy' || Number(rr.data.fee_per_sample) !== 0) throw new Error('referrer not saved: ' + JSON.stringify(rr.data || rr.error));
  await p.goto(B + '#/admin/new'); await p.waitForSelector('#walkin');
  await p.fill('#wk-phone', phone); await p.waitForSelector('#wk-match.ok');
  await p.fill('#wk-search', 'cbc'); await p.click('#wk-results [data-add="cbc"]');
  await p.selectOption('#wk-ref', rr.data.id);
  await p.selectOption('#wk-status', 'sample_collected'); await p.selectOption('#wk-drawn', cs.data.user.id);
  await p.click('#walkin [type=submit]'); await hash('admin/booking/');
  const refId = decodeURIComponent((await p.evaluate(() => location.hash)).split('/').pop());
  const rb = await service.from('bookings').select('referrer_id, referred_by, drawn_by').eq('id', refId).single();
  if (rb.data?.referrer_id !== rr.data.id || rb.data.referred_by !== refName || rb.data.drawn_by !== cs.data.user.id) throw new Error('referral not saved: ' + JSON.stringify(rb.data || rb.error));
  await p.goto(B + '#/admin/referrals?tab=report&period=all'); await p.waitForSelector(`[data-row="${rr.data.id}"]`);
  const cells = await p.$$eval(`[data-row="${rr.data.id}"] td`, (t) => t.map((x) => x.textContent.trim()));
  if (cells[1] !== '1') throw new Error('report row: ' + cells.join(' | '));
  await p.click('[data-tab="fees"]'); await p.waitForSelector(`[data-fee="${cs.data.user.id}"]`);
  const sc = await p.$$eval(`[data-fee="${cs.data.user.id}"] td`, (t) => t.map((x) => x.textContent.trim()));
  if (sc[1] !== '2') throw new Error('staff row (home visit + walk-in): ' + sc.join(' | '));
  // an expense goes in through RLS and shows in the profit strip
  await p.goto(B + '#/admin/expenses'); await p.waitForSelector('#profit-strip');
  await p.click('.admin-actions [data-add]'); await p.fill('#ex-amount', '123'); await p.fill('#ex-note', 'Smoke expense');
  await p.click('#expense-form [type=submit]'); await p.waitForSelector('#ex-table');
  const ex = await service.from('expenses').select('id, amount, category').eq('note', 'Smoke expense').single();
  if (ex.error || Number(ex.data.amount) !== 123) throw new Error('expense not saved: ' + JSON.stringify(ex.data || ex.error));
  await service.from('expenses').delete().eq('id', ex.data.id);
  step('pharmacy (referrers are never paid), picked on a walk-in drawn by the phlebotomist; referral report and fees count it; an expense saved');

  // Google review link: set in settings → button on the contact page, structured data in <head>
  await p.goto(B + '#/admin/settings'); await p.waitForSelector('#lb-review_url-0');
  await p.fill('#lb-review_url-0', 'https://g.page/r/smoke-test/review'); await p.click('#settings-form [type=submit]');
  await p.waitForFunction(() => /Settings saved/.test(document.querySelector('#toasts')?.textContent || ''), null, { polling: 100, timeout: 15000 });
  await p.goto(B + '#/contact'); await p.waitForSelector('.lab-card[data-lab="falakata"] [data-review]');
  const ld = JSON.parse(await p.$eval('#ld-business', (e) => e.textContent));
  if (ld[0]?.['@type'] !== 'MedicalBusiness') throw new Error('structured data missing');
  const st = await service.from('settings').select('data').eq('id', 1).single();
  await service.from('settings').update({ data: { ...st.data.data, labs: st.data.data.labs.map((l) => ({ ...l, review_url: '' })) } }).eq('id', 1);
  step('Google review link saved in settings, shown on the contact page, schema.org data present');

  if (errs.length) throw new Error('browser errors: ' + errs.join(' | '));
  console.log(`\n${n} passed`);
} catch (e) {
  console.error('  ✗', e.message.split('\n').slice(0, process.env.SMOKE_DEBUG ? 12 : 1).join('\n'), (e.stack || '').split('\n').find((l) => l.includes('live-ui-smoke')) || '');
  process.exitCode = 1;
} finally {
  await browser.close(); srv.close();
}
