// Phlebotomist app: today's / tomorrow's visits in route order, with call, WhatsApp, navigation and
// "sample collected"; and My earnings: the samples they took each month, the fee the lab set for each,
// what's been paid and what's still due. They see nothing else of the lab's.
//   #/collector              visits
//   #/collector?tab=earnings&month=2026-12-01
import { html, render, $, money, todayISO, addDays, fmtDate, fmtDateTime, toast, busy, modal, waLink, statusBadge, reveal } from '../ui.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, isAdmin, itemById } from '../store.js';
import { setTitle } from '../nav.js';
import { needsFasting, testNames } from '../items.js';
import { GENDER } from '../people.js';
import { labById, labsOf, placeOf, mapsDirections, routeLinks, labPlace } from '../labs.js';
import { PAYMENT_MODES } from '../invoice.js';
import { mountAppCard } from '../app-card.js';

const OPEN = ['pending', 'confirmed'];
const NOT_PAID = 'Not paid';

const monthOf = (d) => `${d.slice(0, 7)}-01`;
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + n, 1)); return t.toISOString().slice(0, 10); };
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return `${m.slice(0, 8)}${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };

export default async function collectorPage(root, ctx = {}) {
  const q = ctx.query || new URLSearchParams();
  setTitle('My visits');
  const s = store.settings;
  const me = store.profile;
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const st = { day: today, tab: q.get('tab') === 'earnings' ? 'earnings' : 'visits', month: /^\d{4}-\d{2}-01$/.test(q.get('month') || '') ? q.get('month') : monthOf(today) };
  let stops = [];

  const load = async () => { stops = await api.listMyStops(today, tomorrow); };
  await load();

  const lab = labById(s, me.lab_id) || labsOf(s)[0];
  const start = lab ? labPlace(lab) : ''; // the lab's exact pin when set

  render(root, html`<div class="container collector">
    <header class="collector-head">
      <div><h1>${me.name}</h1><p class="muted">Phlebotomist${lab ? ` · ${lab.name}` : ''}</p></div>
      <div class="segmented" role="tablist" aria-label="Section">
        <button role="tab" data-tab="visits">My visits</button><button role="tab" data-tab="earnings">My earnings</button></div>
    </header>
    <div class="chips" role="group" aria-label="Day" id="cl-days">
      <button type="button" class="chip" data-day="${today}">Today</button>
      <button type="button" class="chip" data-day="${tomorrow}">Tomorrow</button>
    </div>
    <div class="app-slot" data-app-slot></div>
    <div id="cl-body"></div>
  </div>`);
  const body = $('#cl-body', root);
  mountAppCard($('[data-app-slot]', root), isAdmin() ? 'admin' : 'collector');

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

  const drawEarnings = async () => {
    const from = st.month; const to = lastDay(st.month);
    render(body, html`<p class="muted small">Loading…</p>`);
    let e;
    try { e = await api.myEarnings(from, to); } catch (ex) { render(body, html`<p class="notice notice-warn">${ex.message}</p>`); return; }
    if (st.tab !== 'earnings') return;
    const earned = e.samples.reduce((s2, x) => s2 + Number(x.fee || 0), 0);
    const paid = e.payouts.reduce((s2, x) => s2 + Number(x.amount || 0), 0);
    const unset = e.samples.filter((x) => x.fee == null).length;
    const cash = e.samples.reduce((s2, x) => s2 + (x.collected_mode && x.collected_mode !== NOT_PAID ? Number(x.amount_collected || 0) : 0), 0);
    const label = fmtDate(from, { month: 'long', year: 'numeric' });
    render(body, html`
      <div class="month-nav card card-pad">
        <button class="icon-btn" data-month="-1" aria-label="Previous month">${icon('chevron')}</button>
        <h2 class="side-title" id="cl-month" aria-live="polite">${label}</h2>
        <button class="icon-btn" data-month="1" aria-label="Next month" ${st.month >= monthOf(today) ? 'disabled' : ''}>${icon('chevron')}</button>
      </div>
      <div class="collector-stats" id="cl-earn">
        <div class="stat-tile"><b class="num">${e.samples.length}</b><span>Samples</span></div>
        <div class="stat-tile"><b class="num">${money(earned)}</b><span>Earned</span></div>
        <div class="stat-tile"><b class="num">${money(paid)}</b><span>Paid to you</span></div>
        <div class="stat-tile"><b class="num">${money(Math.max(0, earned - paid))}</b><span>Still to get</span></div>
      </div>
      ${unset ? html`<p class="small muted">${unset} sample${unset === 1 ? '' : 's'} without a fee yet: the lab adds it after the report.</p>` : ''}
      ${cash ? html`<p class="small muted">Money you collected from patients this month: <b class="num">${money(cash)}</b>.</p>` : ''}
      ${e.samples.length ? html`<ul class="earn-list" id="cl-samples" aria-label="Samples in ${label}">${e.samples.map((x) => html`<li data-sample="${x.id}">
          <span class="earn-day">${fmtDate(x.slot_date, { day: 'numeric', month: 'short' })}</span>
          <span class="earn-who"><b>${x.patient}</b><span class="muted small"><span translate="no">${x.booking_no}</span> · ${x.collection_type === 'home' ? 'Home visit' : 'At the lab'}</span></span>
          <span class="num earn-fee">${x.fee == null ? html`<span class="muted small">Not set yet</span>` : money(x.fee)}</span></li>`)}</ul>`
        : html`<div class="empty card card-pad"><h2>No samples in ${label}</h2><p>Samples you mark as collected show here with your fee.</p></div>`}
      ${e.payouts.length ? html`<h2 class="section-sub">Payments from the lab</h2><ul class="earn-list" id="cl-payouts">${e.payouts.map((p) => html`<li>
          <span class="earn-day">${fmtDate(p.paid_on, { day: 'numeric', month: 'short' })}</span>
          <span class="earn-who">${p.mode || 'Paid'}<span class="muted small">For ${fmtDate(p.period_from, { day: 'numeric', month: 'short' })} – ${fmtDate(p.period_to, { day: 'numeric', month: 'short' })}</span></span>
          <span class="num earn-fee in">${money(p.amount)}</span></li>`)}</ul>` : ''}`);
  };

  const sync = () => {
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
    $('#cl-days', root).hidden = st.tab !== 'visits';
    const p = new URLSearchParams();
    if (st.tab === 'earnings') { p.set('tab', 'earnings'); if (st.month !== monthOf(today)) p.set('month', st.month); }
    history.replaceState(null, '', `#/collector${p.toString() ? `?${p}` : ''}`);
    if (st.tab === 'earnings') drawEarnings(); else draw();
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
        : html`<div class="empty card card-pad"><h2>No visits ${label}</h2><p>${isAdmin() ? html`This page shows a phlebotomist’s own visits. Give visits to them when you confirm a booking, or on <a href="#/admin/routes">Home visits</a>.` : 'The lab will add your visits here. Pull down or reopen this page to refresh.'}</p></div>`}`);
  };
  sync();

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
      reveal(m.el.querySelector('#amt-field'), mode !== NOT_PAID);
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
    const t = e.target.closest('[data-tab]'); if (t) { st.tab = t.dataset.tab; sync(); return; }
    const mo = e.target.closest('[data-month]'); if (mo) { st.month = shiftMonth(st.month, Number(mo.dataset.month)); sync(); return; }
    const d = e.target.closest('[data-day]'); if (d) { st.day = d.dataset.day; draw(); return; }
    const c = e.target.closest('[data-collect]'); if (c) collectDialog(stops.find((b) => b.id === c.dataset.collect));
  });
}
