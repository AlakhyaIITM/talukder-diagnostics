// Shared pieces for the admin panel: layout (menu), booking text helpers, WhatsApp templates.
import { html, raw, money, fmtDate, waLink } from '../../ui.js';
import { needsFasting, rxOnly, testNames } from '../../items.js';
import { icon } from '../../icons.js';
import { store, itemById } from '../../store.js';
import { priceOf, dueOf } from '../../pricing.js';
import { reviewUrlFor, reviewMessage } from '../../reviews.js';
import { go } from '../../nav.js';

// Long lists draw 50 rows at a time with a "Show more" button: a year of bookings stays quick to scroll and to
// redraw. Totals, counts and CSV exports still use every matching row. How far the list was opened survives the
// live redraw; changing a filter (sig) starts again at 50.
export const PAGE_ROWS = 50;
const shownRows = new Map();
export function rowsPage(key, sig, list) {
  let p = shownRows.get(key);
  if (!p || p.sig !== sig) { p = { sig, n: PAGE_ROWS }; shownRows.set(key, p); }
  return list.slice(0, p.n);
}
export function moreRows(key, list) {
  const left = list.length - (shownRows.get(key)?.n ?? PAGE_ROWS);
  return left > 0 ? html`<div class="show-more"><button class="btn btn-outline" data-more-rows="${key}">Show ${Math.min(left, PAGE_ROWS)} more<span class="muted"> · ${left} left</span></button></div>` : '';
}
/** The "Show more" click: open the next 50 and put focus on the first new row. */
export function growRows(root, key, draw) {
  const p = shownRows.get(key); if (!p) return;
  const was = p.n; p.n += PAGE_ROWS; draw();
  root.querySelectorAll('tbody tr')[was]?.querySelector('a, button')?.focus({ preventScroll: true });
}

// After an action on a page (confirm, sample taken, a cost added) the page draws itself again.
// The live pages register a redraw that swaps the new page in off-screen, keeping the scroll and
// focus, with rows sliding to their new places; elsewhere it falls back to opening the page again.
let redrawHook = null;
export const setRedraw = (fn) => { redrawHook = fn; };
export const redraw = (hash = location.hash) => (redrawHook && hash === location.hash ? redrawHook() : go(hash));

// The menu: New booking, then five places. Money and Setup hold several pages, shown as tabs on top.
export const NAV = [
  ['', 'Today', 'grid'],
  ['routes', 'Home visits', 'pin', 'Visits'],
  ['invoices', 'Money', 'rupee'],
  ['customers', 'Patients', 'users'],
  ['tests', 'Setup', 'settings'],
];
const GROUPS = {
  invoices: [['invoices', 'Bills'], ['expenses', 'Expenses'], ['stock', 'Stock'], ['rent', 'Rent & salaries', 'Rent'], ['referrals', 'Service fees', 'Fees']],
  tests: [['tests', 'Tests & packages'], ['offers', 'Offers'], ['requests', 'Requests'], ['settings', 'Settings']],
};
const groupOf = (page) => Object.keys(GROUPS).find((g) => GROUPS[g].some(([k]) => k === page)) || page;

