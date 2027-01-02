// Customer dashboard: #/account (bookings), #/account/booking/:id, #/account/tests (past tests with reports,
// invoices and prescriptions), #/account/family, #/account/profile
import { html, raw, render, $, money, toast, busy, saving, formData, fmtDate, fmtDateTime, statusBadge, modal, confirmBox, waLink, todayISO, flipList } from '../ui.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, notify, addToCart, itemById } from '../store.js';
import { go, setTitle } from '../nav.js';
import { RELATIONS, GENDER } from '../people.js';
import { rxOnly, testNames } from '../items.js';
import { reviewButtons } from '../reviews.js';
import { labsOf, labById } from '../labs.js';
import { payBadge, paymentRows, payLine } from '../invoice.js';
import { mountAppCard } from '../app-card.js';
import { KINDS, kindOn, pushState, turnOn, turnOff } from '../push.js';
import { paidOf, unpaidOf as dueOf } from '../pricing.js'; // customers see what is still owed, written off or not

const TABS = [['', 'Bookings'], ['tests', 'My tests'], ['family', 'Family'], ['profile', 'Profile']];
const ACTIVE = ['pending', 'confirmed', 'sample_collected'];

export default async function accountPage(app, { params, query }) {
  const root = document.createElement('div'); // own element so listeners leave with the page
  app.append(root);
  const [section, id] = (params.rest || '').split('/');
  const me = store.profile;

  const shell = (body, current = section) => html`<div class="container account">
    <header class="page-head account-head">
      <h1>Hi, ${me.name.split(' ')[0]}</h1>
      <nav class="segmented seg-links" aria-label="Account">
        ${TABS.map(([k, t]) => html`<a href="#/account${k ? '/' + k : ''}" ${k === current ? raw('aria-current="page"') : ''}>${t}</a>`)}
      </nav>
    </header>
    ${body}
  </div>`;

  if (section === 'booking' && id) return bookingDetail(root, id, shell);
  if (section === 'tests' || section === 'reports') return testsView(root, shell);
  if (section === 'family') return familyView(root, shell);
  if (section === 'profile') return profileView(root, shell);
  return bookingsList(root, shell, query);
}

// ---------------------------------------------------------------------
// Bookings list
// ---------------------------------------------------------------------
async function bookingsList(root, shell, query) {
  setTitle('My bookings');
  const tab = query.get('tab') === 'past' ? 'past' : 'upcoming';
  const all = await api.listMyBookings();
  // upcoming = still to happen, or sample taken and waiting for the report. A booking whose
  // date has passed without collection moves to "past" instead of sitting here forever.
  const today = todayISO();
  const isUpcoming = (b) => b.status === 'sample_collected' || (ACTIVE.includes(b.status) && b.slot_date >= today);
  const upcoming = all.filter(isUpcoming).sort((a, b) => (a.slot_date + a.slot_time).localeCompare(b.slot_date + b.slot_time));
  const past = all.filter((b) => !isUpcoming(b));
  const list = tab === 'past' ? past : upcoming;
  const reports = all.filter((b) => b.report_path).length;

  render(root, shell(html`
    ${all.length ? html`<div class="stat-row">
      <div class="stat-tile"><b class="num">${upcoming.length}</b><span>Upcoming</span></div>
      <a class="stat-tile" href="#/account/tests"><b class="num">${reports}</b><span>Reports ready</span></a>
      <div class="stat-tile"><b class="num">${all.length}</b><span>Total bookings</span></div>
    </div>
    <div class="app-slot" data-app-slot></div>` : ''}
    <div class="row-between list-head">
      <div class="segmented" role="tablist" aria-label="Bookings">
        <button role="tab" aria-selected="${tab === 'upcoming'}" data-tab="upcoming">Upcoming${upcoming.length ? ` (${upcoming.length})` : ''}</button>
        <button role="tab" aria-selected="${tab === 'past'}" data-tab="past">Past${past.length ? ` (${past.length})` : ''}</button>
      </div>
      <a class="btn btn-primary btn-sm" href="#/tests">${icon('plus')} New booking</a>
    </div>
    ${list.length ? html`<ul class="booking-list">${list.map(bookingCard)}</ul>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('calendar')}</div>
        <h2>${tab === 'past' ? 'No past bookings yet' : 'No upcoming bookings'}</h2>
        <p>${tab === 'past' ? 'Completed and cancelled bookings will show here, with reports and invoices.' : 'Book a test and we’ll collect the sample from your home.'}</p>
        <div class="row-center"><a class="btn btn-primary" href="#/tests">Book a test</a></div></div>`}
  `));
  mountAppCard($('[data-app-slot]', root), store.profile?.role);
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) go(t.dataset.tab === 'past' ? '#/account?tab=past' : '#/account');
  });
}

