// Collector app: today's / tomorrow's home visits in route order, with call, WhatsApp, navigation and "mark collected".
import { html, render, $, money, todayISO, addDays, fmtDate, fmtDateTime, toast, busy, modal, waLink, statusBadge } from '../ui.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, isAdmin, itemById } from '../store.js';
import { setTitle } from '../nav.js';
import { needsFasting, testNames } from '../items.js';
import { GENDER } from '../people.js';
import { labById, labsOf, placeOf, mapsDirections, routeLinks, labPlace } from '../labs.js';
import { PAYMENT_MODES } from '../invoice.js';

const OPEN = ['pending', 'confirmed'];
const NOT_PAID = 'Not paid';

export default async function collectorPage(root) {
  setTitle('My route');
  const s = store.settings;
  const me = store.profile;
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const st = { day: today };
  let stops = [];

  const load = async () => { stops = await api.listMyStops(today, tomorrow); };
  await load();

  const lab = labById(s, me.lab_id) || labsOf(s)[0];
  const start = lab ? labPlace(lab) : ''; // the lab's exact pin when set

  render(root, html`<div class="container collector">
    <header class="collector-head">
      <div><h1>My route</h1><p class="muted">${me.name}${lab ? ` · ${lab.name}` : ''}</p></div>
      <div class="chips" role="group" aria-label="Day">
        <button type="button" class="chip" data-day="${today}">Today</button>
        <button type="button" class="chip" data-day="${tomorrow}">Tomorrow</button>
      </div>
    </header>
    <div id="cl-body"></div>
  </div>`);
  const body = $('#cl-body', root);

  const stopCard = (b, i) => {
    const open = OPEN.includes(b.status);
    const fasting = b.items.some((l) => needsFasting(itemById(l.id)));
    const first = b.patient_name.split(' ')[0];
    const onWay = waLink(b.phone, `Hello ${b.patient_name}, I’m ${me.name.split(' ')[0]} from ${s.lab_name}. I’m on my way to collect your sample for booking ${b.booking_no}.${fasting ? ' Please don’t eat anything until I arrive (water is fine).' : ''}`);
    return html`<li class="card visit ${open ? '' : 'visit-done'}" data-visit="${b.id}">
      <div class="visit-top">
        <span class="stop-no num" aria-hidden="true">${open ? i + 1 : icon('check')}</span>
        <div class="visit-who"><b>${b.patient_name}</b>
          <span class="muted small">${b.patient_age != null ? `${b.patient_age} yrs` : ''}${GENDER[b.patient_gender] ? ` · ${GENDER[b.patient_gender]}` : ''} · <span translate="no">${b.booking_no}</span></span></div>
        <span class="visit-time">${b.slot_time || ''}</span>
      </div>
      <p class="visit-addr">${icon('pin')} <span>${b.address}${b.lat != null ? html` <span class="mini-tag">exact location</span>` : ''}</span></p>
      <ul class="visit-tests">${testNames(b, { staff: true }).map((n) => html`<li>${n}</li>`)}</ul>
      ${fasting ? html`<p class="notice notice-warn small visit-note">${icon('drop')} Fasting test: check the patient hasn’t eaten for 8–12 hours.</p>` : ''}
      ${b.notes ? html`<p class="small visit-note"><b>Note:</b> ${b.notes}</p>` : ''}
      ${open ? html`
        <div class="visit-due"><span>To collect</span><b class="num">${money(b.total)}</b></div>
        <div class="visit-actions">
          <a class="btn btn-outline" href="tel:+91${b.phone}" aria-label="Call ${b.patient_name}">${icon('phone')} Call</a>
          <a class="btn btn-wa" href="${onWay}" target="_blank" rel="noopener" aria-label="On my way – tell ${first} on WhatsApp">${icon('whatsapp')} On my way</a>
          <a class="btn btn-outline" href="${mapsDirections(placeOf(b))}" target="_blank" rel="noopener">${icon('pin')} Navigate</a>
        </div>
        <button class="btn btn-primary btn-block" data-collect="${b.id}">${icon('check')} Sample collected</button>`
      : html`<p class="small visit-done-line">${statusBadge(b.status)} ${b.collected_at ? `at ${fmtDateTime(b.collected_at)}` : ''}${b.amount_collected != null ? html` · <b>${money(b.amount_collected)}</b>` : ''}${b.collected_mode ? ` (${b.collected_mode})` : ''}</p>`}
    </li>`;
  };

  const draw = () => {
    root.querySelectorAll('[data-day]').forEach((b) => { b.classList.toggle('active', b.dataset.day === st.day); b.setAttribute('aria-pressed', String(b.dataset.day === st.day)); });
    const day = stops.filter((b) => b.slot_date === st.day && b.status !== 'cancelled');
    const open = day.filter((b) => OPEN.includes(b.status));
    const done = day.filter((b) => !OPEN.includes(b.status));
    const cash = done.reduce((sum, b) => sum + (b.collected_mode && b.collected_mode !== NOT_PAID ? Number(b.amount_collected || 0) : 0), 0);
    const links = open.length ? routeLinks(start, open.map(placeOf)) : [];
    const label = st.day === today ? 'today' : `for ${fmtDate(st.day, { weekday: 'long', day: 'numeric', month: 'short' })}`;
    render(body, html`
      <div class="collector-stats">
        <div class="stat-tile"><b class="num">${open.length}</b><span>To visit</span></div>
        <div class="stat-tile"><b class="num">${done.length}</b><span>Done</span></div>
        <div class="stat-tile"><b class="num">${money(cash)}</b><span>Collected</span></div>
      </div>
      ${links.length ? html`<div class="route-links">${links.map((l) => html`<a class="btn btn-primary btn-block" href="${l.url}" target="_blank" rel="noopener">${icon('pin')} ${links.length > 1 ? `Open route: stops ${l.from}–${l.to}` : 'Open full route in Google Maps'}</a>`)}
        <p class="small muted">Starts from ${lab?.name || 'the lab'} and visits the stops in this order.</p></div>` : ''}
      ${day.length ? html`<ol class="visit-list" aria-label="Visits ${label}">${open.map(stopCard)}${done.map((b) => stopCard(b, 0))}</ol>`
        : html`<div class="empty card card-pad"><h2>No visits ${label}</h2><p>${isAdmin() ? html`This page shows a collector’s own visits. Assign visits on the <a href="#/admin/routes">Routes</a> page.` : 'The lab will add your home visits here. Pull down or reopen this page to refresh.'}</p></div>`}`);
  };
  draw();

  const collectDialog = (b) => {
    const modes = [...PAYMENT_MODES.filter((m) => ['Cash', 'UPI', 'Card'].includes(m)), NOT_PAID];
    const m = modal(html`<h2>Sample collected</h2>
      <p><b>${b.patient_name}</b> · <span translate="no">${b.booking_no}</span></p>
      <form id="collect-form" novalidate>
        <fieldset class="field"><legend class="label">Payment</legend>
          <div class="chips" role="radiogroup" aria-label="Payment">${modes.map((x, i) => html`<label class="chip pay-chip"><input type="radio" name="mode" value="${x}" ${i === 0 ? 'checked' : ''} class="sr-only">${x}</label>`)}</div></fieldset>
        <div class="field" id="amt-field"><label for="cl-amount">Amount received (₹)</label>
          <input id="cl-amount" name="amount" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(Number(b.total) || 0)}"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Save</button></div>
      </form>`);
    const form = m.el.querySelector('#collect-form');
    const sync = () => {
      const mode = form.elements.mode.value;
      form.querySelectorAll('.pay-chip').forEach((c) => c.classList.toggle('active', c.querySelector('input').checked));
      m.el.querySelector('#amt-field').hidden = mode === NOT_PAID;
    };
    sync();
    form.addEventListener('change', sync);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = form.elements.mode.value;
      const amount = mode === NOT_PAID ? null : form.elements.amount.value;
      if (amount !== null && (amount === '' || Number(amount) < 0)) { toast('Enter the amount received', 'error'); form.elements.amount.focus(); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        await api.markCollected(b.id, { amount: amount === null ? null : Math.round(Number(amount)), mode });
        m.close(); toast('Marked collected'); await load(); draw();
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  };

  root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-day]'); if (d) { st.day = d.dataset.day; draw(); return; }
    const c = e.target.closest('[data-collect]'); if (c) collectDialog(stops.find((b) => b.id === c.dataset.collect));
  });
}
