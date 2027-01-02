// Browser tests (demo mode) using Microsoft Edge or Chrome via playwright-core.
// Run: npm run test:e2e      Screenshots: set SHOTS=<folder>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { startServer } from '../tools/serve.mjs';

const server = await startServer(0, { demo: true });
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
  // anything the site's Content-Security-Policy (from _headers) blocks fails the test
  await page.exposeFunction('__cspViolation', (v) => errors.push(`CSP blocked ${v}`));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__cspViolation(`${e.effectiveDirective} ${e.blockedURI}`)));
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
  assert.equal(await desktop.getAttribute('.finder-tab[aria-selected=true]', 'data-key'), 'popular', 'most-booked tests are the first tab of the concern picker');
  assert.equal((await desktop.$$('#fp .finder-row')).length, 4);
  assert.ok((await desktop.$$('.offer-card')).length >= 1);
  assert.ok((await desktop.$$('.cat-tile')).length >= 10);
  assert.match(await desktop.textContent('.hero .eyebrow'), /₹100\s*FREE/);
  assert.match(await desktop.textContent('#partner h2'), /GD Labs/);
  assert.equal((await desktop.$$('#partner .partner-accr li')).length, 5);
  assert.match(await desktop.textContent('#partner .partner-note'), /as published by General Diagnostics International/);
  assert.equal(await desktop.getAttribute('.hero-trust', 'href'), 'https://gd-lab.com/', 'the GD Labs line opens their official site');
  assert.equal(await desktop.getAttribute('.hero-trust', 'target'), '_blank');
  assert.equal(await desktop.$('#reviews'), null, 'no made-up testimonials: the section waits for Google reviews or real quotes');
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
  await mobile.waitForSelector('.mobile-nav-panel', { state: 'hidden', timeout: 2000 }); // it slides out first
});
await test('phone dialogs: drag the handle down a little and it springs back; flick it and it closes', async () => {
  await go(mobile, '#/');
  const open = () => mobile.evaluate(() => { window.__res = undefined; import('./js/ui.js').then(({ confirmBox }) => confirmBox('Swipe test?').then((r) => { window.__res = r; })); });
  const drag = (dy, ms) => mobile.evaluate(async ([dy, ms]) => {
    const h = document.querySelector('.modal-backdrop:not(.closing) .sheet-handle'); const r = h.getBoundingClientRect();
    const x = r.left + r.width / 2, y0 = r.top + 8; const at = (type, y) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true }));
    at('pointerdown', y0);
    for (let i = 1; i <= 6; i++) { await new Promise((res) => setTimeout(res, ms / 6)); at('pointermove', y0 + (dy * i) / 6); }
    at('pointerup', y0 + dy);
  }, [dy, ms]);
  await open(); await mobile.waitForSelector('.modal .sheet-handle', { state: 'visible' });
  await mobile.waitForTimeout(350);
  await drag(40, 600); // slow, short: stays open and returns to its place
  await mobile.waitForTimeout(500);
  assert.ok(await mobile.$('.modal-backdrop:not(.closing)'), 'a small drag does not close');
  assert.match(await mobile.$eval('.modal', (m) => m.style.transform), /translate3d\(0px, 0px, 0px\)/);
  await drag(-80, 300); await mobile.waitForTimeout(500); // pulled up: resists, then settles back
  assert.ok(await mobile.$('.modal-backdrop:not(.closing)'));
  await drag(120, 90); // quick flick: momentum carries it shut
  await mobile.waitForFunction(() => !document.querySelector('.modal-backdrop'), null, { timeout: 2000 });
  assert.equal(await mobile.evaluate(() => window.__res), false, 'swiping away = Cancel');
  assert.ok(!(await mobile.evaluate(() => document.body.classList.contains('no-scroll'))), 'page scrolls again');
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
await test('hero search suggests tests as you type; arrow keys and Enter open one, Escape closes', async () => {
  await go(desktop, '#/');
  const box = '#hero-search input';
  await desktop.fill(box, 'thyro');
  await desktop.waitForSelector('#hs-list:not([hidden]) [role=option]');
  assert.equal(await desktop.getAttribute(box, 'aria-expanded'), 'true');
  assert.match(await desktop.textContent('#hs-o0'), /thyro/i);
  assert.match(await desktop.textContent('#hs-list .hs-all'), /See all \d+ results/);
  await desktop.press(box, 'Escape');
  assert.equal(await desktop.isHidden('#hs-list'), true, 'Escape closes the list');
  await desktop.press(box, 'ArrowDown'); await desktop.press(box, 'ArrowDown');
  assert.equal(await desktop.getAttribute(box, 'aria-activedescendant'), 'hs-o0');
  const name = (await desktop.textContent('#hs-o0 b')).trim();
  await desktop.press(box, 'Enter');
  await desktop.waitForURL(/#\/test\//);
  await desktop.waitForFunction((n) => document.querySelector('h1')?.textContent.trim() === n, name, { timeout: 8000 }); // the test page replaces the home page
});
await test('"What would you like to check?": tabs switch the list, arrow keys move, Add puts a test in the cart', async () => {
  await go(desktop, '#/');
  await desktop.click('.finder-tab[data-key=thyroid]');
  assert.equal(await desktop.getAttribute('.finder-tab[data-key=thyroid]', 'aria-selected'), 'true');
  assert.equal(await desktop.getAttribute('#fp', 'aria-labelledby'), 'ft-thyroid');
  assert.match(await desktop.textContent('#fp'), /Thyroid|TSH|T3|T4/);
  await desktop.press('.finder-tab[data-key=thyroid]', 'ArrowRight');
  assert.equal(await desktop.evaluate(() => document.activeElement.dataset.key), 'heart');
  assert.match(await desktop.textContent('#fp'), /Lipid|Cholesterol|Apo/i);
  await desktop.click('#fp [data-cart-id]');
  await desktop.waitForSelector('.cart-count');
  assert.equal(await desktop.textContent('.cart-count'), '1');
  await desktop.click('#fp [data-cart-id]'); // and out again
  await desktop.waitForFunction(() => !document.querySelector('.cart-count'));
  // FAQ answers come from the settings
  await desktop.click('.faq-item summary >> nth=0');
  assert.match(await desktop.textContent('.faq-item[open] .faq-a'), /free/i);
});
await test('empty search box shows recent and most-booked tests; recent can be cleared; picked concern is remembered', async () => {
  await go(desktop, '#/');
  const box = '#hero-search input';
  await desktop.click(box);
  await desktop.waitForSelector('#hs-list:not([hidden]) [role=group]');
  assert.match(await desktop.textContent('#hs-list'), /Recent/, 'the test opened earlier is listed');
  assert.match(await desktop.textContent('#hs-list'), /Most booked/);
  const clear = desktop.locator('#hs-list .hs-clear');
  await clear.click();
  assert.doesNotMatch(await desktop.textContent('#hs-list'), /Recent/, 'clearing removes the recent group');
  assert.equal(await desktop.evaluate(() => localStorage.getItem('td_recent')), null);
  await desktop.press(box, 'Escape');
  // the concern picked in the previous test (heart) is selected again
  assert.equal(await desktop.getAttribute('.finder-tab[data-key=heart]', 'aria-selected'), 'true');
  // the cart toast names the test
  await desktop.click('#fp [data-cart-id]');
  await desktop.waitForSelector('.toast');
  assert.match(await desktop.textContent('.toast:last-child'), /added · 1 in cart/);
  await desktop.click('#fp [data-cart-id]');
  await desktop.waitForFunction(() => !document.querySelector('.cart-count'));
});
await test('hero booking card: pick a checkup, the total follows, Continue puts it in the cart', async () => {
  await go(desktop, '#/');
  const picks = desktop.locator('#quick-book .qb-pick');
  assert.equal(await picks.count(), 3);
  const second = picks.nth(1);
  const price = (await second.locator('.qb-pick-price b').textContent()).trim();
  const name = (await second.locator('.qb-pick-body b').textContent()).trim();
  await second.click();
  assert.equal((await desktop.textContent('#qb-total')).trim(), price);
  await desktop.press('#quick-book input[name=qb]:checked', 'ArrowDown'); // native radios: arrow keys move the choice
  assert.equal(await desktop.$eval('#quick-book input[name=qb]:checked', (el) => [...el.form.qb].indexOf(el)), 2);
  await desktop.press('#quick-book input[name=qb]:checked', 'ArrowUp');
  await desktop.click('#quick-book button[type=submit]');
  await desktop.waitForURL(/#\/cart/);
  await desktop.waitForSelector('.cart-count');
  assert.match(await desktop.textContent('#app'), new RegExp(name.slice(0, 20).replace(/[()]/g, '.')));
  await desktop.evaluate(() => { localStorage.removeItem('td_cart_v1'); });
  await desktop.reload(); await desktop.waitForSelector('#app h1, #app h2');
});
await test('offers: Copy puts the coupon code on the clipboard', async () => {
  await desktop.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await go(desktop, '#/');
  const btn = desktop.locator('.offer-card [data-copy-code]').first();
  const code = await btn.getAttribute('data-copy-code');
  await btn.click();
  await desktop.waitForSelector('.toast');
  assert.match(await desktop.textContent('.toast:last-child'), new RegExp(`Code ${code} copied`));
  assert.equal(await desktop.evaluate(() => navigator.clipboard.readText()), code);
});
await test('phone: the bottom dock calls, chats, books, and turns into the cart once something is added', async () => {
  await go(mobile, '#/');
  assert.ok(await mobile.isVisible('.dock'));
  assert.ok(!(await mobile.isVisible('.wa-float')), 'the dock replaces the chat bubble on phones');
  assert.match(await mobile.getAttribute('.dock a[href^="tel:"]', 'href'), /^tel:\+91\d{10}$/);
  assert.match(await mobile.getAttribute('.dock a[href*="wa.me"]', 'href'), /wa\.me/);
  assert.match(await mobile.textContent('.dock-main'), /Book a test/);
  assert.match(await mobile.getAttribute('.dock a:has-text("Reports")', 'href'), /account%2Ftests|account\/tests/, 'reports are one tap away');
  const mainW = await mobile.evaluate(() => document.querySelector('.dock-main').getBoundingClientRect().width);
  assert.ok(mainW >= 130, `the Book button keeps room for its label (${mainW}px)`);
  await mobile.locator('.rail [data-cart-id]').first().click();
  await mobile.waitForFunction(() => /1 test/.test(document.querySelector('.dock-main')?.textContent || ''));
  assert.equal(await mobile.getAttribute('.dock-main', 'href'), '#/cart');
  assert.ok(!(await mobile.isVisible('.cart-bar')), 'no second bar on top of the dock');
  await mobile.locator('.rail [data-cart-id]').first().click();
  await mobile.waitForFunction(() => /Book a test/.test(document.querySelector('.dock-main')?.textContent || ''));
  await go(mobile, '#/cart');
  assert.ok(!(await mobile.isVisible('.dock')), 'no dock on the cart page, which has its own buttons');
});
await test('home: until the owner adds photos, the lab gallery shows sample pictures marked as illustrations', async () => {
  await go(desktop, '#/');
  await desktop.waitForSelector('.gal-grid');
  assert.equal(await desktop.locator('.gal-grid li').count(), 4);
  assert.equal(await desktop.locator('.gal-tag').count(), 4);
  assert.match(await desktop.getAttribute('.gal-grid img', 'alt'), /^Illustration:/);
  assert.match(await desktop.textContent('.gallery .section-head'), /Sample pictures/);
  assert.match(await desktop.getAttribute('.gal-maps a', 'href'), /^https:\/\/maps\.google\.com/);
  await desktop.click('.gal-open'); await desktop.waitForSelector('.gal-big img');
  assert.match(await desktop.textContent('.gal-big'), /not a photo of our lab/);
  await desktop.keyboard.press('Escape');
});
await test('home: one bestseller label; the labs card beside the FAQ switches labs with tabs and arrow keys', async () => {
  await go(desktop, '#/');
  assert.ok((await desktop.locator('.tag-accent', { hasText: 'Bestseller' }).count()) <= 1);
  await desktop.waitForSelector('#contact .lab-tabs');
  assert.ok(await desktop.isVisible('#contact .lab-panel[data-lab="falakata"]'));
  assert.ok(!(await desktop.isVisible('#contact .lab-panel[data-lab="jateswar"]')));
  await desktop.click('#contact [role=tab] >> text=Jateswar');
  assert.ok(await desktop.isVisible('#contact .lab-panel[data-lab="jateswar"]'));
  assert.match(await desktop.textContent('#contact .lab-panel[data-lab="jateswar"]'), /Radha Rani Medical/);
  await desktop.press('#contact [role=tab][aria-selected=true]', 'ArrowRight');
  assert.equal(await desktop.evaluate(() => document.activeElement.textContent.trim()), 'Falakata');
  assert.ok(await desktop.isVisible('#contact .lab-panel[data-lab="falakata"]'));
  assert.ok(await desktop.$('#contact .lab-panel[data-lab="falakata"] a[href*="destination=26.5210756%2C89.2009618"]'), 'directions to the exact pin');
});
await test('motion: Add keeps its width and crossfades to Added; the hero chips come in once and stay still', async () => {
  await go(desktop, '#/');
  const btn = desktop.locator('#fp [data-cart-id]').first();
  const w0 = (await btn.boundingBox()).width;
  await btn.click();
  await desktop.waitForFunction(() => document.querySelector('#fp [data-cart-id]').getAttribute('aria-pressed') === 'true');
  const w1 = (await btn.boundingBox()).width;
  await btn.click(); // back out of the cart before checking, so later tests start empty
  await desktop.waitForFunction(() => document.querySelector('#fp [data-cart-id]').getAttribute('aria-pressed') === 'false');
  assert.equal(Math.round(w1), Math.round(w0), 'Add and Added are the same width');
  assert.ok(await btn.evaluate((b) => b.firstElementChild.getAnimations().length >= 0 && b.querySelector('.btn-label')), 'label wrapped for the crossfade');
  const loops = await desktop.$$eval('.hb-chip', (els) => els.map((e) => getComputedStyle(e).animationIterationCount));
  assert.ok(loops.every((n) => n !== 'infinite'), `chip animations: ${loops}`);
});
await test('phone: the booking card heading and first checkup fit on the first screen', async () => {
  await go(mobile, '#/');
  const r = await mobile.evaluate(() => ({ pick: document.querySelector('.qb-pick').getBoundingClientRect().bottom, dock: document.querySelector('.dock').getBoundingClientRect().top, chips: getComputedStyle(document.querySelector('.quick-chips')).flexWrap }));
  assert.ok(r.pick <= r.dock, `first checkup ends at ${r.pick}, dock starts at ${r.dock}`);
  assert.equal(r.chips, 'nowrap');
});
await test('phone: on a short phone (360×640, iPhone SE 375×667) the first checkup still clears the bottom bar', async () => {
  for (const vp of [{ width: 360, height: 640 }, { width: 375, height: 667 }]) {
    const p = await newPage(vp);
    await p.goto(BASE + '#/'); await p.waitForSelector('.qb-pick');
    await p.addStyleTag({ content: '#demo-banner { display: none !important; }' }); // the live site has no demo banner
    const r = await p.evaluate(() => ({ pick: document.querySelector('.qb-pick').getBoundingClientRect().bottom, dock: document.querySelector('.dock').getBoundingClientRect().top }));
    assert.ok(r.pick <= r.dock, `${vp.width}×${vp.height}: first checkup ends at ${r.pick}, dock starts at ${r.dock}`);
    await p.close();
  }
});
await test('phone: swipe rows have previous / next buttons that move them', async () => {
  await go(mobile, '#/');
  const rail = mobile.locator('.rail').first();
  const prev = mobile.locator('.rail-prev').first(); const next = mobile.locator('.rail-next').first();
  assert.equal(await prev.isDisabled(), true, 'at the start there is nothing before');
  await next.click();
  await mobile.waitForFunction(() => document.querySelector('.rail').scrollLeft > 50);
  await mobile.waitForFunction(() => !document.querySelector('.rail-prev').disabled);
  await prev.click();
  await mobile.waitForFunction(() => document.querySelector('.rail').scrollLeft < 5);
  assert.ok(await rail.isVisible());
});
await test('tests page: live search, category & type filters, sort, empty state', async () => {
  await go(desktop, '#/tests');
  const total = (await desktop.$$('#results .item-card')).length;
  assert.ok(total >= 400, `only ${total}`);
  await desktop.fill('#q', 'thyroid');
  await desktop.waitForFunction(() => document.querySelectorAll('#results .item-card').length < 40);
  assert.match(await desktop.textContent('#results .item-card h3'), /thyroid/i);
  await desktop.fill('#q', '');
  await desktop.click('#cats [data-cat="Liver"]');
  await desktop.waitForFunction(() => /in Liver/.test(document.querySelector('#count').textContent));
  assert.match(desktop.url(), /cat=Liver/);
  await desktop.click('#cats [data-cat=""]');
  await desktop.click('#types [data-type="package"]');
  await desktop.waitForFunction(() => document.querySelectorAll('#results .item-card').length === 30);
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
  assert.match(await desktop.textContent('.detail-grid'), /Cholesterol, HDL, LDL and triglycerides/, 'description under the name');
  assert.match(await desktop.textContent('.facts'), /Fasting 10–12 hours/);
  assert.ok(!/Report in/.test(await desktop.textContent('.facts')), 'report time is hidden until the lab sets it');
  await desktop.click('aside [data-cart-id="lipid"]');
  await desktop.waitForSelector('aside [data-cart-id="lipid"].btn-added');
  await shot(desktop, 'test-detail');
});
await test('package detail: no test list yet -> ask on WhatsApp; with a list -> included tests + savings', async () => {
  await go(desktop, '#/test/pkg-full');
  assert.equal((await desktop.$$('.included-list li')).length, 0);
  assert.match(await desktop.textContent('.detail-grid'), /full list of tests/);
  assert.match(decodeURIComponent(await desktop.getAttribute('.detail-grid .notice a[href*="wa.me"]', 'href')), /Comprehensive Full Body Checkup/);
  // once the lab lists the tests, the page shows them and the saving
  await desktop.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.items.find((i) => i.id === 'pkg-full').includes = ['cbc', 'lipid', 'lft', 'kft', 'thy', 'vitd', 'b12', 'hba1c']; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await desktop.reload(); await desktop.waitForSelector('.included-list li');
  assert.equal((await desktop.$$('.included-list li')).length, 8);
  assert.match(await desktop.textContent('.notice-ok'), /you save/i);
  await desktop.click('.included-list li a >> nth=0');
  await desktop.waitForURL(/#\/test\/cbc/);
  // the old page's h1 is still there until the new one renders
  await desktop.waitForFunction(() => /Complete Blood Count/.test(document.querySelector('h1')?.textContent || ''), null, { polling: 100, timeout: 10000 });
  await desktop.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.items.find((i) => i.id === 'pkg-full').includes = []; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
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
  assert.equal((await desktop.$$('.pkg-card')).length, 30);
  await desktop.click('#tags [data-tag="Women"]');
  await desktop.waitForFunction(() => document.querySelectorAll('.pkg-card').length === 3);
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
await test('contact page shows both labs (map + directions), call & WhatsApp links', async () => {
  await go(desktop, '#/contact');
  assert.ok(await desktop.$('a[href^="tel:+91"]'));
  assert.ok(await desktop.$('a[href^="https://wa.me/91"]'));
  assert.equal(await desktop.$$eval('.lab-card iframe.map-frame', (f) => f.length), 2);
  assert.match(await desktop.getAttribute('.lab-card[data-lab="falakata"] iframe', 'src'), /q=TALUKDER'S%20DIAGNOSTICS[^&]*Falakata/, 'the map shows the lab’s Google listing');
  assert.ok(await desktop.$('.lab-card[data-lab="falakata"] a[href*="destination=26.5210756%2C89.2009618"]'), 'directions go to the exact pin');
  assert.ok(await desktop.$('.lab-card[data-lab="jateswar"] a[href*="maps/dir"][href*="destination=26.6037297%2C89.1414483"]'));
  // both phone numbers, on the contact page and in the footer
  for (const p of ['7602796041', '7479126549']) assert.equal(await desktop.$$eval(`a[href="tel:+91${p}"]`, (a) => a.length) >= 2, true, `${p} on the page and in the footer`);
  assert.match(await desktop.textContent('.lab-card[data-lab="falakata"]'), /Main Road, Babupara, Falakata/);
  assert.match(await desktop.textContent('.lab-card[data-lab="jateswar"]'), /Radha Rani Medical/);
  assert.match(await desktop.textContent('#site-footer'), /Falakata.*Jateswar/s);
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
  await desktop.bringToFront(); // a background tab doesn't run animation frames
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
await test('motion: the cart bar rises once, then its total crossfades; phone sheet and menu enter on the drawer curve from the edge they leave by', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 800 } });
  const p = await ctx.newPage();
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  await p.goto(BASE + '#/tests'); await p.waitForSelector('.item-card [data-cart-id]');
  await p.evaluate(() => localStorage.removeItem('td_cart'));
  const adds = await p.$$('.item-card [data-cart-id]');
  await adds[0].click(); await p.waitForSelector('#floating .cart-bar');
  assert.ok(await p.$('#floating .cart-bar.enter'), 'first appearance rises in');
  await adds[1].click(); await p.waitForFunction(() => /2 tests/.test(document.querySelector('#floating .cart-bar b')?.textContent || ''));
  assert.equal(await p.$('#floating .cart-bar.enter'), null, 'a second add does not replay the entrance');
  await p.evaluate(() => { location.hash = '#/offers'; }); await p.waitForTimeout(400);
  assert.equal(await p.$('#floating .cart-bar.enter'), null, 'nor does changing page');
  await ctx.close();
  // phone: the sheet and the menu
  const m = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const q = await m.newPage();
  await q.goto(BASE + '#/tests'); await q.waitForSelector('.item-card');
  const sheet = await q.evaluate(async () => {
    const { modal } = await import('/js/ui.js'); const d = modal('<h2>x</h2>');
    const a = d.el.querySelector('.modal').getAnimations()[0]; const kf = a.effect.getKeyframes()[0];
    const r = { from: kf.transform, ease: getComputedStyle(d.el.querySelector('.modal')).animationTimingFunction }; d.close({ instant: true }); return r;
  });
  assert.match(sheet.from, /translateY\(100%\)/); assert.equal(sheet.ease, 'cubic-bezier(0.32, 0.72, 0, 1)');
  await q.click('.menu-btn'); await q.waitForSelector('.mobile-nav.open');
  const nav = await q.$eval('.mobile-nav-panel', (el) => { const a = el.getAnimations()[0]; return { from: a.effect.getKeyframes()[0].transform, ease: a.effect.getTiming().easing }; });
  assert.match(nav.from, /translateX\(100%\)/); assert.equal(nav.ease, 'cubic-bezier(0.32, 0.72, 0, 1)');
  await q.click('.mnav-close'); await q.waitForFunction(() => !document.querySelector('.mobile-nav.open, .mobile-nav.closing'));
  // interrupted halfway, each one turns around from where it is: no frame snaps back toward where it started
  const turns = await q.evaluate(async () => {
    const { modal } = await import('/js/ui.js');
    const frame = () => new Promise(requestAnimationFrame), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const x = () => document.querySelector('.mobile-nav-panel').getBoundingClientRect().left;
    const out = {};
    document.querySelector('.menu-btn').click(); await wait(80); const a0 = x();          // opening, ~30%
    document.querySelector('.mnav-close').click(); await frame(); out.menuClose = x() - a0; // must not jump left (more open)
    await wait(60); const b0 = x();
    document.querySelector('.menu-btn').click(); await frame(); out.menuReopen = b0 - x(); // must not jump right (further out)
    out.menuShown = !!document.querySelector('.mobile-nav.open');
    document.querySelector('.mnav-close').click(); await wait(400);
    const d = modal('<h2>x</h2>'); const sh = d.el.querySelector('.modal');
    await wait(90); const c0 = sh.getBoundingClientRect().top;
    d.close(); await frame(); out.sheetClose = sh.getBoundingClientRect().top - c0;       // must not jump up (more open)
    await wait(400); out.sheetGone = !d.el.isConnected;
    return out;
  });
  assert.ok(turns.menuClose > -8, `menu jumped open by ${-turns.menuClose}px when closed mid-opening`);
  assert.ok(turns.menuReopen > -8, `menu jumped out by ${-turns.menuReopen}px when reopened mid-closing`);
  assert.ok(turns.menuShown, 'reopened menu stays open');
  assert.ok(turns.sheetClose > -8, `sheet jumped up by ${-turns.sheetClose}px when closed mid-rise`);
  assert.ok(turns.sheetGone, 'closed sheet is removed');
  await m.close();
});

await test('phone: no sideways scroll on 360px, inputs never zoom, status bar follows the header, controls aren\'t selectable, text buttons have a finger-sized hit area', async () => {
  const m = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const q = await m.newPage();
  await q.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  const bar = () => q.$eval('meta[name="theme-color"]', (el) => el.content);
  for (const h of ['#/', '#/tests', '#/packages', '#/offers', '#/contact', '#/cart', '#/login', '#/register']) {
    await q.goto(BASE + h); await q.waitForFunction(() => document.body.dataset.nav); await q.waitForTimeout(300);
    const wide = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${h} scrolls sideways by ${wide}px`);
    const small = await q.$$eval('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), select, textarea',
      (els) => els.filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.name));
    assert.deepEqual(small, [], `${h}: inputs under 16px make iOS zoom`);
  }
  // the dark header over the hero paints the status bar dark; past the hero (and on other pages) it is white again
  await q.goto(BASE + '#/'); await q.waitForSelector('.hero');
  assert.equal(await bar(), '#134e4a');
  await q.evaluate(() => scrollTo(0, document.querySelector('.hero').offsetHeight + 200));
  await q.waitForFunction(() => document.querySelector('meta[name="theme-color"]').content === '#ffffff');
  await q.evaluate(() => scrollTo(0, 0)); await q.waitForFunction(() => document.querySelector('meta[name="theme-color"]').content === '#134e4a');
  await q.evaluate(() => { location.hash = '#/tests'; }); await q.waitForSelector('.item-card');
  assert.equal(await bar(), '#ffffff');
  // a long press selects page text, never a button label
  assert.equal(await q.$eval('.item-card .btn', (el) => getComputedStyle(el).userSelect), 'none');
  assert.notEqual(await q.$eval('.item-card h3, .item-card p', (el) => getComputedStyle(el).userSelect), 'none');
  // the phone sheet fits the visible screen (dvh), not the screen with the address bar hidden
  const fit = await q.evaluate(async () => { const { modal } = await import('/js/ui.js'); const d = modal('<h2>x</h2>'); const mh = getComputedStyle(d.el.querySelector('.modal')).maxHeight; d.close({ instant: true }); return { mh: parseFloat(mh), h: innerHeight }; });
  assert.ok(Math.abs(fit.mh - fit.h * 0.92) < 1, `sheet max-height ${fit.mh} vs ${fit.h}`);
  // a text-sized button answers a tap 10px above its text
  const hit = await q.evaluate(() => { const b = document.querySelector('.link-btn'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top - 10)?.closest('.link-btn') === b; });
  assert.ok(hit, 'link button hit area');
  await m.close();
});

await test('reduced-motion users get fades but no movement; the spinner still turns', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
  await p.goto(BASE + '#/');
  await p.waitForSelector('.hero h1');
  // freeze each entrance at its first frame: it may fade, but must not move
  const moved = await p.evaluate(() => [...document.querySelectorAll('.hero h1, .hero-book')].map((el) => {
    const a = el.getAnimations()[0]; if (!a) return null;
    a.pause(); a.currentTime = 0; const t = getComputedStyle(el).transform; a.finish(); return t === 'none' ? null : `${el.className || el.tagName}: ${t}`;
  }).filter(Boolean));
  assert.deepEqual(moved, [], 'entrances move under reduced motion');
  assert.equal(await p.$eval('.hb-chip', (el) => getComputedStyle(el).animationName), 'none', 'no floating cards');
  const spin = await p.evaluate(() => { const s = document.createElement('div'); s.className = 'spinner'; document.body.append(s); const d = getComputedStyle(s).animationDuration; s.remove(); return d; });
  assert.equal(spin, '0.6s', 'the loading spinner keeps its normal speed');
  await ctx.close();
});
const hashIs = (page, re) => page.waitForFunction((src) => new RegExp(src).test(location.hash), re.source, { timeout: 10000, polling: 100 });
await test('login: validation, wrong password, success returns to the page that asked', async () => {
  await go(desktop, '#/login?next=' + encodeURIComponent('#/offers'));
  await desktop.click('#auth-form [type=submit]');
  assert.match(await desktop.textContent('#auth-error'), /valid 10-digit/);
  assert.equal(await desktop.getAttribute('#f-phone', 'aria-invalid'), 'true');
  await desktop.fill('#f-phone', '98765 43210'); await desktop.fill('#f-pass', 'wrongpass');
  await desktop.click('#auth-form [type=submit]');
  await desktop.waitForSelector('#auth-error:not([hidden])');
  assert.match(await desktop.textContent('#auth-error'), /Wrong phone number or password/);
  await desktop.click('[data-toggle-pass]');
  assert.equal(await desktop.getAttribute('#f-pass', 'type'), 'text');
  await desktop.fill('#f-pass', 'demo123');
  await desktop.click('#auth-form [type=submit]');
  await hashIs(desktop, /#\/offers$/);
  await desktop.waitForSelector('.user-chip');
  await desktop.evaluate(() => document.querySelector('[data-logout]').click());
  await desktop.waitForSelector('.header-login');
  // open redirects are ignored
  await go(desktop, '#/login?next=' + encodeURIComponent('https://evil.example'));
  await desktop.fill('#f-phone', '9876543210'); await desktop.fill('#f-pass', 'demo123');
  await desktop.click('#auth-form [type=submit]');
  await hashIs(desktop, /#\/(account|checkout)/); // with items in the cart, login goes straight to checkout
  assert.match(desktop.url(), /127\.0\.0\.1/);
  await desktop.evaluate(() => document.querySelector('[data-logout]').click());
});

await test('booking flow on a phone: register → cart → coupon → checkout → confirmation', async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
  const nav = async (hash) => { const b = await p.evaluate(() => document.body?.dataset.nav || '').catch(() => ''); await p.goto(BASE + hash); await p.waitForFunction((x) => document.body.dataset.nav && document.body.dataset.nav !== x, b); };

  // cart: a package plus a test it already includes (the lab adds a package's tests in the admin panel)
  await nav('#/test/pkg-full');
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.items.find((i) => i.id === 'pkg-full').includes = ['cbc', 'lipid', 'fbs']; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.mobile-buy [data-cart-id="pkg-full"]'); await p.click('.mobile-buy [data-cart-id="pkg-full"]');
  await nav('#/test/cbc'); await p.click('.mobile-buy [data-cart-id="cbc"]');
  await nav('#/cart');
  assert.match(await p.textContent('.notice-info'), /already included in/);
  await p.click('.notice-info [data-remove="cbc"]');
  await p.waitForFunction(() => document.querySelectorAll('.cart-line').length === 1);
  await p.fill('#coupon-form input', 'nosuch'); await p.click('#coupon-form button');
  await p.waitForSelector('.field-error'); assert.match(await p.textContent('.field-error'), /not valid/);
  await p.click('[data-apply="FIRST100"]');
  await p.waitForSelector('.coupon-applied');
  assert.match(await p.textContent('.summary'), /Coupon/);
  await shot(p, 'm-cart');

  // not logged in → register → straight back to checkout
  await p.click('#to-checkout');
  await hashIs(p, /#\/login\?next=/);
  await p.click('.auth-switch a'); await hashIs(p, /#\/register\?next=/);
  const phone = '7' + String(Date.now()).slice(-9);
  await p.fill('#f-name', 'Ananya Das'); await p.fill('#f-phone', phone); await p.fill('#f-pass', 'secret12');
  await p.click('#auth-form [type=submit]'); assert.match(await p.textContent('#auth-error'), /tick the box/, 'no account without agreeing');
  await p.check('#auth-form [name=consent]');
  await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/checkout$/); await p.waitForSelector('#checkout');
  assert.ok(await p.isVisible('.coupon-applied, #co-summary'), 'coupon survived the login detour');
  assert.match(await p.textContent('#co-summary'), /FIRST100/);
  assert.match(await p.textContent('#home-fee'), /FREE/);

  // validation: nothing filled in
  await p.click('#checkout [type=submit]');
  assert.match(await p.textContent('#co-error'), /age/);

  // someone else, at home, tomorrow's first slot
  await p.click('label.option-card:has(input[value="new"])');
  await p.fill('#c-pname', 'Sunita Das'); await p.fill('#c-age', '58'); await p.selectOption('#c-gender', 'F'); await p.selectOption('#c-rel', 'Mother');
  await p.click('#checkout [type=submit]');
  assert.match(await p.textContent('#co-error'), /address/);
  await p.fill('#c-addr', '14 Station Road, near Kali Mandir, Jateswar');
  // the customer picks their nearest lab
  await p.click('label.option-card:has(input[name="lab"][value="jateswar"])');
  // who referred the patient is recorded by the lab, not asked of the customer
  assert.equal(await p.locator('#checkout [name=referrer_choice], #checkout [name=referred_by]').count(), 0, 'no Referred by at checkout');
  await p.click('#checkout [type=submit]');
  assert.match(await p.textContent('#co-error'), /time slot/);
  await p.click('.date-chip:nth-child(2)');
  await p.waitForSelector('.slot-chip:not(.disabled)');
  await p.click('.slot-chip:not(.disabled) >> nth=0');
  await shot(p, 'm-checkout');
  await p.click('#checkout [type=submit]');
  assert.match(await p.textContent('#co-error'), /tick the box/, 'no booking without agreeing');
  await p.check('#checkout [name=consent]'); await p.click('#checkout [type=submit]');

  await hashIs(p, /#\/booked\//); await p.waitForSelector('.booking-no');
  const no = await p.textContent('.booking-no');
  assert.match(no, /^TD\d+$/);
  assert.match(await p.textContent('.booked-facts'), /Sunita Das/);
  const made = (await p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')))).bookings.find((b) => b.booking_no === no);
  assert.equal(made.lab_id, 'jateswar');
  assert.equal(made.referred_by, ''); assert.equal(made.referrer_id, null);
  assert.match(await p.textContent('.booked-facts'), /₹2,(3|2)\d\d|₹1,\d{3}/, 'total shown');
  const wa = await p.getAttribute('.booked-actions .btn-wa', 'href');
  assert.ok(decodeURIComponent(wa).includes(no), 'WhatsApp message has the booking number');
  assert.equal(await p.$('.cart-count'), null, 'cart emptied');
  await shot(p, 'm-booked');

  // stored with server-side rules: pending, coupon applied, family member saved and linked
  const saved = await p.evaluate((n) => {
    const d = JSON.parse(localStorage.getItem('td_demo_v5'));
    const b = d.bookings.find((x) => x.booking_no === n);
    return { status: b.status, coupon: b.coupon_code, home: b.home_charge, fam: d.family.find((f) => f.id === b.family_member_id)?.name, addr: d.users.find((u) => u.id === b.user_id)?.address };
  }, no);
  assert.deepEqual(saved, { status: 'pending', coupon: 'FIRST100', home: 0, fam: 'Sunita Das', addr: '14 Station Road, near Kali Mandir, Jateswar' });

  // the family member is offered next time
  await nav('#/test/lipid'); await p.click('.mobile-buy [data-cart-id="lipid"]');
  await nav('#/checkout');
  assert.ok(await p.$('label.option-card:has-text("Sunita Das")'));
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `checkout overflows by ${overflow}px`);
  await ctx.close();
});

await test('checkout with an empty cart goes to the cart; booking page is private', async () => {
  await go(desktop, '#/login'); await desktop.fill('#f-phone', '9876543210'); await desktop.fill('#f-pass', 'demo123');
  await desktop.click('#auth-form [type=submit]'); await desktop.waitForSelector('.user-chip');
  await desktop.evaluate(() => localStorage.setItem('td_cart_v1', '[]'));
  await desktop.goto(BASE + '#/checkout'); await desktop.reload();
  await hashIs(desktop, /#\/cart$/); await desktop.waitForSelector('.empty h2');
  const other = await desktop.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((b) => b.user_id !== JSON.parse(localStorage.getItem('td_demo_v5')).session).id);
  await go(desktop, `#/booked/${other}`);
  assert.match(await desktop.textContent('#app'), /Booking not found/);
  await desktop.evaluate(() => document.querySelector('[data-logout]').click());
});

await test('dashboard: bookings tabs, report download, invoice, cancel, book again', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
  await p.goto(BASE + '#/login?next=' + encodeURIComponent('#/account'));
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/account$/); await p.waitForSelector('.stat-row');
  assert.equal(await p.getAttribute('.seg-links a[href="#/account"]', 'aria-current'), 'page');
  const upcoming = await p.$$eval('.booking-card', (els) => els.length);
  assert.ok(upcoming > 0, 'has upcoming bookings');
  assert.ok(!(await p.$('.booking-card .pill-ok')), 'upcoming bookings have no report yet');
  await shot(p, 'd-account');

  await p.click('[data-tab="past"]'); await hashIs(p, /tab=past/);
  await p.waitForSelector('.booking-card .pill-ok');
  await p.click('.booking-card:has(.pill-ok) >> nth=0');
  await hashIs(p, /#\/account\/booking\//); await p.waitForSelector('.timeline');
  assert.equal(await p.$$eval('.timeline li.done', (els) => els.length), 4);
  const [popup] = await Promise.all([p.waitForEvent('popup'), p.click('[data-report]')]);
  await popup.waitForURL(/^blob:/); await popup.close();
  await p.click('[data-invoice]');
  await p.waitForSelector('.modal h2');
  assert.match(await p.textContent('.modal h2'), /INV-\d{4}-\d{4}/);
  assert.match(await p.textContent('.modal-backdrop:not(.closing) .modal'), /Total/);
  await p.keyboard.press('Escape');
  await shot(p, 'd-booking');

  // book again → items land in the cart
  const names = await p.$$eval('.price-lines li > span:first-child', (els) => els.map((e) => e.textContent.trim()));
  await p.click('[data-again]'); await hashIs(p, /#\/cart$/); await p.waitForSelector('.cart-line');
  const inCart = await p.$$eval('.cart-line-name', (els) => els.map((e) => e.textContent.trim()));
  for (const n of names) assert.ok(inCart.includes(n), `${n} added again`);

  // cancel an upcoming booking
  await p.goto(BASE + '#/account'); await p.waitForSelector('.booking-card');
  const pendingHref = await p.$$eval('.booking-card', (els) => els.find((e) => /Booked|Confirmed/.test(e.textContent))?.getAttribute('href'));
  await p.goto(BASE + pendingHref); await p.waitForSelector('[data-cancel]');
  await p.click('[data-cancel]'); await p.click('.modal [data-ok]');
  await p.waitForFunction(() => /Cancelled/.test(document.querySelector('.detail-title + .badge, .row-between .badge')?.textContent || ''));
  assert.ok(!(await p.$('[data-cancel]')), 'cannot cancel twice');
  assert.match(await p.textContent('#app'), /This booking was cancelled/);
  await ctx.close();
});

await test('My tests: every past test with its report, invoice and prescription; add a prescription', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/login?next=' + encodeURIComponent('#/account/tests'));
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/account\/tests$/); await p.waitForSelector('.order-card');
  assert.equal(await p.getAttribute('.seg-links a[href="#/account/tests"]', 'aria-current'), 'page');
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')));
  const me = d.users.find((u) => u.phone === '9876543210');
  const mine = d.bookings.filter((b) => b.user_id === me.id && ['sample_collected', 'completed'].includes(b.status));
  assert.equal(await p.locator('.order-card').count(), mine.length, 'one card per test visit');
  assert.equal(await p.locator('.order-card [data-dl]').count(), mine.filter((b) => b.report_path).length, 'a download button for every report');
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `My tests overflows by ${overflow}px`);
  await shot(p, 'my-tests');
  // the report opens
  const [popup] = await Promise.all([p.waitForEvent('popup'), p.click('.order-card [data-dl] >> nth=0')]);
  await popup.waitForURL(/^blob:/); await popup.close();
  // attach a prescription to a test that has none, then open it
  const card = p.locator('.order-card', { has: p.locator('text=No prescription attached') }).first();
  const id = await card.locator('[data-rx-up]').getAttribute('data-rx-up');
  await card.locator('[data-rx-up]').setInputFiles({ name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /Prescription attached/.test(t.textContent)));
  assert.ok((await p.evaluate((x) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((b) => b.id === x).prescription_path, id)));
  const [rx] = await Promise.all([p.waitForEvent('popup'), p.click(`[data-rx="${id}"]`)]);
  await rx.waitForURL(/^blob:/); await rx.close();
  // the invoice opens from its card
  const inv = mine.find((b) => d.invoices.some((i) => i.booking_id === b.id));
  if (inv) {
    await p.click('.order-card a[href^="#/invoice/"] >> nth=0');
    await hashIs(p, /#\/invoice\//); await p.waitForSelector('.invoice-sheet');
  }
  await ctx.close();
});

await test('dashboard: family add/edit/remove, profile save, password change', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/login?next=' + encodeURIComponent('#/account/family'));
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/account\/family$/); await p.waitForSelector('.family-card');
  const before = await p.$$eval('.family-card', (els) => els.length);
  await p.click('.list-head [data-add]'); await p.waitForSelector('#member-form');
  await p.click('#member-form [type=submit]');
  assert.match(await p.textContent('#member-form .form-error'), /full name/);
  await p.fill('#m-name', 'Riya Kumar'); await p.selectOption('#m-rel', 'Daughter'); await p.fill('#m-age', '9'); await p.selectOption('#m-gender', 'F');
  await p.click('#member-form [type=submit]');
  await p.waitForFunction((n) => document.querySelectorAll('.family-card').length === n + 1, before);
  await p.click('[aria-label="Edit Riya Kumar"]'); await p.fill('#m-age', '10'); await p.click('#member-form [type=submit]');
  await p.waitForFunction(() => /10 yrs/.test([...document.querySelectorAll('.family-card')].find((c) => c.textContent.includes('Riya'))?.textContent || ''));
  await shot(p, 'm-family');
  await p.click('[aria-label="Remove Riya Kumar"]'); await p.click('.modal [data-ok]');
  await p.waitForFunction((n) => document.querySelectorAll('.family-card').length === n, before);

  await p.click('.seg-links a[href="#/account/profile"]'); await hashIs(p, /profile$/); await p.waitForSelector('#profile-form');
  assert.ok(await p.$eval('#p-phone', (e) => e.readOnly));
  await p.fill('#p-email', 'not-an-email'); await p.click('#profile-form [type=submit]');
  assert.match(await p.textContent('#profile-form .form-error'), /valid email/);
  await p.fill('#p-email', 'amit@example.com'); await p.fill('#p-name', 'Amit K Kumar');
  await p.click('#profile-form [type=submit]');
  await p.waitForFunction(() => document.querySelector('.account-head h1')?.textContent.includes('Amit') && JSON.parse(localStorage.getItem('td_demo_v5')).users.some((u) => u.name === 'Amit K Kumar'));
  await shot(p, 'm-profile');

  await p.fill('#pw-cur', 'wrong-one'); await p.fill('#pw-new', 'newpass1'); await p.click('#pass-form [type=submit]');
  await p.waitForSelector('#pass-form .form-error:not([hidden])');
  assert.match(await p.textContent('#pass-form .form-error'), /Current password is wrong/);
  await p.fill('#pw-cur', 'demo123'); await p.fill('#pw-new', 'newpass1'); await p.click('#pass-form [type=submit]');
  await p.waitForFunction(() => !document.querySelector('#pw-cur').value);
  await p.click('.profile-grid [data-logout]');
  await p.waitForFunction(() => !document.querySelector('.user-chip'));
  await p.goto(BASE + '#/login'); await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'newpass1'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `overflow ${overflow}px`);
  await ctx.close();
});