function bookingCard(b) {
  const names = testNames(b);
  const when = `${fmtDate(b.slot_date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${b.slot_time}`;
  return html`<li><a class="card booking-card" href="#/account/booking/${b.id}">
    <div class="booking-card-top"><span class="booking-no" translate="no">${b.booking_no}</span>${statusBadge(b.status)}</div>
    <div class="booking-card-title">${names.slice(0, 2).join(', ')}${names.length > 2 ? html` <span class="muted">+${names.length - 2} more</span>` : ''}</div>
    <div class="item-meta">
      <span>${icon('user')} ${b.patient_name}</span>
      <span>${icon(b.collection_type === 'home' ? 'home' : 'pin')} ${when}</span>
    </div>
    <div class="booking-card-foot">
      <b class="num">${money(b.total)}</b>
      ${b.report_path ? html`<span class="pill-ok">${icon('file')} Report ready</span>` : html`<span class="muted small">View details ${icon('chevron')}</span>`}
    </div>
  </a></li>`;
}

// ---------------------------------------------------------------------
// My tests: past tests as an order history, each with its report, invoice and prescription
// ---------------------------------------------------------------------
async function testsView(root, shell) {
  setTitle('My tests');
  let [all, invoices] = await Promise.all([api.listMyBookings(), api.listMyInvoices().catch(() => [])]);
  const done = () => all.filter((b) => ['sample_collected', 'completed', 'ghosted'].includes(b.status))
    .sort((a, b) => (b.slot_date + (b.slot_time || '')).localeCompare(a.slot_date + (a.slot_time || '')));
  const invOf = (b) => invoices.find((i) => i.booking_id === b.id || i.id === b.invoice_id);
  let who = '';

  const card = (b) => {
    const inv = invOf(b); const due = inv ? dueOf(inv) : 0;
    return html`<li class="card order-card">
      <div class="order-head">
        <dl>
          <div><dt>Sample taken</dt><dd>${fmtDate(b.slot_date)}</dd></div>
          <div><dt>Total</dt><dd class="num">${money(inv ? inv.total : b.total)}</dd></div>
          <div><dt>Patient</dt><dd>${b.patient_name}</dd></div>
        </dl>
        <span class="order-no">Booking <a href="#/account/booking/${b.id}" translate="no">${b.booking_no}</a></span>
      </div>
      <div class="order-body">
        <div class="order-main">
          <p class="order-state ${b.report_path ? 'ok' : ''}">${b.report_path ? html`${icon('check')} Report ready · ${fmtDate(b.report_uploaded_at)}`
            : b.status === 'ghosted' ? html`${icon('x')} Closed: bill not paid. Please contact the lab.` : html`${icon('flask')} Sample is being tested`}</p>
          <ul class="order-tests">${testNames(b).map((n) => html`<li>${n}</li>`)}</ul>
          ${inv ? html`<p class="small muted order-pay">Invoice <span translate="no">${inv.invoice_no}</span> · ${payBadge(inv, true)}${due > 0 ? html` <span class="due-tag">Pay ${money(due)} when you collect the report</span>` : ''}</p>` : ''}
          <p class="small muted order-rx">${b.prescription_path ? html`${icon('file')} Prescription attached` : 'No prescription attached'}</p>
        </div>
        <div class="order-actions">
          ${b.report_path ? html`<button class="btn btn-primary btn-sm btn-block" data-dl="${b.id}">${icon('download')} Download report</button>` : ''}
          ${inv ? html`<a class="btn btn-outline btn-sm btn-block" href="#/invoice/${inv.id}">${icon('printer')} Invoice</a>` : ''}
          ${b.prescription_path ? html`<button class="btn btn-outline btn-sm btn-block" data-rx="${b.id}">${icon('file')} Prescription</button>` : ''}
          <label class="btn btn-ghost btn-sm btn-block rx-upload">${icon('plus')} ${b.prescription_path ? 'Replace prescription' : 'Add prescription'}
            <input type="file" class="sr-only" accept="image/*,application/pdf" data-rx-up="${b.id}" aria-label="${b.prescription_path ? 'Replace' : 'Add'} prescription for ${b.booking_no}"></label>
          <a class="btn btn-ghost btn-sm btn-block" href="#/account/booking/${b.id}">Details ${icon('chevron')}</a>
        </div>
      </div>
    </li>`;
  };

  const draw = () => {
    const list = done();
    const people = [...new Set(list.map((b) => b.patient_name))];
    if (!people.includes(who)) who = '';
    const shown = list.filter((b) => !who || b.patient_name === who);
    render(root, shell(html`
      ${list.length ? html`
        <div class="row-between list-head">
          <p class="muted" style="margin:0">${list.length} test visit${list.length === 1 ? '' : 's'} · reports, invoices and prescriptions in one place</p>
          ${people.length > 1 ? html`<div class="chips" role="group" aria-label="Show tests for">
            <button class="chip ${who ? '' : 'active'}" data-who="" aria-pressed="${!who}">Everyone</button>
            ${people.map((p) => html`<button class="chip ${who === p ? 'active' : ''}" data-who="${p}" aria-pressed="${who === p}">${p}</button>`)}</div>` : ''}
        </div>
        <ul class="order-list">${shown.map(card)}</ul>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('file')}</div>
          <h2>No tests yet</h2>
          <p>After your sample is taken, the test shows here with its report, invoice and prescription.</p>
          <div class="row-center"><a class="btn btn-primary" href="#/tests">Book a test</a></div></div>`}
    `, 'tests'));
  };
  draw();

  const openUrl = async (btn, getUrl) => {
    const w = window.open('', '_blank'); // open now, so pop-up blockers allow it
    busy(btn, true, 'Opening…');
    try { const url = await getUrl(); if (w) { w.opener = null; w.location = url; } else location.href = url; }
    catch (ex) { w?.close(); toast(ex.message, 'error'); }
    busy(btn, false);
  };
  root.addEventListener('click', (e) => {
    const w = e.target.closest('[data-who]'); if (w) { who = w.dataset.who; draw(); return; }
    const dl = e.target.closest('[data-dl]'); if (dl) { const b = all.find((x) => x.id === dl.dataset.dl); openUrl(dl, () => api.reportUrl(b)); return; }
    const rx = e.target.closest('[data-rx]'); if (rx) { const b = all.find((x) => x.id === rx.dataset.rx); openUrl(rx, () => api.prescriptionUrl(b.prescription_path)); }
  });
  root.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-rx-up]'); if (!input) return;
    const file = input.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { input.value = ''; toast('Please choose a file under 3 MB', 'error'); return; }
    const b = all.find((x) => x.id === input.dataset.rxUp);
    const label = input.closest('label'); label.classList.add('is-busy'); label.setAttribute('aria-busy', 'true');
    const words = [...label.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); const was = words?.textContent;
    if (words) words.textContent = ' Uploading…';
    try {
      const path = await api.uploadPrescription(file, b);
      const saved = await api.attachPrescription(b.id, path);
      all = all.map((x) => (x.id === b.id ? { ...x, ...saved } : x));
      toast('Prescription attached'); draw();
    } catch (ex) { label.classList.remove('is-busy'); label.removeAttribute('aria-busy'); if (words) words.textContent = was; input.value = ''; toast(ex.message, 'error'); }
  });
}

