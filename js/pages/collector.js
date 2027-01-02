// Phlebotomist app, built for one hand on a phone between houses.
//   Visits: the day's stops in route order, the next one marked, what to carry in the bag, the cash in
//   hand, and the next days; each stop has call, "on my way" on WhatsApp, navigation, "sample collected"
//   and "tell the lab" for a visit that can't go ahead.
//   Earnings: the month's samples with the fee the lab set for each, what's been paid, what's still due.
// They see nothing else of the lab's (my_visits() and my_earnings() give only these fields).
//   #/collector              visits
//   #/collector?day=later    the next days
//   #/collector?tab=earnings&month=2026-12-01
import { html, render, $, money, todayISO, addDays, fmtDate, fmtDateTime, toast, busy, modal, waLink, statusBadge, reveal, phonesOf } from '../ui.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, isAdmin, itemById } from '../store.js';
import { setTitle } from '../nav.js';
import { needsFasting, testNames } from '../items.js';
import { GENDER } from '../people.js';
import { labById, labsOf, placeOf, mapsDirections, routeLinks, labPlace } from '../labs.js';
import { PAYMENT_MODES } from '../invoice.js';
import { needsFor } from '../inventory.js';
import { mountAppCard } from '../app-card.js';

const OPEN = ['pending', 'confirmed'];
const NOT_PAID = 'Not paid';
const AHEAD = 6; // days after today the "Later" list covers

// what goes in the bag, with the cap colour people know the tubes by (ISO 6710)
const BAG = {
  edta: ['EDTA tube', '#8b5cf6'], serum: ['Serum tube', '#eab308'], plain: ['Plain tube', '#dc2626'], citrate: ['Citrate tube', '#38bdf8'],
  fluoride: ['Fluoride tube', '#9ca3af'], heparin: ['Heparin tube', '#16a34a'], esr: ['ESR tube', '#111827'], culture: ['Culture bottle', ''],
  urine: ['Urine container', ''], urine24: ['24-hour urine container', ''], stool: ['Stool container', ''], sputum: ['Sputum container', ''],
  needle: ['Needles', ''], swab: ['Swabs', ''],
};
const BLOOD = ['edta', 'serum', 'plain', 'citrate', 'fluoride', 'heparin', 'esr', 'culture'];

/** One of each tube a visit's tests need, and a needle and swab when blood is drawn: summed over visits. */
export function bagFor(visits, catalog = itemById) {
  const n = new Map();
  for (const b of visits) {
    const keys = new Set();
    for (const l of b.items || []) needsFor(catalog(l.id) || l).forEach((k) => keys.add(k));
    if ([...keys].some((k) => BLOOD.includes(k))) { keys.add('needle'); keys.add('swab'); }
    keys.forEach((k) => n.set(k, (n.get(k) || 0) + 1));
  }
  return Object.keys(BAG).filter((k) => n.has(k)).map((k) => ({ key: k, name: BAG[k][0], color: BAG[k][1], qty: n.get(k) }));
}