await test('own age is asked once: the next booking fills it in, and a changed age is what fills it after that', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/register'); await p.waitForSelector('#auth-form');
  await p.fill('#f-name', 'Ritu Sen'); await p.fill('#f-phone', '6' + String(Date.now()).slice(-9)); await p.fill('#f-pass', 'secret12'); await p.check('#auth-form [name=consent]');
  await p.click('#auth-form [type=submit]'); await p.waitForFunction(() => !location.hash.startsWith('#/register'));
  const book = async (age) => {
    await p.evaluate(async () => { const m = await import('/js/store.js'); m.addToCart(m.store.items[0].id); });
    await p.goto(BASE + '#/checkout'); await p.waitForSelector('#c-age');
    const shown = await p.inputValue('#c-age');
    if (age !== null) await p.fill('#c-age', String(age));
    await p.selectOption('#c-gender', 'F');
    await p.fill('#c-addr', '4 Station Road, Falakata 735211');
    await p.click('.slot-chip:not(.disabled) >> nth=0');
    await p.check('#checkout [name=consent]'); await p.click('#checkout [type=submit]'); await hashIs(p, /#\/booked\//);
    return shown;
  };
  assert.equal(await book(52), '', 'no age is known before the first booking');
  assert.equal(await book(null), '52', 'the age from the last booking is filled in');
  assert.equal(await book(53), '52', 'still editable');
  await p.evaluate(async () => { const m = await import('/js/store.js'); m.addToCart(m.store.items[0].id); });
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#c-age');
  assert.equal(await p.inputValue('#c-age'), '53', 'the changed age is kept for next time');
  await ctx.close();
});

