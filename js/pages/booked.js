import { labById, labsOf } from '../labs.js';
// Booking confirmation, shown right after checkout (#/booked/:id).
import { html, render, money, fmtDate, waLink } from '../ui.js';
import { needsFasting, rxOnly, testNames } from '../items.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, itemById } from '../store.js';
import { setTitle } from '../nav.js';
import { mountAppCard } from '../app-card.js';

export default async function bookedPage(root, { params }) {
  setTitle('Booking confirmed');
  let b;
  try { b = await api.getBooking(params.id); } catch {
    render(root, html`<div class="container empty"><h2>Booking not found</h2><a class="btn btn-primary" href="#/account">My bookings</a></div>`);
    return;
  }
  const s = store.settings;
  const home = b.collection_type === 'home';
  const fasting = b.items.some((l) => needsFasting(itemById(l.id)));
  const msg = [
    `Hello ${s.lab_name}, I just booked on your website.`,
    `Booking: ${b.booking_no}`,
    `Patient: ${b.patient_name}${b.patient_age != null ? `, ${b.patient_age} yrs` : ''}`,
    rxOnly(b) ? 'Tests: please read my prescription (attached to the booking)' : `Tests: ${b.items.map((l) => l.name).join(', ')}`,
    `${home ? 'Home collection' : 'Lab visit'}: ${fmtDate(b.slot_date)}, ${b.slot_time}`,
    home ? `Address: ${b.address}` : '',
    rxOnly(b) ? '' : `Total: ${money(b.total)} (pay at visit)`,
  ].filter(Boolean).join('\n');

  // a short tap of haptics with the tick (Android; iPhones ignore it), only for a moment that matters
  if ('vibrate' in navigator && !matchMedia('(prefers-reduced-motion: reduce)').matches) { try { navigator.vibrate(12); } catch { /* not allowed */ } }
  render(root, html`<div class="container narrow">
    <div class="card card-pad booked">
      <div class="booked-check" aria-hidden="true">${icon('check')}</div>
      <h1>Booking received</h1>
      <p class="muted">Booking number <b class="booking-no" translate="no">${b.booking_no}</b>. We’ll call or WhatsApp you on +91 ${b.phone} to confirm.</p>

      <dl class="booked-facts">
        <div><dt>Patient</dt><dd>${b.patient_name}${b.patient_age != null ? html` <span class="muted">· ${b.patient_age} yrs</span>` : ''}</dd></div>
        <div><dt>${home ? 'Home collection' : 'Lab visit'}</dt><dd>${fmtDate(b.slot_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${b.slot_time}</dd></div>
        ${home ? html`<div><dt>Address</dt><dd>${b.address}</dd></div>` : html`<div><dt>Lab address</dt><dd>${labById(s, b.lab_id)?.address || labsOf(s)[0]?.address || ''}</dd></div>`}
        <div><dt>Tests</dt><dd>${testNames(b).join(', ')}</dd></div>
        ${rxOnly(b) ? html`<div><dt>To pay at visit</dt><dd>We’ll tell you on the call, from the tests on your prescription</dd></div>` : html`<div><dt>To pay at visit</dt><dd><b class="num">${money(b.total)}</b>${home && !Number(b.home_charge) ? html` <span class="free-tag small">Home collection FREE</span>` : ''}</dd></div>`}
      </dl>

      ${fasting ? html`<div class="notice notice-warn">${icon('drop')} <b>Fasting needed:</b> no food for 8–12 hours before your slot. Water is fine.</div>` : ''}

      <div class="booked-actions">
        <a class="btn btn-wa btn-lg btn-block" href="${waLink(s.whatsapp, msg)}" target="_blank" rel="noopener">${icon('whatsapp')} Send details on WhatsApp</a>
        <a class="btn btn-outline btn-block" href="#/account">View my bookings</a>
        <a class="btn btn-ghost btn-block" href="#/tests">Book another test</a>
      </div>
    </div>
    <div class="app-slot" data-app-slot></div>
  </div>`);
  mountAppCard(root.querySelector('[data-app-slot]'), store.profile?.role); // the moment updates matter most
}
