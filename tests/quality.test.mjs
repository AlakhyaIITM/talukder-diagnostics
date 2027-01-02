// Phase 8 quality checks in a real browser (demo mode):
//  1. one patient's whole journey: register → book → lab collects, uploads the report, bills → patient sees both
//  2. accessibility (axe-core, WCAG 2.2 A/AA) on every page, phone and desktop
//  3. layout: no sideways scrolling at 360 px and 1280 px on every page
//  4. keyboard only: skip link, visible focus, dialogs keep focus inside and give it back
// Run: npm run test:quality
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { startServer } from '../tools/serve.mjs';

const server = await startServer(0, { demo: true });
const BASE = `http://127.0.0.1:${server.address().port}/`;
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
let browser;
for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel }); break; } catch { /* next */ } }
if (!browser) { console.error('Install Microsoft Edge or Google Chrome to run browser tests.'); process.exit(2); }

let passed = 0, failed = 0;
const errors = [];
const test = async (name, fn) => {
  const before = errors.length;
  try { await fn(); assert.equal(errors.length, before, `JS errors: ${errors.slice(before).join(' | ')}`); passed++; console.log('  ✓', name); }
  catch (e) { failed++; const at = (e.stack || '').split('\n').find((l) => l.includes('quality.test.mjs')) || ''; console.error('  ✗', name, at.trim(), '\n     ', e.message.split('\n').slice(0, 400).join('\n      ')); }
};
async function page(viewport = { width: 1280, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/maps|favicon|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`); });
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Map</title>' }));
  return p;
}
const hashIs = (p, re) => p.waitForFunction((s) => new RegExp(s).test(location.hash), re.source, { polling: 100, timeout: 10000 })
  .catch(async (e) => { throw new Error(`waited for ${re} but the page is ${await p.evaluate(() => location.hash)}: ${await p.evaluate(() => document.querySelector('#app')?.innerText.slice(0, 200))}`); });
const nav = async (p, hash) => {
  const b = await p.evaluate(() => document.body?.dataset.nav || '').catch(() => '');
  if (p.url() === BASE + hash) await p.reload(); else await p.goto(BASE + hash);
  await p.waitForFunction((x) => document.body.dataset.nav && document.body.dataset.nav !== x, b, { polling: 100, timeout: 10000 });
};
const login = async (p, phone, pass) => {
  await nav(p, '#/login'); await p.fill('#f-phone', phone); await p.fill('#f-pass', pass);
  await p.click('#auth-form [type=submit]'); await p.waitForSelector('.user-chip');
};
const logout = async (p) => { await p.click('.user-chip'); await p.click('[data-logout]'); await p.waitForSelector('.user-chip', { state: 'detached' }); };
const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')));
const toastHas = (p, re) => p.waitForFunction((s) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(s).test(t.textContent)), re.source, { polling: 100, timeout: 8000 });

// ---------------------------------------------------------------------
console.log('\nwhole journey');
await test('register → book → admin collects, uploads report, bills → patient downloads report and sees the paid invoice', async () => {
  const p = await page({ width: 390, height: 800 }, { isMobile: true, hasTouch: true });
  // a new patient books a lipid profile at home
  await nav(p, '#/test/lipid'); await p.click('.mobile-buy [data-cart-id="lipid"]');
  await nav(p, '#/cart'); await p.click('#to-checkout');
  await hashIs(p, /#\/login/); await p.click('.auth-switch a'); await hashIs(p, /#\/register/);
  const phone = '8' + String(Date.now()).slice(-9);
  await p.fill('#f-name', 'Rina Barman'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'rina1234'); await p.check('#auth-form [name=consent]');
  await p.click('#auth-form [type=submit]'); await hashIs(p, /#\/checkout$/);
  await p.fill('#c-age', '41'); await p.selectOption('#c-gender', 'F');
  await p.fill('#c-addr', 'Ward 7, near the post office, Falakata');
  await p.click('.date-chip:nth-child(2)'); await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.check('#checkout [name=consent]'); await p.click('#checkout [type=submit]');
  await hashIs(p, /#\/booked\//); const no = (await p.textContent('.booking-no')).trim();
  const booking = (await db(p)).bookings.find((b) => b.booking_no === no);
  assert.equal(booking.status, 'pending');
  await logout(p);

  // the lab: confirm, sample taken and paid in full (the bill makes itself), then upload the report
  await login(p, '9999999999', 'admin123');
  await nav(p, `#/admin/booking/${booking.id}`);
  await p.click('.sheet-step [data-act="confirm"]'); await p.waitForSelector('#confirm-form');
  await p.click('#confirm-form [type=submit]'); await toastHas(p, /Confirmed/);
  await p.click('.sheet-step [data-act="collect"]'); await p.waitForSelector('#collect-form');
  await p.click('#collect-form [type=submit]'); await toastHas(p, /Sample taken · ₹/);
  await p.click('.sheet-step [data-act="upload"]'); await p.waitForSelector('#report-form');
  await p.setInputFiles('#rep-file', { name: 'lipid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await p.click('#report-form [type=submit]'); await toastHas(p, /Report uploaded/);
  await p.waitForSelector('#costs-form'); await p.click('#costs-form [type=submit]'); await toastHas(p, /Costs saved/);
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((x) => x.id === id)?.report_path, booking.id);
  const d = await db(p);
  const done = d.bookings.find((b) => b.id === booking.id);
  const inv = d.invoices.find((i) => i.booking_id === booking.id);
  assert.equal(done.status, 'completed'); assert.ok(done.report_path);
  assert.equal(inv.payment_status, 'paid'); assert.equal(inv.total, booking.total, 'invoice total = what the patient was quoted');
  await logout(p);

  // the patient sees the finished booking, the report and the paid invoice
  await login(p, phone, 'rina1234');
  await nav(p, `#/account/booking/${booking.id}`);
  assert.match(await p.textContent('#app'), /Completed/);
  const [popup] = await Promise.all([p.waitForEvent('popup'), p.click('[data-report]')]);
  await popup.close();
  await p.click('[data-invoice]'); await p.waitForSelector('.modal .price-lines'); // the invoice opens in a dialog
  const sheet = await p.textContent('.modal');
  assert.match(sheet, new RegExp(inv.invoice_no)); assert.match(sheet, /Paid by Cash/); assert.match(sheet, /Lipid/i);
  await p.context().close();
});

// ---------------------------------------------------------------------
// every page, as the person who would see it
const A = await page(); await login(A, '9999999999', 'admin123');
const data = await db(A);
const someBooking = data.bookings.find((b) => b.user_id && b.invoice_id && b.status === 'completed') || data.bookings[0];
const custBooking = data.bookings.find((b) => b.user_id === data.users?.find?.((u) => u.phone === '9876543210')?.id) || null;
const PAGES = {
  guest: ['#/', '#/tests', '#/packages', '#/test/vitd', '#/test/pkg-full', '#/offers', '#/contact', '#/cart', '#/login', '#/register', '#/privacy', '#/terms', '#/grievance', '#/nope'],
  customer: ['#/account', '#/account?tab=past', '#/account/tests', '#/account/family', '#/account/profile', '#/grievance', '#/checkout',
    ...(custBooking ? [`#/account/booking/${custBooking.id}`] : [])],
  admin: ['#/admin', '#/admin?tab=all', `#/admin/booking/${someBooking.id}`, `#/admin/booking/${someBooking.id}?details=1`, `#/invoice/${someBooking.invoice_id}`, '#/admin/new', '#/admin?tab=upload', '#/admin/invoices', '#/admin/expenses', '#/admin/rent', '#/admin/stock', '#/admin/referrals', '#/admin/routes',
    '#/admin/tests', '#/admin/offers', '#/admin/customers', '#/admin/referrals', '#/admin/referrals?tab=staff', '#/admin/referrals?tab=list', '#/admin/requests', '#/admin/settings'],
  collector: ['#/collector'],
};
const LOGINS = { guest: null, customer: ['9876543210', 'demo123'], admin: ['9999999999', 'admin123'], collector: ['9000000009', 'collect123'] };
async function asWho(who, viewport, extra) {
  const p = await page(viewport, extra);
  if (LOGINS[who]) await login(p, ...LOGINS[who]);
  if (who === 'customer') { await nav(p, '#/test/cbc'); await p.locator('[data-cart-id="cbc"]:visible').first().click(); } // so checkout has something
  return p;
}
// reduced motion (no movement), and every running fade or transition is finished before measuring,
// so colours and focus rings are checked as they finally look
const SETTLE = () => document.getAnimations().forEach((a) => { if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); });
const SIZES = { phone: [{ width: 360, height: 780 }, { isMobile: true, hasTouch: true, reducedMotion: 'reduce' }], desktop: [{ width: 1280, height: 900 }, { reducedMotion: 'reduce' }] };