/** Admin layout: side menu on desktop, scrolling tabs on phones. `current` is the page's own key. */
export function shell(current, title, body, actions = '') {
  const here = groupOf(current);
  const tabs = GROUPS[here];
  return html`<div class="container admin">
    <nav class="admin-nav" aria-label="Admin">
      <a class="nav-new" href="#/admin/new" aria-label="New booking" ${current === 'new' ? raw('aria-current="page"') : ''}>${icon('plus')}<span class="t-long">New booking</span><span class="t-short" aria-hidden="true">New</span></a>
      ${NAV.map(([k, t, ic, short]) => html`<a href="#/admin${k ? '/' + k : ''}" ${short ? html`aria-label="${t}"` : ''} ${k === here ? raw('aria-current="page"') : ''}>${icon(ic)}<span class="t-long">${t}</span>${short ? html`<span class="t-short" aria-hidden="true">${short}</span>` : ''}</a>`)}
    </nav>
    <div class="admin-main">
      ${tabs ? html`<nav class="sub-tabs segmented no-print" aria-label="${here === 'invoices' ? 'Money' : 'Setup'}">${tabs.map(([k, t, short]) => html`<a href="#/admin/${k}" ${k === current ? raw('aria-current="page"') : ''}${short ? html` aria-label="${t}"` : ''}>${short ? html`<span class="st-long">${t}</span><span class="st-short" aria-hidden="true">${short}</span>` : t}</a>`)}</nav>` : ''}
      <header class="admin-head"><h1>${title}</h1>${actions ? html`<div class="admin-actions">${actions}</div>` : ''}</header>
      ${body}
    </div>
  </div>`;
}

/** Status change; a home visit marked collected counts for its assigned collector (staff incentive) unless someone else is recorded. */
export const statusPatch = (b, to) => ({ status: to, ...(to === 'sample_collected' && b && !b.drawn_by && b.collector_id ? { drawn_by: b.collector_id } : {}) });

export const whenText = (b) => `${fmtDate(b.slot_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${b.slot_time || 'Walk-in'}`;
export const testsText = (b, n = 2) => {
  const names = testNames(b, { staff: true });
  return names.slice(0, n).join(', ') + (names.length > n ? ` +${names.length - n} more` : '');
};

/** Lines whose current catalogue price differs from the price booked. */
export function priceChanges(b) {
  return b.items.map((l) => {
    const it = itemById(l.id);
    if (!it) return { ...l, now: null };
    const now = priceOf(it, store.offers).final;
    return Number(now) !== Number(l.final) ? { ...l, now } : null;
  }).filter(Boolean);
}

/** Pre-written WhatsApp messages for a booking; pass its invoice so the report message can mention a balance. */
export function waTemplates(b, inv = null) {
  const s = store.settings;
  const fasting = b.items.some((l) => needsFasting(itemById(l.id)));
  const when = `${fmtDate(b.slot_date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${b.slot_time}`;
  const site = location.origin + location.pathname;
  const review = reviewUrlFor(s, b.lab_id);
  const due = inv ? dueOf(inv) : 0;
  return [
    ['confirm', 'Booking confirmed', `Hello ${b.patient_name}, your booking ${b.booking_no} at ${s.lab_name} is confirmed for ${when}${b.collection_type === 'home' ? ' (home collection)' : ' at our lab'}.\nTests: ${rxOnly(b) ? 'as on your prescription' : b.items.map((l) => l.name).join(', ')}.${fasting ? '\nPlease fast for 8–12 hours before the test (water is fine).' : ''}${rxOnly(b) ? '' : `\nTotal: ${money(b.total)}, pay at the visit.`}`],
    ['onway', 'Collector on the way', `Hello ${b.patient_name}, our sample collector is on the way for booking ${b.booking_no}. See you shortly!`],
    ['report', 'Report ready', `Hello ${b.patient_name}, the report for booking ${b.booking_no} is ready.${due > 0 ? `\nBalance to pay: ${money(due)} (cash, UPI or card) when you collect it.` : ''}${b.user_id ? `\nDownload it from your account: ${site}#/account/booking/${b.id}` : '\nPlease collect it from the lab or reply here and we will send it.'}\nThank you for choosing ${s.lab_name}.${review ? `\nIf we looked after you well, please rate us on Google: ${review}` : ''}`],
    ...(review && b.status === 'completed' ? [['review', 'Ask for a Google review', reviewMessage(s, b, review)]] : []),
  ].map(([k, label, text]) => ({ k, label, href: waLink(b.phone, text) }));
}

export const statTile = (label, value, href = '', tone = '') => html`<a class="stat-tile admin-stat ${tone}" ${href ? raw(`href="${href}"`) : ''}><b class="num">${value}</b><span>${label}</span></a>`;
