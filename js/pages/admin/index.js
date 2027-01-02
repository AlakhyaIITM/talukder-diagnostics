// Admin panel router: #/admin/<section>[/<id>]
import { api } from '../../api/index.js';
import { html, render, toast } from '../../ui.js';
import { setRedraw } from './shared.js';

const SECTIONS = {
  '': () => import('./today.js'),
  bookings: () => import('./today.js'), // old links: the Today queue
  reports: () => import('./today.js'), // old links: its Upload tab
  booking: () => import('./booking.js'),
  invoices: () => import('./invoices.js'),
  expenses: () => import('./expenses.js'),
  rent: () => import('./rent.js'),
  stock: () => import('./stock.js'),
  routes: () => import('./routes.js'),
  new: () => import('./walkin.js'),
  tests: () => import('./catalog.js'),
  offers: () => import('./offers.js'),
  customers: () => import('./customers.js'),
  referrals: () => import('./referrals.js'),
  requests: () => import('./requests.js'), // data requests and complaints
  settings: () => import('./settings.js'),
};

// These pages show bookings and invoices, so they redraw themselves when one changes
// (Supabase Realtime; in the demo, a change made in another tab).
const LIVE = new Set(['', 'bookings', 'booking', 'reports', 'invoices', 'expenses', 'rent', 'routes', 'stock']);
const TYPING = /^(textarea|input:(text|search|number|tel|email|date|password|url))$/;

export default async function adminPage(app, ctx) {
  const [section = '', id] = (ctx.params.rest || '').split('/');
  const load = SECTIONS[section];
  let root = document.createElement('div'); // own element so listeners leave with the page
  root.className = 'no-enter'; // staff tool used all day: no page entrance animation
  root.append(...app.childNodes); // keep the loading outline until the section draws
  app.append(root);
  if (!load) { root.innerHTML = '<div class="container empty"><h2>Page not found</h2><a class="btn btn-primary" href="#/admin">Admin home</a></div>'; return; }
  const mod = await load();
  let pageCleanup = await mod.default(root, { ...ctx, id });
  if (!LIVE.has(section) || typeof api.watch !== 'function') return pageCleanup;

  let alive = true, running = false, again = false, timer = null, pill = null, dirty = false;
  // a form with unsaved edits must never be redrawn under the user
  const watchEdits = (el) => { const mark = (e) => { if (e.target.closest('form')) dirty = true; }; el.addEventListener('input', mark); el.addEventListener('change', mark); };
  watchEdits(root);
  const typing = () => { const a = document.activeElement; return !!a && root.contains(a) && TYPING.test(`${a.tagName.toLowerCase()}${a.tagName === 'INPUT' ? `:${a.type}` : ''}`); };
  const busy = () => dirty || !!document.querySelector('.modal-backdrop:not(.closing)') || typing();
  const hidePill = () => { pill?.remove(); pill = null; };
  const showPill = () => {
    if (pill) return;
    pill = document.createElement('div');
    pill.className = 'live-pill';
    render(pill, html`<span>New changes</span><button class="btn btn-sm btn-primary" type="button">Refresh</button>`);
    pill.querySelector('button').addEventListener('click', () => { hidePill(); refresh(true); });
    document.body.append(pill);
  };

  // Draw the page again off-screen, then swap it in: no flash, same scroll position, same focus.
  async function refresh(force = false) {
    if (!alive) return;
    if (running) { again = true; return; }
    if (!force && busy()) { showPill(); return; }
    running = true; hidePill();
    const y = window.scrollY;
    const focusId = root.contains(document.activeElement) ? document.activeElement.id : '';
    const query = new URLSearchParams(location.hash.split('?')[1] || '');
    query.delete('report'); // don't jump to the upload box again
    const before = rowTops(root);
    const next = document.createElement('div');
    next.className = 'no-enter';
    next.hidden = true; app.append(next);
    try {
      const c = await mod.default(next, { ...ctx, id, query });
      if (!alive) { next.remove(); if (typeof c === 'function') c(); return; }
      if (typeof pageCleanup === 'function') pageCleanup();
      root.remove(); next.hidden = false; root = next; pageCleanup = c; dirty = false; watchEdits(root);
      window.scrollTo(0, y);
      settleRows(root, before);
      if (focusId) root.querySelector(`#${CSS.escape(focusId)}`)?.focus({ preventScroll: true });
      document.body.dataset.live = String(Date.now()); // for automated tests
    } catch (e) { next.remove(); console.error(e); }
    running = false;
    if (again) { again = false; refresh(); }
  }

  setRedraw(() => refresh(true));
  const unwatch = api.watch(['bookings', 'invoices', 'expenses', 'recurring_costs', 'inventory_moves'], (ev) => {
    if (ev.table === 'bookings' && ev.type === 'INSERT' && ev.row) toast(`New booking: ${ev.row.patient_name || 'a patient'}`);
    clearTimeout(timer); timer = setTimeout(refresh, 400); // one redraw for a burst of changes
  });
  return () => { alive = false; setRedraw(null); clearTimeout(timer); unwatch(); hidePill(); if (typeof pageCleanup === 'function') pageCleanup(); };
}

// Rows keep their place across a redraw: a row that stays slides from where it was (240ms ease-out),
// so when one leaves (confirmed, paid, deleted) its neighbours close the gap; a row that arrives
// (a new booking from the live feed) fades in. Only rows on screen move; none under reduced motion.
const ROWS = '[data-key], tr[data-stock], tr[data-expense], tr[data-row], tr[data-referrer], tr[data-fee], [data-move]';
const keyOf = (el) => { const d = el.dataset; return d.key || d.stock || d.expense || d.row || d.referrer || d.fee || d.move; };
function rowTops(root) {
  const m = new Map();
  for (const el of root.querySelectorAll(ROWS)) { const r = el.getBoundingClientRect(); if (r.height) m.set(keyOf(el), { top: r.top, text: el.textContent }); }
  return m;
}
function settleRows(root, before) {
  if (!before.size) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vh = window.innerHeight;
  for (const el of root.querySelectorAll(ROWS)) {
    if (!el.animate) return;
    const r = el.getBoundingClientRect();
    if (!r.height || r.bottom < 0 || r.top > vh) continue;
    const old = before.get(keyOf(el));
    // a row someone else just changed is tinted for a moment, so the change is seen (a colour, so it stays with reduced motion)
    if (old && old.text !== el.textContent) { el.classList.remove('row-changed'); void el.offsetWidth; el.classList.add('row-changed'); setTimeout(() => el.classList.remove('row-changed'), 1600); }
    if (still) continue;
    const was = old?.top;
    if (was == null) el.animate([{ opacity: 0, translate: '0 -4px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.23, 1, .32, 1)' }); // drops into the gap the others made
    else if (Math.abs(was - r.top) > 1) el.animate([{ translate: `0 ${was - r.top}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  }
}
