// The one suggestion card for the phone app: add to the home screen (iPhone), turn on notifications,
// or install. Mounted after a booking and on signed-in pages; see cardFor() in push.js.
import { html, render, toast, busy, enterFx, modal } from './ui.js';
import { icon } from './icons.js';
import { cardFor, dismissCard, turnOn, install, pushState } from './push.js';

const WHY = {
  customer: 'A message when the lab confirms your booking, the evening before your visit, when your sample is collected and when your report is ready.',
  collector: 'A message when a visit is given to you, moved or cancelled.',
  admin: 'A message for new bookings, samples taken, late visits and the 9 PM close.',
};

/** Fills `slot` with the card that fits this phone, or leaves it empty. */
export async function mountAppCard(slot, role = 'customer') {
  if (!slot) return;
  const kind = await cardFor().catch(() => null);
  if (!kind || !slot.isConnected) return;
  const why = WHY[role] || WHY.customer;
  const body = {
    ios: html`<h2 class="app-card-title">${icon('bell')} Get updates on your iPhone</h2>
      <p class="muted small">${why} On iPhone this works from the app on your home screen:</p>
      <ol class="app-card-steps small">
        <li>Tap ${icon('share')} <b>Share</b> in Safari.</li>
        <li>Choose <b>Add to Home Screen</b>.</li>
        <li>Open <b>Talukder Lab</b> from your home screen and turn on notifications in Profile.</li>
      </ol>
      <div class="app-card-actions"><button class="btn btn-outline btn-sm" data-card-close>Got it</button></div>`,
    push: html`<h2 class="app-card-title">${icon('bell')} Get updates on this phone</h2>
      <p class="muted small">${why}</p>
      <div class="app-card-actions"><button class="btn btn-primary btn-sm" data-card-on>Turn on</button><button class="btn btn-ghost btn-sm" data-card-close>Not now</button></div>`,
    install: html`<h2 class="app-card-title">${icon('download')} Add the app to this phone</h2>
      <p class="muted small">It opens from your home screen like any app, and the tests and prices open without a connection.</p>
      <div class="app-card-actions"><button class="btn btn-primary btn-sm" data-card-install>Install</button><button class="btn btn-ghost btn-sm" data-card-close>Not now</button></div>`,
  }[kind];
  render(slot, html`<section class="card card-pad app-card" aria-label="Phone app">${body}</section>`);
  enterFx(slot.firstElementChild);
  const close = () => { dismissCard(kind); slot.replaceChildren(); };
  slot.addEventListener('click', async (e) => {
    if (e.target.closest('[data-card-close]')) return close();
    const on = e.target.closest('[data-card-on]');
    if (on) {
      busy(on, true, 'Turning on…');
      try { await turnOn(); toast('Notifications are on for this phone'); close(); }
      catch (ex) { busy(on, false); toast(ex.message); }
      return;
    }
    if (e.target.closest('[data-card-install]')) { await install(); close(); }
  });
}

// Right after logging in or signing up: ask for notifications at once. The login tap usually still counts as
// the person's own action, so the browser's own question comes up directly; where it doesn't, one dialog
// asks, and its button brings up the browser's question. "Not now" holds for a week.
const LOGIN_KEY = 'td_push_login_ask';
export async function askAfterLogin(role = 'customer') {
  const state = await pushState().catch(() => 'unsupported');
  if (state !== 'off') return; // on, blocked, unsupported, or an iPhone outside the home-screen app (its card explains)
  if (Date.now() - Number(localStorage.getItem(LOGIN_KEY) || 0) < 7 * 864e5) return;
  if (navigator.userActivation?.isActive) {
    try { await turnOn(); toast('Notifications are on for this phone'); return; }
    catch { if (Notification.permission === 'denied') return; }
  }
  await new Promise((r) => setTimeout(r, 400)); // after the next page has opened (a page change closes dialogs)
  if (Notification.permission !== 'default' && Notification.permission !== 'granted') return;
  const why = WHY[role] || WHY.customer;
  const m = modal(html`<h2>Get updates on this phone?</h2>
    <p class="muted">${why}</p>
    <div class="row-end" id="push-ask"><button type="button" class="btn btn-ghost" data-later>Not now</button><button type="button" class="btn btn-primary" data-on>${icon('bell')} Turn on</button></div>`);
  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-later]')) { localStorage.setItem(LOGIN_KEY, String(Date.now())); m.close(); return; }
    const on = e.target.closest('[data-on]');
    if (!on) return;
    busy(on, true, 'Turning on…');
    try { await turnOn(); toast('Notifications are on for this phone'); m.close(); }
    catch (ex) { busy(on, false); toast(ex.message); }
  });
}
