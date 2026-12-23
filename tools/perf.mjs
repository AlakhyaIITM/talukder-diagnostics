// Page-load timing on a throttled phone connection, first visit (nothing cached):
// first paint (FCP), largest paint (LCP, Google's main loading measure: "good" is 2.5 s or less),
// when the test cards are on screen, and how much is downloaded.
// Live mode (real Supabase) needs `npx supabase start`; otherwise demo mode is measured.
// Run: npm run perf            (add --demo to force demo mode)
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { startServer } from './serve.mjs';

// Network profiles (download / upload in bytes per second, round trip in ms) and a 4× slower CPU,
// roughly a mid-range Android phone.
const PROFILES = {
  '4G': { latency: 70, downloadThroughput: (9e6 / 8), uploadThroughput: (1.5e6 / 8) },
  'Slow 4G': { latency: 150, downloadThroughput: (1.6e6 / 8), uploadThroughput: (0.75e6 / 8) },
};
const CPU_SLOWDOWN = 4;
const RUNS = 5;
const BUDGET_MS = 2500; // LCP on 4G (Core Web Vitals "good")

let env = {};
if (!process.argv.includes('--demo')) {
  try {
    env = Object.fromEntries(execSync('npx supabase status -o env', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n')
      .filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
  } catch { /* not running */ }
}
const live = !!(env.API_URL && env.ANON_KEY);

const srv = await startServer(0);
const BASE = `http://127.0.0.1:${srv.address().port}/`;
let browser;
for (const channel of ['msedge', 'chrome']) { try { browser = await chromium.launch({ channel }); break; } catch { /* next */ } }

async function measure(profile) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__lcp = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  if (live) {
    await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body:
      `export const CONFIG = { SUPABASE_URL: '${env.API_URL}', SUPABASE_ANON_KEY: '${env.ANON_KEY}', PHONE_LOGIN_DOMAIN: 'phone.talukderdiagnostics.in', COUNTRY_CODE: '91', CURRENCY: 'INR' }; export const DEMO_MODE = false;` }));
  }
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...PROFILES[profile] });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
  let bytes = 0, requests = 0;
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; requests++; });

  await page.goto(BASE, { waitUntil: 'commit' });
  await page.waitForSelector('.item-card', { timeout: 30000 });
  const cards = await page.evaluate(() => performance.now());
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  const { fcp, lcp } = await page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0, lcp: window.__lcp }));
  await ctx.close();
  return { fcp: Math.round(fcp), lcp: Math.round(lcp), cards: Math.round(cards), kb: Math.round(bytes / 1024), requests };
}

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(`Home page, ${live ? 'live mode (local Supabase)' : 'demo mode'}, phone CPU ${CPU_SLOWDOWN}× slower, cold cache, median of ${RUNS} runs\n`);
let ok = true;
for (const name of Object.keys(PROFILES)) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await measure(name));
  const m = (k) => median(runs.map((r) => r[k]));
  const ms = (k) => `${String(m(k)).padStart(5)} ms`;
  const line = `${name.padEnd(8)} first paint ${ms('fcp')} · largest paint ${ms('lcp')} · test cards ${ms('cards')} · ${m('kb')} KB in ${m('requests')} requests`;
  const pass = name !== '4G' || m('lcp') <= BUDGET_MS;
  if (!pass) ok = false;
  console.log(`${pass ? '✓' : '✗'} ${line}`);
}
await browser.close(); srv.close();
if (!ok) { console.log(`\nLargest paint is over the ${BUDGET_MS} ms budget on 4G.`); process.exitCode = 1; }