await test('legal: pages and footer links; a child needs a guardian; a request is sent, answered, and an account deleted', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/privacy'); await p.waitForSelector('#officer');
  for (const h of ['#/privacy', '#/terms', '#/grievance']) assert.equal(await p.locator(`#site-footer a[href="${h}"]`).count(), 1);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
  await p.goto(BASE + '#/register'); await p.waitForSelector('#auth-form');
  await p.fill('#f-name', 'Mita Roy'); await p.fill('#f-phone', '6' + String(Date.now()).slice(-9)); await p.fill('#f-pass', 'secret12'); await p.check('#auth-form [name=consent]');
  await p.click('#auth-form [type=submit]'); await p.waitForFunction(() => !location.hash.startsWith('#/register'));
  await p.evaluate(async () => { const m = await import('/js/store.js'); m.addToCart(m.store.items[0].id); });
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#c-age');
  await p.click('label.option-card:has(input[value="new"])');
  await p.fill('#c-pname', 'Little Roy'); await p.fill('#c-age', '7'); await p.selectOption('#c-gender', 'M');
  await p.fill('#c-addr', '4 Station Road, Falakata 735211');
  await p.click('.date-chip:nth-child(2)'); await p.waitForSelector('.slot-chip:not(.disabled)'); await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.check('#checkout [name=consent]'); await p.click('#checkout [type=submit]');
  assert.match(await p.textContent('#co-error'), /under 18/);
  await p.check('#checkout [name=guardian]'); await p.click('#checkout [type=submit]'); await hashIs(p, /#\/booked\//);
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')));
  const c = (await read()).consents.filter((x) => x.purpose === 'booking');
  assert.equal(c.length, 1); assert.equal(c[0].guardian, true); assert.equal(c[0].patient_name, 'Little Roy');
  await p.goto(BASE + '#/grievance?kind=delete'); await p.waitForSelector('#rq-form');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-download]')]); assert.equal(dl.suggestedFilename(), 'my-data.txt');
  await p.click('#rq-form [type=submit]'); await p.waitForSelector('#rq-list li');
  await p.evaluate(async () => { const { demoApi: a } = await import('/js/api/demo.js'); await a.signOut(); await a.signIn({ phone: '9999999999', password: 'admin123' }); });
  await p.goto(BASE + '#/admin/requests'); await p.reload(); await p.waitForSelector('[data-erase]');
  await p.click('[data-erase]'); await p.click('.modal-backdrop .btn-danger, .modal-backdrop [data-ok]');
  await p.waitForFunction(() => /booking in progress/.test(document.body.textContent));
  await p.evaluate(async () => { const { demoApi: a } = await import('/js/api/demo.js'); const b = (await a.listBookings()).find((x) => x.patient_name === 'Little Roy'); await a.updateBooking(b.id, { status: 'cancelled' }); });
  await p.click('[data-erase]'); await p.click('.modal-backdrop:not(.closing) .btn-danger, .modal-backdrop:not(.closing) [data-ok]');
  await p.waitForFunction(() => /Account deleted/.test(document.querySelector('.legal-requests')?.textContent || ''));
  const d = await read();
  assert.ok(!d.users.some((u) => u.name === 'Mita Roy')); assert.ok(d.bookings.some((b) => b.patient_name === 'Little Roy' && b.user_id === null), 'the lab keeps its record');
  await ctx.close();
});

