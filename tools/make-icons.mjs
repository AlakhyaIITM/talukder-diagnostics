// Renders assets/logo.svg to the PNG app icons used by the PWA manifest and Google (schema.org logo).
// Run after replacing the logo: node tools/make-icons.mjs
// The logo sits on a white tile inside the middle 74%, so Android's round "maskable" crop never cuts it.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../assets/logo.svg', import.meta.url), 'utf8');
const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:#fff">
    <img src="${src}" style="width:74%;height:74%;object-fit:contain"></body></html>`);
  await page.waitForFunction(() => document.images[0].complete);
  await page.screenshot({ path: new URL(`../assets/icon-${size}.png`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });
  await page.close();
}
await browser.close();
console.log('assets/icon-192.png and icon-512.png written');
