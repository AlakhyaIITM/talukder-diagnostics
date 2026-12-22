// Renders assets/logo.svg to the PNG app icons used by the PWA manifest.
// Run after replacing the logo: node tools/make-icons.mjs
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../assets/logo.svg', import.meta.url), 'utf8');
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: new URL(`../assets/icon-${size}.png`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), omitBackground: false });
  await page.close();
}
await browser.close();
console.log('assets/icon-192.png and icon-512.png written');