await test('book with a prescription: hero link → login → no tests chosen → the admin is prompted, sets the tests, the price follows', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/'); await p.waitForSelector('.hero .chip-rx');
  const box = await p.locator('.hero .chip-rx').boundingBox();
  assert.ok(box && box.y + box.height < 844 - 80, 'the prescription link is on the first phone screen, above the dock');
  await p.evaluate(() => localStorage.setItem('td_cart_v1', JSON.stringify([{ id: 'lipid' }])));
  await p.click('.hero .chip-rx');
  await hashIs(p, /#\/login\?next=/);
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/checkout\?rx=1$/); await p.waitForSelector('#checkout');
  assert.match(await p.textContent('h1'), /prescription/i);
  assert.ok(!(await p.$('#co-summary')), 'no price summary before the tests are known');
  await p.fill('#c-age', '52'); await p.selectOption('#c-gender', 'F');
  await p.fill('#c-addr', '4 Station Road, Falakata 735211');
  await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.click('#checkout [type=submit]');
  await p.waitForSelector('#co-error:not([hidden])');
  assert.match(await p.textContent('#co-error'), /prescription/);
  await p.setInputFiles('#c-rx', { name: 'rx.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  await p.waitForSelector('#c-rx-preview:not([hidden]) img');
  assert.match(await p.textContent('#c-rx-preview'), /rx\.png.*ready to send/s, 'the chosen prescription is shown back');
  await p.check('#checkout [name=consent]');
  await p.click('#checkout [type=submit]');
  await hashIs(p, /#\/booked\//);
  const id = p.url().split('/booked/')[1];
  assert.match(await p.textContent('.booked-facts'), /From your prescription/);
  assert.match(await p.textContent('.booked-facts'), /tell you on the call/);
  let b = await p.evaluate((x) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((y) => y.id === x), id);
  assert.equal(b.items.length, 0); assert.equal(b.total, 0); assert.ok(b.prescription_path);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('td_cart_v1')).length), 1, 'the cart is kept for another booking');
  // without a prescription, no tests is still refused
  const err = await p.evaluate(async () => { const { demoApi } = await import('/js/api/demo.js'); try { await demoApi.createBooking({ patient_name: 'X', phone: '9876543210', collection_type: 'lab', slot_date: new Date().toISOString().slice(0, 10), slot_time: 'x', items: [], prescription_path: 'someone-else/rx.png' }); return ''; } catch (e) { return e.message; } });
  assert.match(err, /at least one test/);
  // the lab: the dashboard asks, the booking explains, Set the tests prices it
  await p.evaluate(() => document.querySelector('[data-logout]')?.click());
  await p.goto(BASE + '#/login'); await p.fill('#f-phone', '9999999999'); await p.fill('#f-pass', 'admin123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/admin/); await p.waitForSelector('.today-notes');
  const ask = p.locator('.today-notes a', { hasText: 'prescription booking' });
  assert.match(await ask.textContent(), /1\s*prescription booking to read/);
  await ask.click();
  await hashIs(p, /tests=none/); await p.waitForSelector('#td-rx');
  await go(p, `#/admin/booking/${id}`);
  await p.waitForSelector('.rx-todo');
  await p.click('.rx-todo [data-act="set_tests"]');
  await p.waitForSelector('#tests-form');
  await p.click('#tests-form [type=submit]');
  assert.match(await p.textContent('#tests-form .form-error'), /at least one test/);
  await p.fill('#tf-q', 'lipid'); await p.click('#tf-results [data-add] >> nth=0');
  await p.fill('#tf-q', 'thyroid'); await p.click('#tf-results [data-add] >> nth=0');
  assert.equal(await p.locator('#tf-lines li').count(), 2);
  await p.click('#tests-form [type=submit]');
  await p.waitForSelector('#tests-form', { state: 'detached' });
  await p.waitForFunction(() => !document.querySelector('.rx-todo') && document.querySelectorAll('.price-lines li').length === 2);
  b = await p.evaluate((x) => JSON.parse(localStorage.getItem('td_demo_v5')).bookings.find((y) => y.id === x), id);
  assert.equal(b.items.length, 2); assert.ok(b.total > 0, 'priced from the catalogue');
  assert.equal(b.total, b.subtotal - b.offer_discount - b.coupon_discount + b.home_charge);
  await ctx.close();
});