const monthOf = (d) => `${d.slice(0, 7)}-01`;
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + n, 1)); return t.toISOString().slice(0, 10); };
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return `${m.slice(0, 8)}${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const cashOf = (list) => list.reduce((sum, b) => sum + (b.collected_mode && b.collected_mode !== NOT_PAID ? Number(b.amount_collected || 0) : 0), 0);
const clock = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export default async function collectorPage(root, ctx = {}) {
  const q = ctx.query || new URLSearchParams();
  setTitle('My visits');
  const s = store.settings;
  const me = store.profile;
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const st = {
    tab: q.get('tab') === 'earnings' ? 'earnings' : 'visits',
    day: q.get('day') === 'tomorrow' ? tomorrow : q.get('day') === 'later' ? 'later' : today,
    month: /^\d{4}-\d{2}-01$/.test(q.get('month') || '') ? q.get('month') : monthOf(today),
  };
  let stops = []; let loadedAt = null;

  const load = async () => { stops = await api.listMyStops(today, addDays(today, AHEAD)); loadedAt = new Date(); };
  await load();

  const lab = labById(s, me.lab_id) || labsOf(s)[0];
  const start = lab ? labPlace(lab) : ''; // the lab's exact pin when set
  const labPhone = s.whatsapp || phonesOf(s)[0] || '';
  const first = (me.name || '').split(' ')[0];

  render(root, html`<div class="container collector">
    <header class="collector-head">
      <div><h1>${me.name}</h1><p class="muted">Phlebotomist${lab ? ` · ${lab.name}` : ''}</p></div>
      <div class="segmented" role="tablist" aria-label="Section">
        <button role="tab" data-tab="visits">My visits</button><button role="tab" data-tab="earnings">My earnings</button></div>
    </header>
    <div class="app-slot" data-app-slot></div>
    <div id="cl-body"></div>
  </div>`);
  const body = $('#cl-body', root);
  mountAppCard($('[data-app-slot]', root), isAdmin() ? 'admin' : 'collector');

  const dayOf = (d) => stops.filter((b) => b.slot_date === d);
  const later = () => stops.filter((b) => b.slot_date > tomorrow);

  const visitCard = (b, i, { next = false } = {}) => {
    const open = OPEN.includes(b.status);
    const fasting = b.items.some((l) => needsFasting(itemById(l.id)));
    const who = b.patient_name.split(' ')[0];
    const onWay = waLink(b.phone, `Hello ${b.patient_name}, I’m ${first} from ${s.lab_name}. I’m on my way to collect your sample for booking ${b.booking_no}.${fasting ? ' Please don’t eat anything until I arrive (water is fine).' : ''}`);
    const tellLab = labPhone && waLink(labPhone, `${b.booking_no} · ${b.patient_name}: I couldn’t collect the sample. Reason: `);
    const facts = [b.patient_age != null ? `${b.patient_age} yrs` : '', GENDER[b.patient_gender] || ''].filter(Boolean).join(' · ');
    return html`<li class="card visit ${open ? '' : 'visit-done'} ${next ? 'visit-next' : ''}" data-visit="${b.id}">
      ${next ? html`<p class="visit-flag">${icon('pin')} Up next</p>` : ''}
      <div class="visit-top">
        <span class="stop-no num" aria-hidden="true">${open ? i + 1 : icon('check')}</span>
        <div class="visit-who"><b>${b.patient_name}</b>
          <span class="muted small">${facts ? `${facts} · ` : ''}<span translate="no">${b.booking_no}</span></span></div>
        <span class="visit-time">${b.slot_time || 'Any time'}</span>
      </div>
      <p class="visit-addr">${icon('pin')} <span>${b.address}${b.lat != null ? html` <span class="mini-tag">exact location</span>` : ''}</span></p>
      <p class="visit-tests">${testNames(b, { staff: true }).join(' · ')}</p>
      ${open && fasting ? html`<p class="notice notice-warn small visit-note">${icon('drop')} Fasting test: check the patient hasn’t eaten for 8–12 hours.</p>` : ''}
      ${b.notes ? html`<p class="small visit-note"><b>Note:</b> ${b.notes}</p>` : ''}
      ${open ? html`
        <div class="visit-actions">
          <a class="btn btn-outline" href="tel:+91${b.phone}" aria-label="Call ${b.patient_name}">${icon('phone')} Call</a>
          <a class="btn btn-wa" href="${onWay}" target="_blank" rel="noopener" aria-label="On my way – tell ${who} on WhatsApp">${icon('whatsapp')} On my way</a>
          <a class="btn btn-outline" href="${mapsDirections(placeOf(b))}" target="_blank" rel="noopener" aria-label="Navigate to ${who}’s address">${icon('pin')} Navigate</a>
        </div>
        <div class="visit-collect">
          <div class="visit-due"><span>To collect</span><b class="num">${money(b.total)}</b></div>
          <button class="btn btn-primary" data-collect="${b.id}">${icon('check')} Sample collected</button>
        </div>
        ${tellLab ? html`<a class="visit-problem small" href="${tellLab}" target="_blank" rel="noopener">Can’t collect? Tell the lab on WhatsApp</a>` : ''}`
      : html`<p class="small visit-done-line">${statusBadge(b.status)} ${b.collected_at ? `at ${fmtDateTime(b.collected_at)}` : ''}${b.amount_collected != null ? html` · <b>${money(b.amount_collected)}</b>` : ''}${b.collected_mode ? ` (${b.collected_mode})` : ''}</p>`}
    </li>`;
  };

  const bagCard = (open) => {
    const bag = bagFor(open);
    if (!bag.length) return '';
    return html`<section class="card card-pad bag" aria-labelledby="cl-bag-h">
      <h2 class="side-title" id="cl-bag-h">In your bag</h2>
      <ul class="bag-list" id="cl-bag">${bag.map((x) => html`<li><span class="cap" style="${x.color ? `background:${x.color}` : ''}" data-plain="${x.color ? 'no' : 'yes'}" aria-hidden="true"></span><span>${x.name}</span><b class="num">×${x.qty}</b></li>`)}</ul>
      <p class="muted small">One set per visit still to do, from the tests booked. Carry a spare of each.</p>
    </section>`;
  };

  const monthLine = html`<a class="card card-pad month-line" href="#/collector?tab=earnings" data-tab="earnings" id="cl-month-line"><span class="muted small">This month</span><span id="cl-month-sum">Samples and fees</span>${icon('chevron')}</a>`;

  const drawDay = () => {
    const day = dayOf(st.day);
    const open = day.filter((b) => OPEN.includes(b.status));
    const done = day.filter((b) => !OPEN.includes(b.status));
    const links = open.length ? routeLinks(start, open.map(placeOf)) : [];
    const label = st.day === today ? 'today' : `for ${fmtDate(st.day, { weekday: 'long', day: 'numeric', month: 'short' })}`;
    const cash = cashOf(done);
    return html`
      <div class="cl-sum card" aria-live="polite" id="cl-sum">
        <div><b class="num">${open.length}</b><span>to visit</span></div>
        <div><b class="num">${done.length}</b><span>done</span></div>
        <div><b class="num">${money(cash)}</b><span>cash in hand</span></div>
      </div>
      ${cash ? html`<p class="small muted cl-hand">Hand ${money(cash)} to the lab when you drop the samples.</p>` : ''}
      ${links.length ? html`<div class="route-links">${links.map((l) => html`<a class="btn btn-primary btn-block" href="${l.url}" target="_blank" rel="noopener">${icon('pin')} ${links.length > 1 ? `Open route: stops ${l.from}–${l.to}` : 'Open full route in Google Maps'}</a>`)}
        <p class="small muted">Starts from ${lab?.name || 'the lab'} and visits the stops in this order.</p></div>` : ''}
      ${day.length ? html`
        ${bagCard(open)}
        ${open.length ? html`<ol class="visit-list" aria-label="Visits ${label}">${open.map((b, i) => visitCard(b, i, { next: i === 0 && st.day === today }))}</ol>` : html`<div class="empty card card-pad"><div class="empty-icon">${icon('check')}</div><h2>All done ${label}</h2><p>Every visit is collected. Take the samples${cash ? ' and the cash' : ''} to ${lab?.name || 'the lab'}.</p></div>`}
        ${done.length ? html`<details class="done-group" ${open.length ? '' : 'open'}><summary><h2 class="section-sub">Done · ${done.length}</h2></summary>
          <ol class="visit-list">${done.map((b) => visitCard(b, 0))}</ol></details>` : ''}`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('calendar')}</div><h2>No visits ${label}</h2><p>${isAdmin() ? html`This page shows a phlebotomist’s own visits. Give visits to them when you confirm a booking, or on <a href="#/admin/routes">Home visits</a>.` : 'The lab adds your visits here, and you get a message on this phone when it does.'}</p></div>`}`;
  };

  const drawLater = () => {
    const list = later();
    if (!list.length) return html`<div class="empty card card-pad"><div class="empty-icon">${icon('calendar')}</div><h2>Nothing booked after tomorrow yet</h2><p>Visits the lab gives you for the next ${AHEAD - 1} days show here.</p></div>`;
    const days = [...new Set(list.map((b) => b.slot_date))];
    return days.map((d) => { const l = list.filter((b) => b.slot_date === d); return html`<section class="later-day">
      <h2 class="section-sub">${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' })} · ${l.length} visit${l.length === 1 ? '' : 's'}</h2>
      <ul class="later-list">${l.map((b) => html`<li data-visit="${b.id}"><span class="visit-time">${b.slot_time || 'Any time'}</span>
        <span class="later-who"><b>${b.patient_name}</b><span class="muted small">${b.address}</span></span>
        <a class="icon-btn" href="tel:+91${b.phone}" aria-label="Call ${b.patient_name}">${icon('phone')}</a></li>`)}</ul></section>`; });
  };

  const drawVisits = () => {
    const n = (d) => (d === 'later' ? later() : dayOf(d)).filter((b) => OPEN.includes(b.status)).length;
    render(body, html`
      <div class="segmented cl-days" role="tablist" aria-label="Day" id="cl-days">
        ${[[today, 'Today'], [tomorrow, 'Tomorrow'], ['later', 'Later']].map(([k, t]) => html`<button role="tab" data-day="${k}" aria-selected="${st.day === k}">${t}${n(k) ? html`<span class="chip-count"> ${n(k)}</span>` : ''}</button>`)}
      </div>
      <p class="cl-updated">Updated ${clock(loadedAt)} · <button class="btn btn-ghost btn-sm cl-refresh" data-refresh>Refresh</button></p>
      ${st.day === 'later' ? drawLater() : drawDay()}
      ${isAdmin() ? '' : monthLine}`);
    if (!isAdmin()) fillMonthLine();
  };

  // the month so far, under the visits: a reason to open Earnings
  let monthSum = null;
  const fillMonthLine = async () => {
    try {
      if (!monthSum) {
        const e = await api.myEarnings(monthOf(today), lastDay(monthOf(today)));
        const earned = e.samples.reduce((a, x) => a + Number(x.fee || 0), 0);
        const paid = e.payouts.reduce((a, x) => a + Number(x.amount || 0), 0);
        monthSum = `${e.samples.length} sample${e.samples.length === 1 ? '' : 's'} · ${money(earned)} earned${earned > paid ? ` · ${money(earned - paid)} to get` : ''}`;
      }
      const el = $('#cl-month-sum', root); if (el) el.textContent = monthSum;
    } catch { /* the line keeps its plain label */ }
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
    const cash = cashOf(e.samples);
    const due = Math.max(0, earned - paid);
    const label = fmtDate(from, { month: 'long', year: 'numeric' });
    const home = e.samples.filter((x) => x.collection_type === 'home').length;
    render(body, html`
      <div class="month-nav card card-pad">
        <button class="icon-btn" data-month="-1" aria-label="Previous month">${icon('chevron')}</button>
        <h2 class="side-title" id="cl-month" aria-live="polite">${label}</h2>
        <button class="icon-btn" data-month="1" aria-label="Next month" ${st.month >= monthOf(today) ? 'disabled' : ''}>${icon('chevron')}</button>
      </div>
      <section class="card card-pad earn-head" id="cl-earn">
        <span class="muted small">Still to get from the lab</span>
        <b class="num earn-big">${money(due)}</b>
        ${earned && !due ? html`<span class="small ok">${icon('check')} Everything earned in ${fmtDate(from, { month: 'long' })} is paid</span>` : ''}
        <dl class="earn-facts">
          <div><dt>Samples</dt><dd class="num">${e.samples.length}${home ? html`<span class="muted small"> · ${home} home</span>` : ''}</dd></div>
          <div><dt>Earned</dt><dd class="num">${money(earned)}</dd></div>
          <div><dt>Paid to you</dt><dd class="num">${money(paid)}</dd></div>
        </dl>
      </section>
      ${unset ? html`<p class="small muted">${unset} sample${unset === 1 ? '' : 's'} without a fee yet: the lab adds it after the report.</p>` : ''}
      ${cash ? html`<p class="small muted">Money you collected from patients for the lab this month: <b class="num">${money(cash)}</b>.</p>` : ''}
      ${e.samples.length ? html`<h2 class="section-sub">Samples</h2><ul class="earn-list" id="cl-samples" aria-label="Samples in ${label}">${e.samples.map((x) => html`<li data-sample="${x.id}">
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
    root.querySelectorAll('.collector-head [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
    const p = new URLSearchParams();
    if (st.tab === 'earnings') { p.set('tab', 'earnings'); if (st.month !== monthOf(today)) p.set('month', st.month); }
    else if (st.day !== today) p.set('day', st.day === 'later' ? 'later' : 'tomorrow');
    history.replaceState(null, '', `#/collector${p.toString() ? `?${p}` : ''}`);
    if (st.tab === 'earnings') drawEarnings(); else drawVisits();
  };
  sync();

  const refresh = async (btn) => {
    if (btn) busy(btn, true, 'Updating…');
    try { await load(); monthSum = null; if (st.tab === 'visits') drawVisits(); }
    catch (ex) { if (btn) { busy(btn, false); toast(ex.message, 'error'); } }
  };
  // back on the page after a call or the map: fresh visits, in case the lab changed something
  const onShow = () => { if (document.visibilityState === 'visible' && root.isConnected && Date.now() - loadedAt > 60_000) refresh(); };
  document.addEventListener('visibilitychange', onShow);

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
    const syncForm = () => {
      const mode = form.elements.mode.value;
      form.querySelectorAll('.pay-chip').forEach((c) => c.classList.toggle('active', c.querySelector('input').checked));
      reveal(m.el.querySelector('#amt-field'), mode !== NOT_PAID);
    };
    syncForm();
    form.addEventListener('change', syncForm);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const mode = form.elements.mode.value;
      const amount = mode === NOT_PAID ? null : form.elements.amount.value;
      if (amount !== null && (amount === '' || Number(amount) < 0)) { toast('Enter the amount received', 'error'); form.elements.amount.focus(); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        await api.markCollected(b.id, { amount: amount === null ? null : Math.round(Number(amount)), mode });
        m.close(); toast('Marked collected'); await load(); monthSum = null; drawVisits();
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  };

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { e.preventDefault(); st.tab = t.dataset.tab; sync(); window.scrollTo({ top: 0 }); return; }
    const mo = e.target.closest('[data-month]'); if (mo) { st.month = shiftMonth(st.month, Number(mo.dataset.month)); sync(); return; }
    const d = e.target.closest('[data-day]'); if (d) { st.day = d.dataset.day; sync(); return; }
    const r = e.target.closest('[data-refresh]'); if (r) { refresh(r); return; }
    const c = e.target.closest('[data-collect]'); if (c) collectDialog(stops.find((b) => b.id === c.dataset.collect));
  });
  return () => document.removeEventListener('visibilitychange', onShow);
}