console.log('\naccessibility (axe-core, WCAG 2.2 A and AA)');
for (const [size, [vp, extra]] of Object.entries(SIZES)) {
  await test(`no WCAG violations on any page (${size})`, async () => {
    const found = [];
    for (const who of Object.keys(PAGES)) {
      const p = await asWho(who, vp, extra);
      for (const h of PAGES[who]) {
        await nav(p, h);
        await p.evaluate(() => { document.querySelectorAll('.defer').forEach((s) => { s.style.contentVisibility = 'visible'; }); }); // check what's below the fold too
        await p.evaluate(AXE);
        await p.evaluate(SETTLE);
        const res = await p.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }));
        for (const v of res.violations) found.push(`${h} [${v.impact}] ${v.id}: ${v.help}\n        ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + (n.any[0]?.message ? ` (${n.any[0].message.slice(0, 110)})` : '')).join('\n        ')}`);
      }
      await p.context().close();
    }
    assert.equal(found.length, 0, `${found.length} problems:\n${found.join('\n')}`);
  });
}

console.log('\nlayout');
for (const [size, [vp, extra]] of Object.entries(SIZES)) {
  await test(`no page scrolls sideways (${size}, ${vp.width} px)`, async () => {
    const bad = [];
    for (const who of Object.keys(PAGES)) {
      const p = await asWho(who, vp, extra);
      for (const h of PAGES[who]) {
        await nav(p, h);
        const r = await p.evaluate(() => {
          const over = document.documentElement.scrollWidth - window.innerWidth;
          // elements that stick out past the right edge (ignoring scrollable strips and hidden things)
          const wide = [...document.querySelectorAll('#app *')].filter((e) => {
            const b = e.getBoundingClientRect(); if (!b.width || b.right <= window.innerWidth + 1) return false;
            for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return false; }
            return true;
          }).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`);
          return { over, wide };
        });
        if (r.over > 1 || r.wide.length) bad.push(`${h}: ${r.over}px wider ${r.wide.join(', ')}`);
      }
      await p.context().close();
    }
    assert.equal(bad.length, 0, bad.join('\n'));
  });
}

console.log('\nkeyboard');
await test('keyboard only: skip link first, every focused thing shows a ring, login works with Enter', async () => {
  const p = await page(undefined, { reducedMotion: 'reduce' }); // rings appear at once, without a fade
  await nav(p, '#/');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement.className), 'skip-link');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'app', 'skip link moves focus to the content');
  // tab through the first 40 stops: each must be visible and show a focus ring
  const noRing = [];
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab');
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await p.evaluate(SETTLE); // a ring that fades in is judged once it's fully there
    const r = await p.evaluate(() => {
      const e = document.activeElement; const s = getComputedStyle(e); const b = e.getBoundingClientRect();
      // a ring on the element, or (for search fields) a 2px ring on the box around it
      const ringOn = (x) => { const c = getComputedStyle(x); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || /\b0px 0px 0px 2px\b|\b2px\)?$/.test(c.boxShadow) || / 0px 0px 0px 2px/.test(c.boxShadow); };
      const ring = ringOn(e) || (e.parentElement && e.parentElement.matches(':focus-within') && ringOn(e.parentElement));
      return { name: `${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ')[0] : ''} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}"`, ring, seen: b.width > 0 && b.height > 0 };
    });
    if (!r.ring || !r.seen) noRing.push(`${r.name}${r.seen ? '' : ' (invisible)'}`);
  }
  assert.equal(noRing.length, 0, `no visible focus: ${noRing.join(', ')}`);
  // log in with the keyboard alone
  await nav(p, '#/login');
  await p.focus('#f-phone'); await p.keyboard.type('9876543210');
  await p.keyboard.press('Tab'); await p.keyboard.type('demo123'); await p.keyboard.press('Enter');
  await p.waitForSelector('.user-chip');
  await p.context().close();
});

await test('dialogs: focus goes in, Tab stays inside, Escape closes and focus returns to the button', async () => {
  await nav(A, '#/admin/referrals?tab=list');
  await A.focus('[data-add-ref]'); await A.keyboard.press('Enter');
  await A.waitForSelector('#referrer-form');
  await A.waitForFunction(() => !!document.activeElement.closest('.modal'), null, { timeout: 2000 }); // focus moves in just after it opens
  for (let i = 0; i < 25; i++) {
    await A.keyboard.press('Tab');
    assert.ok(await A.evaluate(() => !!document.activeElement.closest('.modal')), `Tab ${i + 1} left the dialog`);
  }
  await A.keyboard.press('Shift+Tab');
  assert.ok(await A.evaluate(() => !!document.activeElement.closest('.modal')), 'Shift+Tab left the dialog');
  await A.keyboard.press('Escape');
  await A.waitForSelector('#referrer-form', { state: 'detached' });
  assert.ok(await A.evaluate(() => document.activeElement.matches('[data-add-ref]')), 'focus back on “Add referrer”');
});

await test('mobile menu: opens from the keyboard, Escape closes it and focus returns', async () => {
  const p = await page({ width: 390, height: 800 }, { isMobile: true, hasTouch: true });
  await nav(p, '#/');
  await p.focus('[data-open-menu]'); await p.keyboard.press('Enter');
  await p.waitForSelector('#mobile-nav.open, .mobile-nav.open, body.menu-open', { timeout: 3000 });
  await p.keyboard.press('Escape');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-open-menu]')), `focus is on ${await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80))}`);
  await p.context().close();
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
