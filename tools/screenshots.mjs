// Viewport screenshots of key pages on a phone-sized screen, for design review.
// Usage: node tools/screenshots.mjs <output-folder>
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';
const out = process.argv[2];
const s = await startServer(0, { demo: true }); const B = `http://127.0.0.1:${s.address().port}/`;
const br = await chromium.launch({ channel: 'msedge' });
const p = await (await br.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2 })).newPage();
await p.route(/google\.com\/maps/, (r) => r.fulfill({ status: 200, body: '' }));
const snap = async (hash, name, scrollSel) => { const b = await p.evaluate(() => document.body?.dataset.nav || '').catch(() => ''); if (p.url() === B + hash) await p.reload(); else await p.goto(B + hash); await p.waitForFunction((x) => document.body.dataset.nav && document.body.dataset.nav !== x, b); if (scrollSel) await p.locator(scrollSel).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await p.screenshot({ path: `${out}/${name}.png` }); };
await snap('#/', 'm-home-top');
await snap('#/', 'm-home-pkgs', '.pkg-card');
await p.evaluate(() => localStorage.setItem('td_cart_v1', JSON.stringify(['cbc','thy'])));
await p.reload();
await snap('#/tests', 'm-tests');
await snap('#/test/pkg-full', 'm-pkg');
await snap('#/offers', 'm-offers');
await br.close(); s.close();