// ---------------------------------------------------------------------
// Booking detail
// ---------------------------------------------------------------------
const STEPS = [
  ['pending', 'Booked', 'We’ve received your booking'],
  ['confirmed', 'Confirmed', 'The lab has confirmed your slot'],
  ['sample_collected', 'Sample collected', 'Your sample is being tested'],
  ['completed', 'Report ready', 'Download your report below'],
];

async function bookingDetail(root, id, shell) {
  let b;
  try { b = await api.getBooking(id); } catch {
    setTitle('Booking not found');
    render(root, shell(html`<div class="empty card card-pad"><h2>Booking not found</h2><p>It may belong to another account.</p><a class="btn btn-primary" href="#/account">My bookings</a></div>`, ''));
    return;
  }
  const invoices = await api.listMyInvoices().catch(() => []);
  const inv = invoices.find((i) => i.booking_id === b.id || i.id === b.invoice_id);
  setTitle(`Booking ${b.booking_no}`);
  const s = store.settings;
  const home = b.collection_type === 'home';
  const stepIdx = STEPS.findIndex(([k]) => k === b.status);
  const canCancel = ['pending', 'confirmed'].includes(b.status);
  const unavailable = b.items.filter((l) => !itemById(l.id));

  render(root, shell(html`
    <a class="back-link" href="#/account">${icon('chevron', 'flip')} My bookings</a>
    <div class="detail-grid">
      <div class="stack">
        <section class="card card-pad">
          <div class="row-between"><h2 class="detail-title">Booking <span translate="no">${b.booking_no}</span></h2>${statusBadge(b.status)}</div>
          <p class="muted small" style="margin:4px 0 0">Booked on ${fmtDateTime(b.created_at)}</p>
          ${b.status === 'cancelled'
            ? html`<div class="notice" style="margin-top:16px">This booking was cancelled.</div>`
            : b.status === 'ghosted'
            ? html`<div class="notice notice-warn" style="margin-top:16px">This booking was closed because the bill wasn’t paid. Please contact the lab to clear it and get your report.</div>`
            : b.status === 'no_show'
            ? html`<div class="notice notice-warn" style="margin-top:16px">We missed you for this visit, so the booking was closed. Book again any time, or call the lab if you think this is a mistake.</div>`
            : html`<ol class="timeline" aria-label="Progress">${STEPS.map(([k, t, sub], i) => html`
                <li class="${i < stepIdx || b.status === 'completed' ? 'done' : i === stepIdx ? 'current' : ''}" ${i === stepIdx ? raw('aria-current="step"') : ''}>
                  <span class="dot">${i < stepIdx || b.status === 'completed' ? icon('check') : ''}</span>
                  <div><b>${t}</b>${i === stepIdx ? html`<span>${sub}</span>` : ''}</div></li>`)}</ol>`}
          ${b.report_path ? html`<button class="btn btn-primary btn-lg btn-block" data-report style="margin-top:8px">${icon('download')} Download report</button>
            <p class="small muted center" style="margin:8px 0 0">Uploaded ${fmtDateTime(b.report_uploaded_at)}</p>` : ''}
        </section>

        <section class="card card-pad">
          <h2 class="side-title">Details</h2>
          <dl class="detail-facts">
            <div><dt>Patient</dt><dd>${b.patient_name}${b.patient_age != null ? ` · ${b.patient_age} yrs` : ''}${GENDER[b.patient_gender] ? ` · ${GENDER[b.patient_gender]}` : ''}</dd></div>
            <div><dt>${home ? 'Home collection' : 'Lab visit'}</dt><dd>${fmtDate(b.slot_date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${b.slot_time}</dd></div>
            <div><dt>${home ? 'Address' : 'Lab'}</dt><dd>${home ? b.address : (labById(s, b.lab_id) ? `${labById(s, b.lab_id).name} · ${labById(s, b.lab_id).address}` : s.address)}</dd></div>
            <div><dt>Contact</dt><dd>+91 ${b.phone}</dd></div>
            ${b.notes ? html`<div><dt>Notes</dt><dd>${b.notes}</dd></div>` : ''}
            ${b.prescription_path ? html`<div><dt>Prescription</dt><dd><button class="link-btn" data-rx>View prescription</button></dd></div>` : ''}
          </dl>
        </section>
      </div>

      <aside class="stack sticky-side">
        ${b.status === 'completed' && reviewButtons(s, { labId: b.lab_id }) ? html`<section class="card card-pad review-card" id="review-card">
          <h2 class="side-title">How was your visit?</h2>
          <p class="small muted" style="margin-top:0">A quick Google review helps other families in ${labsOf(s).map((l) => l.name).join(' and ')} find a lab they can trust.</p>
          <div class="review-row">${reviewButtons(s, { labId: b.lab_id, cls: 'btn btn-primary btn-block' })}</div>
        </section>` : ''}
        <section class="card card-pad">
          <h2 class="side-title">Tests</h2>
          ${rxOnly(b) ? html`<p class="notice small" style="margin:0 0 12px">${icon('file')} You booked with your prescription. We’ll call you on +91 ${b.phone} to confirm the tests and the price before the visit.</p>` : ''}
          <ul class="price-lines">${b.items.map((l) => html`<li><span>${l.name}</span><span class="num">${Number(l.final) < Number(l.price) ? html`<span class="strike muted small">${money(l.price)}</span> ` : ''}${money(l.final)}</span></li>`)}</ul>
          <div class="summary">
            <div class="summary-line"><span>Tests</span><span class="num">${money(b.subtotal)}</span></div>
            ${Number(b.offer_discount) ? html`<div class="summary-line discount"><span>Offer discount</span><span class="num">−${money(b.offer_discount)}</span></div>` : ''}
            ${Number(b.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon ${b.coupon_code || ''}</span><span class="num">−${money(b.coupon_discount)}</span></div>` : ''}
            ${home ? html`<div class="summary-line"><span>Home collection</span><span>${Number(b.home_charge) ? money(b.home_charge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
            <div class="summary-line total"><span>${!inv ? 'To pay at visit' : 'Total'}</span><span class="num">${money(inv ? inv.total : b.total)}</span></div>
            ${inv && paidOf(inv) > 0 && dueOf(inv) > 0 ? html`<div class="summary-line"><span>Paid</span><span class="num">${money(paidOf(inv))}</span></div>
              <div class="summary-line due"><span>Balance · pay when you collect the report</span><span class="num">${money(dueOf(inv))}</span></div>` : ''}
          </div>
          ${inv ? html`<button class="invoice-row" data-invoice>
              <span>${icon('file')} <b translate="no">${inv.invoice_no}</b></span>
              ${payBadge(inv, true)}</button>` : ''}
        </section>
        <section class="card card-pad stack">
          ${b.items.length > unavailable.length ? html`<button class="btn btn-primary btn-block" data-again>${icon('plus')} Book these tests again</button>` : ''}
          <a class="btn btn-wa btn-block" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, about my booking ${b.booking_no} (${b.patient_name}, ${fmtDate(b.slot_date)}).`)}" target="_blank" rel="noopener">${icon('whatsapp')} Ask about this booking</a>
          ${canCancel ? html`<button class="btn btn-ghost btn-block danger-text" data-cancel>Cancel booking</button>` : ''}
        </section>
      </aside>
    </div>`, ''));

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-report]')) {
      const btn = t.closest('[data-report]');
      const w = window.open('', '_blank'); // open now, so pop-up blockers allow it
      busy(btn, true, 'Opening…');
      try {
        const url = await api.reportUrl(b);
        if (w) { w.opener = null; w.location = url; } else location.href = url;
      } catch (ex) { w?.close(); toast(ex.message, 'error'); }
      busy(btn, false);
    }
    if (t.closest('[data-rx]')) {
      const rb = t.closest('[data-rx]'); const w = window.open('', '_blank');
      busy(rb, true, 'Opening…');
      try { const url = await api.prescriptionUrl(b.prescription_path); if (w) { w.opener = null; w.location = url; } else location.href = url; } catch (ex) { w?.close(); toast(ex.message, 'error'); }
      busy(rb, false);
    }
    if (t.closest('[data-invoice]')) invoiceModal(inv);
    if (t.closest('[data-again]')) {
      b.items.forEach((l) => itemById(l.id) && addToCart(l.id));
      toast(unavailable.length ? `${unavailable.length} test${unavailable.length > 1 ? 's are' : ' is'} no longer offered and was skipped` : 'Added to cart');
      go('#/cart');
    }
    if (t.closest('[data-cancel]')) {
      if (!(await confirmBox(`Cancel booking ${b.booking_no}? The ${b.slot_time} slot will be released.`, { okText: 'Cancel booking', danger: true }))) return;
      const cb = t.closest('[data-cancel]'); busy(cb, true, 'Cancelling…');
      try { await api.cancelBooking(b.id); toast('Booking cancelled'); go(`#/account/booking/${b.id}`); }
      catch (ex) { busy(cb, false); toast(ex.message, 'error'); }
    }
  });
}

