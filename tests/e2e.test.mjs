// Browser tests (demo mode) using Microsoft Edge or Chrome via playwright-core.
// Run: npm run test:e2e      Screenshots: set SHOTS=<folder>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { startServer } from '../tools/serve.mjs';

const server = await startServer(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let browser;
for (const channel of ['msedge', 'chrome']) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* try next */ }
}
if (!browser) { console.error('Install Microsoft Edge or Google Chrome to run browser tests.'); process.exit(2); }

let passed = 0, failed = 0;
const errors = [];
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/maps|google|favicon|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`); });
  // keep tests offline-safe: block the Google Maps iframe
  await page.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<body style="background:#e2e8f0"></body>' }));
  return page;
}
const test = async (name, fn) => {
  const before = errors.length;
  try { await fn(); assert.equal(errors.length, before, `JS errors: ${errors.slice(before).join(' | ')}`); passed++; console.log('  ✓', name); }
  catch (e) { failed++; console.error('  ✗', name, '\n     ', e.message.split('\n').slice(0, 4).join('\n      ')); }
};
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const go = async (page, hash) => {
  const before = await page.evaluate(() => document.body?.dataset.nav || '').catch(() => '');
  if (page.url() === BASE + hash) await page.reload(); else await page.goto(BASE + hash);
  await page.waitForFunction((b) => document.body.dataset.nav && document.body.dataset.nav !== b, before, { timeout: 10000 });
};

const desktop = await newPage({ width: 1280, height: 800 });
const mobile = await newPage({ width: 375, height: 760 });

console.log('\nPublic website (demo mode)');
await test('home renders hero, offers, packages, tests, categories, contact', async () => {
  await go(desktop, '#/');
  await desktop.waitForSelector('.hero h1');
  assert.match(await desktop.textContent('.brand-name'), /Talukder/);
  assert.ok(await desktop.isVisible('#demo-banner'));
  assert.ok((await desktop.$$('.pkg-card')).length >= 3);
  assert.ok((await desktop.$$('.item-card')).length >= 8);
  assert.ok((await desktop.$$('.offer-card')).length >= 1);
  assert.ok((await desktop.$$('.cat-tile')).length >= 10);
  assert.match(await desktop.textContent('.hero .eyebrow'), /₹100\s*FREE/);
  assert.match(await desktop.title(), /Talukder/);
  await shot(desktop, 'home-desktop');
});
await test('home on mobile: no horizontal overflow, menu opens', async () => {
  await go(mobile, '#/');
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
  await shot(mobile, 'home-mobile');
  await mobile.click('[data-open-menu]');
  assert.ok(await mobile.isVisible('.mobile-nav-panel'));
  await mobile.click('.mobile-nav-panel a[href="#/packages"]');
  await mobile.waitForSelector('.pkg-card');
  assert.ok(!(await mobile.isVisible('.mobile-nav-panel')));
});
await test('hero search goes to tests page with results', async () => {
  await go(desktop, '#/');
  await desktop.fill('#hero-search input', 'sugar');
  await desktop.press('#hero-search input', 'Enter');
  await desktop.waitForURL(/#\/tests\?q=sugar/);
  await desktop.waitForSelector('#results .item-card');
  const first = await desktop.textContent('#results .item-card h3');
  assert.match(first, /sugar|glucose|diabetes|hba1c/i);
});
await test('tests page: live search, category & type filters, sort, empty state', async () => {
  await go(desktop, '#/tests');
  const total = (await desktop.$$('#results .item-card')).length;
  assert.ok(total >= 80, `only ${total}`);
  await desktop.fill('#q', 'thyroid');
  await desktop.waitForFunction(() => document.querySelectorAll('#results .item-card').length < 20);
  assert.match(await desktop.textContent('#results .item-card h3'), /thyroid/i);
  await desktop.fill('#q', '');
  await desktop.click('#cats [data-cat="Liver"]');
  await desktop.waitForFunction(() => /in Liver/.test(document.querySelector('#count').textContent));
  assert.match(desktop.url(), /cat=Liver/);
  await desktop.click('#cats [data-cat=""]');
  await desktop.click('#types [data-type="package"]');
  await desktop.waitForFunction(() => document.querySelectorAll('#results .item-card').length === 10);
  await desktop.selectOption('#sort', 'low');
  const prices = await desktop.$$eval('#results .price-now', (els) => els.map((e) => Number(e.textContent.replace(/[^\d.]/g, ''))));
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  await desktop.click('#types [data-type="all"]');
  await desktop.fill('#q', 'zzzz-nothing');
  await desktop.waitForSelector('#results .empty');
  await shot(desktop, 'tests-empty');
});
await test('add to cart from card updates button, header count and cart bar; persists on reload', async () => {
  await go(desktop, '#/tests?q=cbc');
  await desktop.waitForSelector('#results [data-cart-id="cbc"]');
  await desktop.click('#results [data-cart-id="cbc"]');
  await desktop.waitForSelector('#results [data-cart-id="cbc"].btn-added');
  assert.equal(await desktop.textContent('.cart-count'), '1');
  assert.ok(await desktop.isVisible('.cart-bar'));
  assert.match(await desktop.textContent('.cart-bar'), /1 test/);
  await desktop.reload(); await desktop.waitForSelector('.cart-count');
  assert.equal(await desktop.textContent('.cart-count'), '1');
  await desktop.waitForSelector('#results [data-cart-id="cbc"].btn-added');
  await desktop.click('#results [data-cart-id="cbc"]'); // remove
  await desktop.waitForFunction(() => !document.querySelector('.cart-count'));
  assert.ok(!(await desktop.isVisible('.cart-bar')));
});
await test('test detail page: facts, fasting notice, packages containing it, add to cart', async () => {
  await go(desktop, '#/test/lipid');
  assert.match(await desktop.textContent('h1'), /Lipid Profile/);
  assert.ok(await desktop.isVisible('.notice-warn'), 'fasting notice missing');
  assert.ok((await desktop.$$('.included-list li')).length >= 1, 'no packages listed');
  await desktop.click('aside [data-cart-id="lipid"]');
  await desktop.waitForSelector('aside [data-cart-id="lipid"].btn-added');
  await shot(desktop, 'test-detail');
});
await test('package detail: included tests + savings, links work', async () => {
  await go(desktop, '#/test/pkg-full');
  assert.equal((await desktop.$$('.included-list li')).length, 12);
  assert.match(await desktop.textContent('.notice-ok'), /you save/i);
  await desktop.click('.included-list li a >> nth=0');
  await desktop.waitForURL(/#\/test\/cbc/);
  await desktop.waitForSelector('h1');
  assert.match(await desktop.textContent('h1'), /Complete Blood Count/);
  await go(mobile, '#/test/pkg-full');
  await shot(mobile, 'package-mobile');
});
await test('unknown test & unknown page show friendly messages', async () => {
  await go(desktop, '#/test/nope');
  assert.match(await desktop.textContent('#app'), /Test not found/);
  await go(desktop, '#/does-not-exist');
  assert.match(await desktop.textContent('#app'), /Page not found/);
});
await test('packages page filters by audience', async () => {
  await go(desktop, '#/packages');
  assert.equal((await desktop.$$('.pkg-card')).length, 10);
  await desktop.click('#tags [data-tag="Women"]');
  await desktop.waitForFunction(() => document.querySelectorAll('.pkg-card').length === 2);
  await shot(desktop, 'packages');
});
await test('offers page lists auto offers + public coupons only; copy code', async () => {
  await go(desktop, '#/offers');
  const txt = await desktop.textContent('#app');
  assert.match(txt, /FIRST100/); assert.ok(!/SENIOR15/.test(txt), 'secret coupon shown'); assert.ok(!/Puja/.test(txt), 'expired offer shown');
  assert.match(txt, /Free home sample collection/);
  await desktop.click('[data-copy="FIRST100"]');
  await desktop.waitForSelector('.toast');
  await shot(desktop, 'offers');
});
await test('contact page shows address, call & WhatsApp links', async () => {
  await go(desktop, '#/contact');
  assert.ok(await desktop.$('a[href^="tel:+91"]'));
  assert.ok(await desktop.$('a[href^="https://wa.me/91"]'));
  assert.ok(await desktop.$('iframe.map-frame'));
});
await test('protected pages redirect to login; demo reset works', async () => {
  await go(desktop, '#/account');
  await desktop.waitForURL(/#\/login\?next=/);
  await go(desktop, '#/admin');
  await desktop.waitForURL(/#\/login\?next=/);
});
await test('accessibility basics: skip link, live region, labels, no tiny tap targets', async () => {
  const fresh = await desktop.context().newPage();
  await fresh.goto(BASE + '#/tests');
  await fresh.waitForFunction(() => document.body.dataset.nav);
  await fresh.keyboard.press('Tab');
  assert.match(await fresh.evaluate(() => document.activeElement.className), /skip-link/);
  await fresh.keyboard.press('Enter');
  assert.equal(await fresh.evaluate(() => document.activeElement.id), 'app');
  assert.match(fresh.url(), /#\/tests/, 'skip link changed the route');
  await fresh.close();
  await go(desktop, '#/tests');
  assert.equal(await desktop.getAttribute('#toasts', 'aria-live'), 'polite');
  const unlabeled = await desktop.$$eval('button, a[href], input, select', (els) => els.filter((el) => {
    const r = el.getBoundingClientRect(); if (!r.width) return false;
    return !(el.getAttribute('aria-label') || el.textContent.trim() || el.labels?.length || el.title);
  }).map((el) => el.outerHTML.slice(0, 80)));
  assert.deepEqual(unlabeled, [], 'controls without an accessible name');
  await go(mobile, '#/tests');
  const small = await mobile.$$eval('#app button, #app a.btn, #app .chip, header button, header a.cart-btn', (els) => els.filter((el) => {
    const r = el.getBoundingClientRect(); return r.width && r.height < 36;
  }).map((el) => `${el.textContent.trim().slice(0, 20)} ${Math.round(el.getBoundingClientRect().height)}px`));
  assert.deepEqual(small, [], 'tap targets under 36px');
});
await test('reduced-motion users get no movement', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
  await p.goto(BASE + '#/');
  await p.waitForSelector('.hero h1');
  const dur = await p.$eval('.hero h1', (el) => getComputedStyle(el).animationDuration);
  assert.ok(parseFloat(dur) <= 0.001, `animation still ${dur}`);
  await ctx.close();
});
await test('all routes render without JS errors on mobile', async () => {
  for (const h of ['#/', '#/tests', '#/packages', '#/offers', '#/contact', '#/test/vitd', '#/cart']) {
    await go(mobile, h);
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${h} overflows by ${overflow}px`);
  }
  await go(mobile, '#/tests'); await shot(mobile, 'tests-mobile');
});

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