await test('checkout: "Use my current location" fills the address box from the GPS point and links the map', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['geolocation'], geolocation: { latitude: 26.5103, longitude: 89.2032 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  let asked = '';
  await p.route('https://nominatim.openstreetmap.org/**', (r) => { asked = r.request().url(); r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ display_name: 'x', address: { road: 'Station Road', suburb: 'Ward 5', town: 'Falakata', county: 'Alipurduar', postcode: '735211' } }) }); });
  await p.goto(BASE + '#/login'); await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  await p.goto(BASE + '#/test/lipid'); await p.click('aside [data-cart-id="lipid"]');
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#checkout');
  await p.click('label.option-card:has(input[value="home"])');
  await p.fill('#c-addr', '');
  await p.click('[data-locate]');
  await p.waitForFunction(() => document.querySelector('#c-addr').value.includes('Falakata'));
  assert.equal(await p.inputValue('#c-addr'), 'Station Road, Ward 5, Falakata, Alipurduar, PIN 735211');
  assert.match(asked, /lat=26\.5103&lon=89\.2032/);
  assert.match(await p.textContent('#loc-status'), /Location added/);
  assert.match(await p.getAttribute('#loc-status a', 'href'), /maps\?q=26\.5103,89\.2032/);
  // typed text is kept; the found place is added below it
  await p.fill('#c-addr', 'Flat 2B, Green House');
  await p.click('[data-locate]');
  await p.waitForFunction(() => document.querySelector('#c-addr').value.includes('Falakata'));
  assert.equal(await p.inputValue('#c-addr'), 'Flat 2B, Green House\nStation Road, Ward 5, Falakata, Alipurduar, PIN 735211');
  await ctx.close();
});

