// Browser smoke test of the real customer flows against a LOCAL Supabase (Docker).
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
const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
// failed HTTP calls, except the deliberate wrong-password login (Supabase answers 400 invalid_grant)
p.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 400 && /\/auth\/v1\/token\?grant_type=password/.test(r.url()) && expectBadLogin)) errs.push(`${r.status()} ${r.request().method()} ${r.url().replace(B, '/')}`); });
let expectBadLogin = false;
await p.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
  `export const CONFIG = { SUPABASE_URL: '${env.API_URL}', SUPABASE_ANON_KEY: '${env.ANON_KEY}', PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in', COUNTRY_CODE: '91', CURRENCY: 'INR' }; export const DEMO_MODE = false;` }));
await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));

const hash = (re) => p.waitForFunction((s) => new RegExp(s).test(location.hash), re, { polling: 100, timeout: 15000 });
const text = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#app')?.textContent || ''), re, { polling: 100, timeout: 15000 });
let n = 0;
const step = (m) => console.log(`  ✓ ${++n}. ${m}`);

try {
  // register
  const phone = '8' + String(Date.now()).slice(-9);
  await p.goto(B + '#/register'); await p.waitForSelector('#f-name');
  if (!(await p.$eval('#demo-banner', (e) => e.hidden))) throw new Error('still in demo mode');
  await p.fill('#f-name', 'Smoke Tester'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'secret1');
  await p.click('#auth-form [type=submit]'); await hash('account$'); await text('No upcoming bookings');
  step('register → empty dashboard');

  // cart + hidden coupon + checkout with prescription
  await p.goto(B + '#/test/lipid'); await p.click('aside [data-cart-id="lipid"]');
  await p.goto(B + '#/cart'); await p.fill('#coupon-form input', 'SENIOR15'); await p.click('#coupon-form button');
  await p.waitForSelector('.coupon-applied'); step('hidden coupon via RPC');
  await p.click('#to-checkout'); await hash('checkout$'); await p.waitForSelector('#checkout');
  await p.fill('#c-age', '64'); await p.selectOption('#c-gender', 'M'); await p.fill('#c-addr', '22 Park Street, Kolkata 700016');
  await p.setInputFiles('#c-rx', { name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
  await p.click('.date-chip:nth-child(3)'); await p.waitForSelector('.slot-chip:not(.disabled)'); await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.click('#checkout [type=submit]');
  await Promise.race([hash('booked/'), p.waitForSelector('#co-error:not([hidden])').then(async () => { throw new Error(await p.textContent('#co-error')); })]);
  await p.waitForSelector('.booking-no');
  const total = (await p.textContent('.booked-facts')).match(/₹[\d,]+/)[0];
  if (total !== '₹425') throw new Error(`server price ${total}, expected ₹425 (₹500 − 15%)`);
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
  await p.fill('#pw-cur', 'nope123'); await p.fill('#pw-new', 'secret2'); await p.click('#pass-form [type=submit]');
  await p.waitForSelector('#pass-form .form-error:not([hidden])');
  expectBadLogin = false;
  await p.fill('#pw-cur', 'secret1'); await p.fill('#pw-new', 'secret2'); await p.click('#pass-form [type=submit]');
  await p.waitForFunction(() => /Password updated/.test(document.body.textContent), null, { timeout: 15000 });
  await p.click('.profile-grid [data-logout]'); await p.waitForSelector('.header-login');
  await p.goto(B + '#/login'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'secret2'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  step('profile save, wrong-password check, password change, login with the new one');

  if (errs.length) throw new Error('browser errors: ' + errs.join(' | '));
  console.log(`\n${n} passed`);
} catch (e) {
  console.error('  ✗', e.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await browser.close(); srv.close();
}