function invoiceModal(inv) {
  modal(html`<h2>Invoice <span translate="no">${inv.invoice_no}</span></h2>
    <p class="muted small">${fmtDate(inv.created_at)} · Booking ${inv.booking_no} · ${inv.patient_name}</p>
    <ul class="price-lines">${inv.items.map((l) => html`<li><span>${l.name}</span><span class="num">${money(l.final)}</span></li>`)}</ul>
    <div class="summary">
      <div class="summary-line"><span>Tests</span><span class="num">${money(inv.subtotal)}</span></div>
      ${Number(inv.offer_discount) ? html`<div class="summary-line discount"><span>Offer discount</span><span class="num">−${money(inv.offer_discount)}</span></div>` : ''}
      ${Number(inv.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon</span><span class="num">−${money(inv.coupon_discount)}</span></div>` : ''}
      ${Number(inv.extra_discount) ? html`<div class="summary-line discount"><span>Extra discount${inv.discount_note ? ` (${inv.discount_note})` : ''}</span><span class="num">−${money(inv.extra_discount)}</span></div>` : ''}
      ${Number(inv.home_charge) ? html`<div class="summary-line"><span>Home collection</span><span class="num">${money(inv.home_charge)}</span></div>` : ''}
      <div class="summary-line total"><span>Total</span><span class="num">${money(inv.total)}</span></div>
      ${paidOf(inv) > 0 && dueOf(inv) > 0 ? html`<div class="summary-line due"><span>Balance due</span><span class="num">${money(dueOf(inv))}</span></div>` : ''}
    </div>
    ${paymentRows(inv)}
    <p class="small muted">${inv.payment_status === 'paid' ? `${payLine(inv)}. Thank you!` : paidOf(inv) > 0 ? `Balance of ${money(dueOf(inv))} is payable when you collect the report.` : 'Not paid yet — pay at your visit.'} Diagnostic services are exempt from GST.</p>
    <div class="row-end"><a class="btn btn-primary" href="#/invoice/${inv.id}">${icon('printer')} Open / save as PDF</a></div>`);
}

// ---------------------------------------------------------------------
// Family members
// ---------------------------------------------------------------------
async function familyView(root, shell) {
  setTitle('Family members');
  const fam = await api.listFamily();
  render(root, shell(html`
    <div class="row-between list-head"><p class="muted" style="margin:0">Book tests for your family without typing their details every time.</p>
      <button class="btn btn-primary btn-sm" data-add>${icon('plus')} Add member</button></div>
    ${fam.length ? html`<ul class="family-grid">${fam.map((f) => html`<li class="card family-card">
        <span class="avatar avatar-lg">${f.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
        <div class="family-info"><b>${f.name}</b><span>${[f.relation, f.age != null && f.age !== '' ? `${f.age} yrs` : '', GENDER[f.gender]].filter(Boolean).join(' · ')}</span></div>
        <div class="family-actions">
          <button class="icon-btn" data-edit="${f.id}" aria-label="Edit ${f.name}">${icon('edit')}</button>
          <button class="icon-btn" data-del="${f.id}" aria-label="Remove ${f.name}">${icon('trash')}</button>
        </div></li>`)}</ul>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('users')}</div><h2>No family members yet</h2>
        <p>Add parents, children or anyone you book tests for.</p><div class="row-center"><button class="btn btn-primary" data-add>Add a family member</button></div></div>`}`, 'family'));

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-add]')) memberForm();
    const ed = t.closest('[data-edit]'); if (ed) memberForm(fam.find((f) => f.id === ed.dataset.edit));
    const del = t.closest('[data-del]');
    if (del) {
      const f = fam.find((x) => x.id === del.dataset.del);
      if (!(await confirmBox(`Remove ${f.name} from your family members? Past bookings stay as they are.`, { okText: 'Remove', danger: true }))) return;
      const card = del.closest('.family-card'); card?.classList.add('is-saving'); card?.setAttribute('aria-busy', 'true');
      try {
        await api.deleteFamily(f.id); toast(`${f.name} removed`);
        fam.splice(fam.indexOf(f), 1);
        const grid = root.querySelector('.family-grid');
        if (!fam.length || !grid) { go('#/account/family'); return; } // the last one: show the empty state
        // the others close the gap instead of the page reloading
        flipList(grid, '.family-card', (el) => el.querySelector('[data-del]')?.dataset.del, () => del.closest('.family-card').remove());
        grid.querySelector('[data-del]')?.focus();
      } catch (ex) { card?.classList.remove('is-saving'); card?.removeAttribute('aria-busy'); toast(ex.message, 'error'); }
    }
  });
}

function memberForm(f = null) {
  const m = modal(html`<h2>${f ? 'Edit family member' : 'Add family member'}</h2>
    <form id="member-form" novalidate>
      <div class="form-error" role="alert" hidden></div>
      <div class="field"><label for="m-name">Full name</label><input id="m-name" name="name" required autocomplete="off" value="${f?.name || ''}" placeholder="e.g. Alakhya Sarkar…"></div>
      <div class="field-row three">
        <div class="field"><label for="m-rel">Relation</label><select id="m-rel" name="relation">${RELATIONS.map((r) => html`<option ${f?.relation === r ? 'selected' : ''}>${r}</option>`)}</select></div>
        <div class="field"><label for="m-age">Age</label><input id="m-age" name="age" type="number" inputmode="numeric" min="0" max="120" value="${f?.age ?? ''}" placeholder="Years…"></div>
        <div class="field"><label for="m-gender">Gender</label><select id="m-gender" name="gender">
          <option value="" ${!f?.gender ? 'selected' : ''}>Select…</option>${Object.entries(GENDER).map(([k, v]) => html`<option value="${k}" ${f?.gender === k ? 'selected' : ''}>${v}</option>`)}</select></div>
      </div>
      <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${f ? 'Save' : 'Add member'}</button></div>
    </form>`);
  const form = m.el.querySelector('#member-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(form); const err = form.querySelector('.form-error');
    const bad = (msg, n) => { err.textContent = msg; err.hidden = false; form.elements[n]?.setAttribute('aria-invalid', 'true'); form.elements[n]?.focus(); };
    if (d.name.length < 2) return bad('Please enter the full name.', 'name');
    if (d.age !== null && !(d.age >= 0 && d.age <= 120)) return bad('Please enter a valid age.', 'age');
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try {
      await api.saveFamily({ ...(f ? { id: f.id } : {}), name: d.name, relation: d.relation, age: d.age, gender: d.gender });
      m.close(); toast(f ? 'Saved' : `${d.name} added`); go('#/account/family');
    } catch (ex) { busy(btn, false); bad(ex.message); }
  });
}

// The switch for this phone, by what the browser allows
async function phoneSwitch(box) {
  const state = await pushState().catch(() => 'unsupported');
  if (!box.isConnected) return;
  if (state === 'install') return render(box, html`<p class="small">On iPhone, notifications work from the app on your home screen: tap ${icon('share')} <b>Share</b> in Safari, choose <b>Add to Home Screen</b>, then open it and come back here.</p>`);
  if (state === 'unsupported') return render(box, html`<p class="muted small">This browser can’t show notifications. Try Chrome on Android, or the app on your iPhone’s home screen.</p>`);
  if (state === 'denied') return render(box, html`<p class="notice notice-warn small">Notifications are blocked for this site. Allow them in your browser’s site settings, then open this page again.</p>`);
  render(box, html`<div class="notify-row notify-phone"><span id="nt-this"><b>This phone</b><span class="sub">${state === 'on' ? 'On' : 'Off'}</span></span>
    <label class="switch"><input type="checkbox" id="nt-push" aria-labelledby="nt-this" ${state === 'on' ? 'checked' : ''}><span></span></label></div>`);
  $('#nt-push', box).addEventListener('change', async (e) => {
    saving(e.target, e.target.checked ? 'Turning on…' : 'Turning off…');
    try {
      if (e.target.checked) { await turnOn(); toast('Notifications are on for this phone'); } else { await turnOff(); toast('Notifications are off for this phone'); }
    } catch (ex) { toast(ex.message); }
    phoneSwitch(box);
  });
}

// ---------------------------------------------------------------------
// Profile + password
// ---------------------------------------------------------------------
async function profileView(root, shell) {
  setTitle('Profile');
  const p = store.profile;
  const s = store.settings;
  render(root, shell(html`<div class="profile-grid">
    <form class="card card-pad" id="profile-form" novalidate>
      <h2 class="side-title">Your details</h2>
      <div class="form-error" role="alert" hidden></div>
      <div class="field"><label for="p-name">Full name</label><input id="p-name" name="name" autocomplete="name" required value="${p.name}"></div>
      <div class="field"><label for="p-phone">Mobile number</label>
        <div class="phone-input is-readonly"><span>+91</span><input id="p-phone" value="${p.phone}" readonly aria-describedby="p-phone-hint"></div>
        <span class="hint" id="p-phone-hint">Your login ID. To change it, <a href="${waLink(s.whatsapp, `Hello, I want to change the mobile number on my account (+91 ${p.phone}).`)}" target="_blank" rel="noopener">message the lab</a>.</span></div>
      <div class="field-row">
        <div class="field"><label for="p-gender">Gender</label><select id="p-gender" name="gender">
          <option value="" ${!p.gender ? 'selected' : ''}>Select…</option>${Object.entries(GENDER).map(([k, v]) => html`<option value="${k}" ${p.gender === k ? 'selected' : ''}>${v}</option>`)}</select></div>
        <div class="field"><label for="p-dob">Date of birth</label><input id="p-dob" name="dob" type="date" max="${todayISO()}" value="${p.dob || ''}"></div>
      </div>
      <div class="field"><label for="p-email">Email <span class="muted small">(optional)</span></label><input id="p-email" name="email" type="email" autocomplete="email" spellcheck="false" value="${p.email || ''}" placeholder="you@example.com"></div>
      <div class="field"><label for="p-addr">Home address</label><textarea id="p-addr" name="address" rows="3" autocomplete="street-address" placeholder="House / flat, street, area, landmark, PIN…">${p.address || ''}</textarea>
        <span class="hint">Used for home sample collection.</span></div>
      <button class="btn btn-primary" type="submit">Save changes</button>
    </form>

    <div class="stack">
      <form class="card card-pad" id="pass-form" novalidate>
        <h2 class="side-title">Change password</h2>
        <div class="form-error" role="alert" hidden></div>
        <input type="text" name="username" autocomplete="username" value="${p.phone}" hidden>
        <div class="field"><label for="pw-cur">Current password</label><input id="pw-cur" name="current" type="password" autocomplete="current-password" required></div>
        <div class="field"><label for="pw-new">New password</label><input id="pw-new" name="next" type="password" autocomplete="new-password" required minlength="8" placeholder="At least 8 characters…"></div>
        <button class="btn btn-outline" type="submit">Update password</button>
      </form>
      <section class="card card-pad" id="notify-card" aria-labelledby="nt-h"><h2 class="side-title" id="nt-h">Notifications</h2>
        <div id="nt-phone" aria-live="polite"><p class="muted small">Checking this phone…</p></div>
        <div class="notify-kinds" role="group" aria-labelledby="nt-what">
          <p class="notify-what" id="nt-what">What to send</p>
          ${(KINDS[p.role] || KINDS.customer).map(([k, t]) => html`<div class="notify-row"><span id="nk-${k}">${t}</span>
            <label class="switch"><input type="checkbox" data-kind="${k}" aria-labelledby="nk-${k}" ${kindOn(p.notify_prefs, k) ? 'checked' : ''}><span></span></label></div>`)}
          <p class="hint">For every phone you turn notifications on for.${p.role === 'customer' || !KINDS[p.role] ? ' Messages never show test names or results on the lock screen.' : ''}</p>
        </div>
      </section>
      <div class="card card-pad"><h2 class="side-title">Your data</h2>
        <p class="muted small">Download it, correct it, withdraw your consent or delete your account.</p>
        <a class="btn btn-ghost btn-block" href="#/grievance">Manage my data</a></div>
      <div class="card card-pad"><h2 class="side-title">Signed in</h2>
        <p class="muted small" style="margin:0 0 14px">as ${p.name} · +91 ${p.phone}</p>
        <button class="btn btn-ghost btn-block danger-text" data-logout>${icon('logout')} Log out</button></div>
    </div>
  </div>`, 'profile'));

  phoneSwitch($('#nt-phone', root));
  $('#notify-card', root).addEventListener('change', async (e) => {
    const k = e.target.dataset.kind;
    if (!k) return;
    const s = saving(e.target);
    try {
      store.profile = await api.setNotifyPrefs({ ...(store.profile.notify_prefs || {}), [k]: e.target.checked });
      s.ok(); toast(e.target.checked ? 'Turned on' : 'Turned off');
    } catch (ex) { s.fail(); e.target.checked = !e.target.checked; toast(ex.message); }
  });

  const showErr = (form, msg, n) => { const err = form.querySelector('.form-error'); err.textContent = msg; err.hidden = false; if (n) { form.elements[n]?.setAttribute('aria-invalid', 'true'); form.elements[n]?.focus(); } };
  root.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));

  $('#profile-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target; form.querySelector('.form-error').hidden = true;
    const d = formData(form);
    if (d.name.length < 2) return showErr(form, 'Please enter your full name.', 'name');
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return showErr(form, 'Please enter a valid email, or leave it empty.', 'email');
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try {
      store.profile = await api.updateProfile({ name: d.name, gender: d.gender, dob: d.dob, email: d.email, address: d.address });
      notify(); toast('Profile saved');
      go('#/account/profile'); // re-render with the saved details
    } catch (ex) { showErr(form, ex.message); }
    busy(btn, false);
  });

  $('#pass-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target; form.querySelector('.form-error').hidden = true;
    const d = formData(form);
    if (!d.current) return showErr(form, 'Please enter your current password.', 'current');
    if ((d.next || '').length < 8) return showErr(form, 'New password must be at least 8 characters.', 'next');
    if (d.next === d.current) return showErr(form, 'The new password is the same as the current one.', 'next');
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Updating…');
    try {
      try { await api.changePassword(d.next, d.current); } catch (ex) {
        throw /current password/i.test(ex.message) ? Object.assign(new Error('Current password is wrong.'), { field: 'current' }) : ex;
      }
      form.reset(); toast('Password updated');
    } catch (ex) { showErr(form, ex.message, ex.field); }
    busy(btn, false);
  });
}