await test('checkout: with the lab’s Google key, "Use my current location" names the nearest landmark, the area, town and PIN', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: 26.5103, longitude: 89.2032 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  let body = null; let osm = false;
  await p.route('https://nominatim.openstreetmap.org/**', (r) => { osm = true; r.abort(); });
  await p.route('https://places.googleapis.com/**', (r) => {
    if (!r.request().url().endsWith('places:searchNearby')) return r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    body = JSON.parse(r.request().postData());
    // as Google gives it in India: block at level 4, district at level 3, division at level 2
    const comp = (road) => [{ longText: road, types: ['route'] }, { longText: 'Jateshwar', types: ['locality'] }, { longText: 'Falakata', types: ['administrative_area_level_4'] },
      { longText: 'Alipurduar', types: ['administrative_area_level_3'] }, { longText: 'Jalpaiguri Division', types: ['administrative_area_level_2'] }, { longText: '735216', types: ['postal_code'] }];
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ places: [
      { displayName: { text: 'Das Tea Stall' }, location: { latitude: 26.5104, longitude: 89.2032 }, types: ['cafe'], addressComponents: comp('Station Road') },
      { displayName: { text: 'Jateswar High School' }, location: { latitude: 26.5115, longitude: 89.2032 }, types: ['school', 'secondary_school'], addressComponents: comp('J43R GHG') },
    ] }) });
  });
  await p.goto(BASE + '#/login'); await p.waitForSelector('#auth-form');
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings.google_api_key = 'test-key'; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('#auth-form');
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await p.waitForFunction(() => !location.hash.startsWith('#/login'));
  await p.evaluate(async () => { const m = await import('/js/store.js'); m.addToCart(m.store.items[0].id); });
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#checkout');
  await p.click('label.option-card:has(input[value="home"])');
  await p.fill('#c-addr', '');
  await p.click('[data-locate]');
  await p.waitForFunction(() => document.querySelector('#c-addr').value.includes('PIN'));
  assert.equal(await p.inputValue('#c-addr'), 'Near Jateswar High School (about 130 m), Station Road, Jateshwar, Falakata, Alipurduar, PIN 735216',
    'a known landmark beats the nearer tea stall; block and district, not the division; a plus code is no road');
  assert.equal(body.rankPreference, 'DISTANCE');
  assert.deepEqual(body.locationRestriction.circle.center, { latitude: 26.5103, longitude: 89.2032 });
  assert.equal(osm, false, 'OpenStreetMap isn’t asked when Google answers');
  await ctx.close();
});

