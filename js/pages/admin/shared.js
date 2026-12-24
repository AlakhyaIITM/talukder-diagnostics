// Shared pieces for the admin panel: layout, booking status flow, WhatsApp templates.
import { html, raw, money, fmtDate, waLink, statusBadge } from '../../ui.js';
import { needsFasting, rxOnly, testNames } from '../../items.js';
import { icon } from '../../icons.js';
import { store, itemById } from '../../store.js';
import { priceOf, dueOf } from '../../pricing.js';
import { reportBlock } from '../../invoice.js';
import { reviewUrlFor, reviewMessage } from '../../reviews.js';

export const NAV = [
  ['', 'Dashboard', 'grid'],
  ['bookings', 'Bookings', 'calendar'],
  ['reports', 'Reports', 'file'],
  ['invoices', 'Invoices', 'rupee'],
  ['routes', 'Routes', 'pin'],
  ['new', 'New booking', 'plus'],
  ['tests', 'Tests & packages', 'flask'],
  ['offers', 'Offers', 'tag'],
  ['customers', 'Customers', 'users'],
  ['referrals', 'Referrals', 'chart'],
  ['settings', 'Settings', 'settings'],
];

/** Admin layout: side nav on desktop, scrolling tabs on phones. */
export function shell(current, title, body, actions = '') {
  return html`<div class="container admin">
    <nav class="admin-nav" aria-label="Admin">
      ${NAV.map(([k, t, ic]) => html`<a href="#/admin${k ? '/' + k : ''}" ${k === current ? raw('aria-current="page"') : ''}>${icon(ic)}<span>${t}</span></a>`)}
    </nav>
    <div class="admin-main">
      <header class="admin-head"><h1>${title}</h1>${actions ? html`<div class="admin-actions">${actions}</div>` : ''}</header>
      ${body}
    </div>
  </div>`;
}

// ---- booking status flow ----
export const ACTIVE = ['pending', 'confirmed', 'sample_collected'];
// There is no "Mark completed": a booking is completed by uploading its report, which needs the
// invoice fully paid (see uploadButton and the report_needs_payment rule in the database).
export const NEXT = {
  pending: ['confirmed', 'Confirm'],
  confirmed: ['sample_collected', 'Sample collected'],
};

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

/**
 * "Upload report" for a booking whose sample is collected: a link to the booking's report section once the
 * bill is fully paid; until then a disabled button that says what is missing.
 */
export function uploadButton(b, inv, cls = 'btn-sm btn-outline') {
  const why = reportBlock(inv);
  if (!why) return html`<a class="btn ${cls}" href="#/admin/booking/${b.id}?report=1" data-upload="${b.id}">${icon('download', 'flip')} Upload report</a>`;
  return html`<button class="btn ${cls}" disabled aria-describedby="why-${b.id}">${icon('download', 'flip')} Upload report</button>
    <span class="sub up-why" id="why-${b.id}">${inv ? `${money(dueOf(inv))} still to pay` : 'Invoice not made yet'}</span>`;
}

/** One booking as a responsive table row (cards on phones). Pass invoices to show "Upload report" correctly. */
export function bookingRow(b, invoices = null) {
  const next = NEXT[b.status];
  const inv = invoices && invoices.find((i) => i.booking_id === b.id);
  return html`<tr>
    <td data-label="Booking"><a class="strong-link" href="#/admin/booking/${b.id}" translate="no">${b.booking_no}</a>${b.source === 'walkin' ? html`<span class="mini-tag">Walk-in</span>` : ''}</td>
    <td data-label="Patient"><b>${b.patient_name}</b><span class="sub">+91 ${b.phone}</span></td>
    <td data-label="When">${whenText(b)}<span class="sub">${icon(b.collection_type === 'home' ? 'home' : 'pin')} ${b.collection_type === 'home' ? 'Home' : 'Lab'}</span></td>
    <td data-label="Tests" class="tests-cell">${testsText(b)}</td>
    <td data-label="Total" class="num">${money(b.total)}</td>
    <td data-label="Status">${statusBadge(b.status)}${b.report_path ? html`<span class="sub ok">${icon('file')} Report</span>` : ''}</td>
    <td class="row-actions">${next ? html`<button class="btn btn-sm btn-outline" data-next="${b.id}" data-to="${next[0]}">${next[1]}</button>`
      : b.status === 'sample_collected' && invoices ? uploadButton(b, inv)
      : html`<a class="btn btn-sm btn-ghost" href="#/admin/booking/${b.id}">Open</a>`}</td>
  </tr>`;
}

export const bookingTable = (list, invoices = null) => html`<div class="table-wrap"><table class="table admin-table">
  <thead><tr><th>Booking</th><th>Patient</th><th>When</th><th>Tests</th><th class="num">Total</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead>
  <tbody>${list.map((b) => bookingRow(b, invoices))}</tbody></table></div>`;

export const statTile = (label, value, href = '', tone = '') => html`<a class="stat-tile admin-stat ${tone}" ${href ? raw(`href="${href}"`) : ''}><b class="num">${value}</b><span>${label}</span></a>`;
