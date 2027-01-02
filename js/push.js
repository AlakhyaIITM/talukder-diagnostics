// Phone notifications and the installed app, on the page side. The service worker is sw.js;
// the messages themselves come from the database (supabase/migrations/20270113000000_push.sql).
import { CONFIG, DEMO_MODE } from './config.js';
import { api } from './api/index.js';

const DEMO_KEY = 'td_push_demo';      // demo mode: notifications "on" without a server
const SYNC_KEY = 'td_push_sync';      // when this phone last told the server it is still subscribed
const SEEN_KEY = 'td_app_card';       // the app card was closed (by kind)

/** The kinds of message each person can switch off, by role (keys match the database's). */
export const KINDS = {
  customer: [
    ['booking', 'Booking confirmed, moved or cancelled by the lab'],
    ['reminder', 'A reminder the evening before your visit'],
    ['sample', 'Your sample has been collected'],
    ['report', 'Your report is ready'],
    ['payment', 'Payment received'],
    ['offers', 'New offers and coupons'],
  ],
  collector: [['visits', 'A visit given to you, moved or cancelled']],
  admin: [
    ['new_booking', 'New bookings, prescriptions and patient cancellations'],
    ['collected', 'A phlebotomist took a sample, and the cash taken'],
    ['late', 'A home visit not started 30 minutes after its time'],
    ['unassigned', '6 PM: tomorrow’s home visits with no phlebotomist'],
    ['stock', '9 AM: stock running low'],
    ['dues', '9 AM: rent or salary due today'],
    ['daily', '9 PM: the day’s close'],
    ['payments', 'Payments recorded by another login'],
    ['privacy', 'Data requests and complaints from patients'],
  ],
};
/** Off unless chosen (marketing). */
export const OFF_BY_DEFAULT = new Set(['offers']);
export const kindOn = (prefs, k) => (OFF_BY_DEFAULT.has(k) ? prefs?.[k] === true : prefs?.[k] !== false);

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// iPhone and iPad: notifications only work from the app added to the home screen (iOS 16.4+), and
// Safari has no install button to offer, so we explain the two taps instead.
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------------------------------------------------------------------
// Service worker
// ---------------------------------------------------------------------
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
window.addEventListener('appinstalled', () => { installPrompt = null; });
export const canInstall = () => !!installPrompt && !standalone();
export async function install() {
  if (!installPrompt) return false;
  const p = installPrompt; installPrompt = null;
  await p.prompt();
  return (await p.userChoice)?.outcome === 'accepted';
}

export function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(async (reg) => {
    await navigator.serviceWorker.ready;
    // the files of this first visit were loaded before the worker was in charge: keep copies for offline
    const post = () => {
      const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin));
      (reg.active || navigator.serviceWorker.controller)?.postMessage({ type: 'cache', urls: [location.href.split('#')[0], ...urls] });
    };
    post();
    setTimeout(post, 4000); // and what the first page fetched after that
  }).catch(() => { /* no offline copy: the site still works online */ });
  // a tapped notification asks an open window to show its page
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && typeof e.data.url === 'string' && e.data.url.startsWith('#/')) location.hash = e.data.url;
  });
}

// ---------------------------------------------------------------------
// Notifications on this phone
// ---------------------------------------------------------------------
/** 'unsupported' | 'install' (iPhone, not added to the home screen) | 'denied' | 'on' | 'off' */
export async function pushState() {
  if (DEMO_MODE) {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    return localStorage.getItem(DEMO_KEY) === '1' && Notification.permission === 'granted' ? 'on' : 'off';
  }
  if (isIOS() && !standalone()) return 'install';
  if (!pushSupported() || !CONFIG.PUSH_PUBLIC_KEY) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

const keyBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const deviceName = () => {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : isIOS() ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Phone';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return `${os}${br ? ' · ' + br : ''}${standalone() ? ' · app' : ''}`;
};

/** Asks the browser (only ever after a tap) and saves this phone for the signed-in person. */
export async function turnOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied'
    ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
    : 'Notifications were not turned on.');
  if (DEMO_MODE) { localStorage.setItem(DEMO_KEY, '1'); return; }
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(CONFIG.PUSH_PUBLIC_KEY) });
  await api.savePushSubscription(sub, deviceName());
  localStorage.removeItem(SYNC_KEY);
}

/** Stops messages to this phone. Called on log out too, so the next person here doesn't get them. */
export async function turnOff() {
  if (DEMO_MODE) { localStorage.removeItem(DEMO_KEY); return; }
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  try { await api.deletePushSubscription(sub.endpoint); } catch { /* signed out already: the server forgets it when a send fails */ }
  await sub.unsubscribe().catch(() => {});
  localStorage.removeItem(SYNC_KEY);
}

/** Once a day per person, tell the server this phone is still subscribed, and to whom. */
export async function syncPush(uid) {
  if (DEMO_MODE || !uid || !pushSupported() || Notification.permission !== 'granted') return;
  let last = {}; try { last = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}'); } catch { /* start again */ }
  if (last.u === uid && Date.now() - Number(last.t || 0) < 864e5) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.savePushSubscription(sub, deviceName()).then(() => localStorage.setItem(SYNC_KEY, JSON.stringify({ u: uid, t: Date.now() }))).catch(() => {});
}

// ---------------------------------------------------------------------
// The app card: one suggestion at a time, shown after a booking or on a signed-in page, never on a
// first look at the site; closing it means it doesn't come back (the Profile page still has the switch)
// ---------------------------------------------------------------------
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; } };
export const dismissCard = (kind) => localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen(), [kind]: Date.now() }));

/** Which card to show, or null: 'ios' (add to home screen), 'push' (turn on) or 'install'. */
export async function cardFor() {
  const s = seen(), state = await pushState();
  if (state === 'install') return s.ios ? null : 'ios';
  if (state === 'off' && !s.push) return 'push';
  return canInstall() && !s.install ? 'install' : null;
}