await test('slow connection: a new day’s times wait dimmed until they load; Profile switches say Saving… then Saved', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/login'); await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  await p.goto(BASE + '#/test/lipid'); await p.click('aside [data-cart-id="lipid"]');
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#checkout');
  // every request now takes 800ms
  await p.evaluate(async () => {
    const { api } = await import('/js/api/index.js');
    for (const k of ['slotCounts', 'setNotifyPrefs']) { const f = api[k].bind(api); api[k] = (...a) => new Promise((r) => setTimeout(r, 800)).then(() => f(...a)); }
  });
  await p.click('.date-chip:nth-child(3)');
  await p.waitForSelector('#slot-box.is-saving[aria-busy="true"]');
  await p.waitForSelector('#slot-box:not(.is-saving)');
  await p.goto(BASE + '#/account/profile'); await p.waitForSelector('[data-kind=report]');
  await p.click('.notify-row:has([data-kind=report]) .switch');
  await p.waitForSelector('.notify-row:has([data-kind=report]) .save-state[data-state="busy"]');
  assert.equal(await p.$eval('[data-kind=report]', (i) => i.disabled), true, 'waits while saving');
  await p.waitForSelector('.notify-row:has([data-kind=report]) .save-state[data-state="ok"]');
  assert.equal(await p.$eval('[data-kind=report]', (i) => i.disabled), false);
  await ctx.close();
});

await test('checkout retry after "slot is full" does not duplicate the family member', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/'); await p.waitForSelector('.hero');
  // the slot limit is off by default (0 = no limit); switch it on for this test
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('td_demo_v5')); d.settings.slot_capacity = 4; localStorage.setItem('td_demo_v5', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.hero');
  await p.goto(BASE + '#/login'); await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('.user-chip');
  await p.goto(BASE + '#/test/lipid'); await p.click('aside [data-cart-id="lipid"]');
  await p.goto(BASE + '#/checkout'); await p.waitForSelector('#checkout');
  await p.click('label.option-card:has(input[value="new"])');
  await p.fill('#c-pname', 'Retry Person'); await p.fill('#c-age', '40'); await p.selectOption('#c-gender', 'M');
  await p.fill('#c-addr', '9 Retry Lane, Falakata'); await p.check('#checkout [name=consent]');
  await p.click('.date-chip:nth-child(4)'); await p.waitForSelector('.slot-chip:not(.disabled)');
  const date = await p.$eval('.date-chip input:checked', (e) => e.value);
  const slot = await p.$eval('.slot-chip:not(.disabled) input', (e) => e.value);
  await p.click('.slot-chip:not(.disabled) >> nth=0');
  // someone else takes the last places in that slot while the form is open
  await p.evaluate(async ({ date, slot }) => {
    const { demoApi } = await import('/js/api/demo.js');
    const cap = (await demoApi.getSettings()).slot_capacity;
    const n = (await demoApi.slotCounts(date))[slot] || 0;
    for (let i = n; i < cap; i++) await demoApi.createBooking({ patient_name: 'X', phone: '9876543210', collection_type: 'home', address: 'Somewhere 700001', slot_date: date, slot_time: slot, items: [{ id: 'cbc' }] });
  }, { date, slot });
  await p.click('#checkout [type=submit]');
  await p.waitForSelector('#co-error:not([hidden])');
  assert.match(await p.textContent('#co-error'), /slot is full/);
  await p.waitForSelector('.slot-chip.disabled:has(small)'); // grid refreshed, the slot shows "Full"
  await p.click('.slot-chip:not(.disabled) >> nth=0');
  await p.click('#checkout [type=submit]');
  await hashIs(p, /#\/booked\//);
  const count = await p.evaluate(() => JSON.parse(localStorage.getItem('td_demo_v5')).family.filter((f) => f.name === 'Retry Person').length);
  assert.equal(count, 1, 'family member saved once');
  await ctx.close();
});

await test('phone app: works offline with the bar; notifications are asked for at login; Profile switches; log out turns this phone off', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, permissions: ['notifications'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(BASE + '#/'); await p.waitForSelector('.hero h1');
  assert.equal(await p.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active)), true, 'service worker running');
  const saved = () => p.evaluate(() => Promise.all(['js/app.js', 'js/search.js', 'js/photos.js'].map((f) => caches.match(new URL(f, location.href).href))).then((r) => r.every(Boolean)));
  for (let t = Date.now(); !(await saved()); await p.waitForTimeout(200)) assert.ok(Date.now() - t < 15000, 'the first page’s files are saved for offline');
  assert.equal(await p.isVisible('#net-bar'), false);
  assert.equal(await p.$('.app-card'), null, 'no card on a first look at the site');
  // no connection: the page still opens, with the bar
  await ctx.setOffline(true);
  await p.reload(); await p.waitForSelector('.hero h1');
  assert.ok(await p.isVisible('#net-bar')); assert.match(await p.textContent('#net-bar'), /offline/);
  await ctx.setOffline(false);
  await p.waitForFunction(() => document.querySelector('#net-bar').hidden);
  // the login tap asks the browser straight away
  await p.goto(BASE + '#/login?next=' + encodeURIComponent('#/account'));
  await p.fill('#f-phone', '9876543210'); await p.fill('#f-pass', 'demo123'); await p.click('#auth-form [type=submit]');
  await hashIs(p, /#\/account$/);
  await p.waitForFunction(() => localStorage.getItem('td_push_demo') === '1');
  // where the browser wants a fresh tap, one dialog asks; Turn on brings up the browser's question
  await p.evaluate(() => { localStorage.removeItem('td_push_demo'); Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } }); });
  await p.evaluate(async () => { (await import('/js/app-card.js')).askAfterLogin('customer'); });
  await p.waitForSelector('.modal:has-text("Get updates on this phone?")');
  await p.click('.modal [data-on]');
  await p.waitForFunction(() => !document.querySelector('.modal-backdrop') && localStorage.getItem('td_push_demo') === '1');
  await p.reload(); await p.waitForSelector('.booking-list, .empty'); await p.waitForTimeout(300);
  assert.equal(await p.$('.app-card'), null, 'closed for good');
  // Profile: this phone on; what to send, offers off until chosen
  await p.goto(BASE + '#/account/profile'); await p.waitForSelector('#nt-push');
  assert.equal(await p.isChecked('#nt-push'), true);
  assert.equal(await p.isChecked('[data-kind=booking]'), true); assert.equal(await p.isChecked('[data-kind=offers]'), false);
  assert.equal(await p.$('[data-kind=new_booking]'), null, 'customers don’t see the lab’s kinds');
  await p.click('.notify-row:has([data-kind=offers]) .switch');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('td_demo_v5')).users.find((u) => u.phone === '9876543210').notify_prefs?.offers === true);
  await p.click('.notify-phone .switch');
  await p.waitForFunction(() => document.querySelector('#nt-push') && !document.querySelector('#nt-push').checked);
  assert.equal(await p.evaluate(() => localStorage.getItem('td_push_demo')), null);
  await p.click('.notify-phone .switch');
  await p.waitForFunction(() => localStorage.getItem('td_push_demo') === '1');
  // log out: this phone stops getting that person's messages
  await p.click('.profile-grid [data-logout]');
  await p.waitForFunction(() => localStorage.getItem('td_push_demo') === null);
  await ctx.close();
});
await test('phone app: the admin gets the lab’s switches; a blocked browser explains how to allow', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await p.addInitScript(() => { Object.defineProperty(Notification, 'permission', { get: () => 'denied' }); });
  await p.goto(BASE + '#/login?next=' + encodeURIComponent('#/account/profile'));
  await p.fill('#f-phone', '9999999999'); await p.fill('#f-pass', 'admin123'); await p.click('#auth-form [type=submit]');
  await p.waitForSelector('#notify-card .notice');
  assert.match(await p.textContent('#nt-phone'), /blocked/);
  assert.deepEqual(await p.$$eval('[data-kind]', (els) => els.map((e) => e.dataset.kind)), ['new_booking', 'collected', 'late', 'unassigned', 'stock', 'dues', 'daily', 'payments', 'privacy']);
  await ctx.close();
});

await test('all routes render without JS errors on mobile', async () => {
  for (const h of ['#/', '#/tests', '#/packages', '#/offers', '#/contact', '#/test/vitd', '#/cart', '#/login', '#/register']) {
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
