// Admin → Money → Service fees, in three tabs.
//   #/admin/referrals              fees: samples each person drew or collected, earned / paid / due, Pay
//   #/admin/referrals?tab=report   referral report: who sends patients (a count; nobody is paid from it)
//   #/admin/referrals?tab=list     the people list (doctors, pharmacies, labs, phlebotomists)
// Fees are only for work done: ₹ per sample drawn (staff, phlebotomists) or collected (a pharmacy
// collection point). Never a % of the bill, never to a doctor or a lab.
import { html, render, $, money, fmtDate, toast, busy, formData, modal, confirmBox, todayISO, downloadCsv, validPhone, normalizePhone } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { shell, statTile } from './shared.js';
import { feesReport, workNote, FEE_KINDS } from '../../money.js';
import { loadMoney, profitStrip } from './money-shared.js';
import { PERIODS, periodRange, PAYMENT_MODES } from '../../invoice.js';
import { referralReport, KINDS } from '../../referrals.js';

const TABS = [['fees', 'Fees'], ['report', 'Referral report'], ['list', 'People']];
const NMC_NOTE = 'India’s NMC rules don’t allow doctors to take any fee for sending patients, so doctors are only counted, never paid.';
const FEE_NOTE = 'Fees are for work done: each sample a person drew, or a collection point collected. Never a share of the bill, and nothing for referring a patient.';
const kindName = (k) => (KINDS[k] || KINDS.doctor)[0];
const roleName = (r) => (r.type === 'staff' ? 'Staff' : r.person.kind === 'pharmacy' ? 'Collection point' : 'Phlebotomist');
const FEE_HINT = { pharmacy: 'For each sample collected at their shop. Keep a written agreement saying what they do (space, collecting, keeping samples cold).', phlebotomist: 'For each sample they draw.' };

// ---------------------------------------------------------------------
// Add / edit a referrer. Resolves to the saved referrer, or null.
// ---------------------------------------------------------------------
export function referrerForm(ref = {}) {
  return new Promise((resolve) => {
    let saved = null;
    const kind = ref.kind || 'doctor';
    const m = modal(html`<h2>${ref.id ? `Edit ${ref.name}` : 'Add a referrer'}</h2>
      <form id="referrer-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <fieldset class="field"><legend class="label">Type</legend>
          <div class="chips" role="radiogroup" aria-label="Type">${Object.entries(KINDS).map(([k, [one]]) => html`<label class="chip pay-chip ${k === kind ? 'active' : ''}"><input type="radio" class="sr-only" name="kind" value="${k}" ${k === kind ? 'checked' : ''}>${one}</label>`)}</div></fieldset>
        <div class="field"><label for="rr-name">Name</label><input id="rr-name" name="name" required autocomplete="off" value="${ref.name || ''}" placeholder="e.g. Dr. S. Mukherjee, Radha Rani Medical or Sourav Shil…"></div>
        <div class="field"><label for="rr-place">Clinic, shop or area <span class="muted small">(optional)</span></label><input id="rr-place" name="place" autocomplete="off" value="${ref.place || ''}" placeholder="Shown next to the name in the list…"></div>
        <div class="field"><label for="rr-phone">Phone <span class="muted small">(optional)</span></label><input id="rr-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" value="${ref.phone || ''}"></div>
        <p class="hint" id="rr-nmc" style="margin-top:-6px" ${kind === 'doctor' ? '' : 'hidden'}>${NMC_NOTE}</p>
        <p class="hint" id="rr-lab" style="margin-top:-6px" ${kind === 'lab' ? '' : 'hidden'}>Labs aren’t paid fees.</p>
        <div class="field" id="rr-fee-f" ${FEE_KINDS.includes(kind) ? '' : 'hidden'}><label for="rr-fee">Fee per sample (₹) <span class="muted small">(optional)</span></label>
          <input id="rr-fee" name="fee_per_sample" type="number" inputmode="numeric" min="0" step="1" value="${Number(ref.fee_per_sample) || ''}" placeholder="0">
          <p class="hint" id="rr-fee-hint">${FEE_HINT[kind] || ''}</p></div>
        <label class="check"><input type="checkbox" name="active" ${ref.active === false ? '' : 'checked'}> Show them in the “Referred by” list on bookings</label>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#referrer-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('change', (e) => {
      if (e.target.name !== 'kind') return;
      form.querySelectorAll('.pay-chip').forEach((c) => c.classList.toggle('active', c.querySelector('input').checked));
      form.querySelector('#rr-nmc').hidden = e.target.value !== 'doctor';
      form.querySelector('#rr-lab').hidden = e.target.value !== 'lab';
      form.querySelector('#rr-fee-f').hidden = !FEE_KINDS.includes(e.target.value);
      form.querySelector('#rr-fee-hint').textContent = FEE_HINT[e.target.value] || '';
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; const el = n && form.elements[n]; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
      if ((d.name || '').length < 2) return bad('Please enter the name.', 'name');
      if (d.phone && !validPhone(d.phone)) return bad('Please enter a valid 10-digit number, or leave it empty.', 'phone');
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        const fee = FEE_KINDS.includes(d.kind) ? Math.max(0, Number(d.fee_per_sample) || 0) : 0;
        saved = await api.saveReferrer({ ...(ref.id ? { id: ref.id } : {}), kind: d.kind, name: d.name, place: d.place, phone: d.phone ? normalizePhone(d.phone) : '', fee_per_sample: fee, active: d.active });
        toast(ref.id ? `${saved.name} updated` : `${saved.name} added`); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

/** ₹ per sample for a staff member. Resolves to the number, or null. */
function rateDialog(r) {
  return new Promise((resolve) => {
    let out = null;
    const m = modal(html`<h2>Fee per sample · ${r.name}</h2>
      <form id="rate-form" novalidate>
        <div class="field"><label for="rt-amount">₹ for each sample they draw</label><input id="rt-amount" name="rate" type="number" inputmode="numeric" min="0" step="1" value="${r.rate || ''}" placeholder="0"></div>
        <p class="hint">On top of any salary. 0 means you type each payment yourself.</p>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
      </form>`, { onClose: () => resolve(out) });
    m.el.querySelector('#rate-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = Number(formData(e.target).rate) || 0;
      if (v < 0) return;
      out = v; m.close();
    });
  });
}

export default async function referralsPage(root, { query }) {
  setTitle('Service fees · Admin');
  let [referrers, bookings, people, money_] = await Promise.all([api.listReferrers(), api.listBookings(), api.listCustomers(), loadMoney()]);
  let { invoices, payouts } = money_;
  const f = {
    tab: TABS.some(([k]) => k === query.get('tab')) ? query.get('tab') : 'fees',
    kind: KINDS[query.get('kind')] ? query.get('kind') : '',
    period: PERIODS.some(([k]) => k === query.get('period')) ? query.get('period') : 'month',
    from: query.get('from') || '', to: query.get('to') || '',
  };
  const range = () => { const [a, b] = periodRange(f.period, todayISO(), f.from, f.to); return [a || '0000-01-01', b || '9999-12-31']; };
  const rangeText = () => (f.period === 'all' ? 'All time' : range().map((x) => fmtDate(x)).join(' – '));
  // staff = collector/technician accounts, plus anyone who drew a sample before being changed back
  const staffList = () => { const drew = new Set(bookings.map((b) => b.drawn_by).filter(Boolean)); return people.filter((p) => p.role === 'collector' || drew.has(p.id)); };
  let rep, frep;
  const periodQ = () => { const p = new URLSearchParams(); if (f.period !== 'month') p.set('period', f.period); if (f.period === 'custom') { if (f.from) p.set('from', f.from); if (f.to) p.set('to', f.to); } return p; };

  render(root, shell('referrals', 'Service fees', html`
    <div id="money-strip"></div>
    <div class="segmented rf-tabs no-print" role="tablist" aria-label="Section">${TABS.map(([k, t]) => html`<button role="tab" data-tab="${k}" aria-selected="${f.tab === k}">${t}</button>`)}</div>
    <div class="filter-bar card card-pad no-print" id="rf-filters">
      <div class="segmented" id="rf-periods" role="tablist" aria-label="Period">${PERIODS.map(([k, t]) => html`<button role="tab" data-period="${k}" aria-selected="${f.period === k}">${t}</button>`)}</div>
      <div class="field-row inv-dates" id="rf-dates" ${f.period === 'custom' ? '' : 'hidden'}>
        <div class="field"><label for="rf-from">From</label><input id="rf-from" type="date" value="${f.from}"></div>
        <div class="field"><label for="rf-to">To</label><input id="rf-to" type="date" value="${f.to}"></div>
      </div>
      <div class="chips" id="rf-kinds" role="group" aria-label="Type">${[['', 'All'], ...Object.entries(KINDS).map(([k, [, p]]) => [k, p])].map(([k, t]) => html`<button class="chip" data-kind="${k}">${t}</button>`)}</div>
    </div>
    <h2 class="print-title" id="rf-title"></h2>
    <div class="admin-stats" id="rf-stats"></div>
    <div id="rf-body" class="stack"></div>`,
  html`<button class="btn btn-primary btn-sm" data-add-ref>${icon('plus')} Add person</button>
    <button class="btn btn-ghost btn-sm" data-print>${icon('printer')} Print</button>
    <button class="btn btn-ghost btn-sm" data-csv>${icon('download')} CSV</button>`));

  const payList = (key) => {
    const [from, to] = range();
    const name = (p) => (p.referrer_id ? referrers.find((r) => r.id === p.referrer_id)?.name : people.find((x) => x.id === p.staff_id)?.name) || 'Removed';
    const list = payouts.filter((p) => (key ? p[key] : true) && p.period_from >= from && p.period_to <= to);
    return list.length ? html`<section class="card card-pad" id="rf-payouts">
      <h2 class="side-title">Payments recorded</h2>
      <ul class="unmatched-list">${list.map((p) => html`<li>
        <span><b>${name(p)}</b> · ${money(p.amount)}${p.mode ? ` (${p.mode})` : ''}
          <span class="sub">Paid ${fmtDate(p.paid_on)} · ${p.work_note ? `${p.work_note}, ` : ''}${fmtDate(p.period_from)} – ${fmtDate(p.period_to)}${p.note ? ` · ${p.note}` : ''}</span></span>
        <button class="icon-btn no-print" data-del-pay="${p.id}" aria-label="Delete payment of ${money(p.amount)} to ${name(p)}">${icon('trash')}</button></li>`)}</ul>
    </section>` : '';
  };

  const drawReport = () => {
    const [from, to] = range();
    rep = referralReport({ referrers, bookings, invoices, payouts, from, to, kind: f.kind });
    const label = f.kind ? KINDS[f.kind][1].toLowerCase() : 'referrers';
    render($('#rf-stats', root), html`
      ${statTile(`Referred · of ${rep.total} bookings`, rep.referred)}
      ${statTile('Patients', rep.totals.patients)}
      ${statTile('Billed (paid invoices)', money(rep.totals.billed))}`);
    const active = referrers.filter((r) => r.active);
    render($('#rf-body', root), html`
      <p class="muted small" style="margin:0">Who sends you patients. This is a count only: nobody is paid for referring. ${NMC_NOTE}</p>
      ${rep.rows.length ? html`<div class="table-wrap"><table class="table admin-table report-table" id="rf-table">
        <thead><tr><th>Referred by</th><th class="num">Bookings</th><th class="num">Patients</th><th class="num">Billed</th></tr></thead>
        <tbody>${rep.rows.map((r) => html`<tr data-row="${r.referrer.id}">
          <td data-label="Referred by"><b>${r.referrer.name}</b> <span class="mini-tag">${kindName(r.referrer.kind)}</span>${!r.referrer.active ? html`<span class="mini-tag">Hidden</span>` : ''}${r.referrer.place ? html`<span class="sub">${r.referrer.place}</span>` : ''}</td>
          <td data-label="Bookings" class="num">${r.bookings}</td>
          <td data-label="Patients" class="num">${r.patients}</td>
          <td data-label="Billed" class="num">${money(r.billed)}${r.unbilled ? html`<span class="sub">${r.unbilled} not paid yet</span>` : ''}</td>
        </tr>`)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td class="num">${rep.totals.bookings}</td><td class="num">${rep.totals.patients}</td><td class="num">${money(rep.totals.billed)}</td></tr></tfoot>
      </table></div>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('users')}</div><h2>No ${label} yet</h2><p>Add the doctors, pharmacies, labs and phlebotomists who send you patients, and they will appear here.</p><button class="btn btn-primary" data-add-ref>Add referrer</button></div>`}

      ${rep.unmatched.length ? html`<section class="card card-pad no-print" id="rf-unmatched">
        <h2 class="side-title">Names typed in, not on your list</h2>
        <p class="small muted" style="margin-top:0">These bookings name someone who isn’t on your list, so they aren’t counted above. Link each name, or add them to the list.</p>
        <ul class="unmatched-list">${rep.unmatched.map((u, i) => html`<li data-unmatched="${i}">
          <span><b>${u.name}</b><span class="sub">${u.ids.length} booking${u.ids.length === 1 ? '' : 's'}</span></span>
          <span class="row">
            ${active.length ? html`<label class="sr-only" for="rf-link-${i}">Link ${u.name} to</label><select id="rf-link-${i}" class="input assign-select" data-link="${i}">
              <option value="">Link to…</option>${active.map((r) => html`<option value="${r.id}">${r.name}</option>`)}</select>` : ''}
            <button class="btn btn-ghost btn-sm" data-add-unmatched="${i}">${icon('plus')} Add to list</button></span>
        </li>`)}</ul>
      </section>` : ''}`);
  };

  const drawFees = () => {
    const [from, to] = range();
    frep = feesReport({ staff: staffList(), referrers, bookings, payouts, from, to });
    render($('#rf-stats', root), html`
      ${statTile('Samples taken by staff and partners', frep.totals.samples)}
      ${statTile('Taken by the owner', frep.byOwner)}
      ${statTile('Earned', money(frep.totals.earned))}
      ${statTile('Paid', money(frep.totals.paid))}
      ${statTile('Still to pay', money(frep.totals.due), '', frep.totals.due ? 'warn' : '')}`);
    const rate = (r) => (r.rate ? html`${money(r.rate)} <span class="muted small">/ sample</span>` : html`<span class="muted">Not set</span>`);
    render($('#rf-body', root), html`
      <p class="muted small" style="margin:0">${FEE_NOTE} A home visit counts for the collector who marks it collected; at the lab choose “Sample drawn by” on the booking, or the collection point or phlebotomist who took it.</p>
      ${frep.rows.length ? html`<div class="table-wrap"><table class="table admin-table report-table" id="rf-fees">
        <thead><tr><th>Who</th><th class="num">Samples</th><th class="num">Rate</th><th class="num">Earned</th><th class="num">Paid</th><th class="num">Due</th><th class="no-print"><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${frep.rows.map((r) => html`<tr data-fee="${r.id}">
          <td data-label="Who"><b>${r.name}</b> <span class="mini-tag">${roleName(r)}</span>${r.type === 'staff' && r.person.role !== 'collector' ? html`<span class="mini-tag">No longer staff</span>` : ''}${r.person.phone ? html`<span class="sub">+91 ${r.person.phone}</span>` : ''}</td>
          <td data-label="Samples" class="num">${r.samples}</td>
          <td data-label="Rate" class="num">${rate(r)} <button class="link-btn small no-print" data-rate="${r.id}">${r.rate ? 'Change' : 'Set'}</button></td>
          <td data-label="Earned" class="num">${r.rate ? money(r.earned) : html`<span class="muted">—</span>`}</td>
          <td data-label="Paid" class="num">${r.paid ? money(r.paid) : html`<span class="muted">—</span>`}</td>
          <td data-label="Due" class="num">${r.due ? html`<b>${money(r.due)}</b>` : html`<span class="muted">—</span>`}</td>
          <td class="row-actions no-print"><button class="btn btn-sm ${r.due ? 'btn-primary' : 'btn-outline'}" data-pay-fee="${r.id}">${r.due ? `Pay ${money(r.due)}` : 'Pay'}</button></td>
        </tr>`)}</tbody>
        <tfoot><tr><th scope="row">Total</th><td class="num">${frep.totals.samples}</td><td></td><td class="num">${money(frep.totals.earned)}</td><td class="num">${money(frep.totals.paid)}</td><td class="num">${money(frep.totals.due)}</td><td class="no-print"></td></tr></tfoot>
      </table></div>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('users')}</div><h2>Nobody to pay yet</h2><p>Staff are collector accounts: open <a href="#/admin/customers">Patients</a> and choose “Make collector”. A phlebotomist or a pharmacy collection point without a login goes on the <b>People</b> list, with a fee per sample.</p></div>`}
      ${payList('')}`);
  };

  const drawList = () => {
    render($('#rf-stats', root), '');
    const list = referrers.filter((r) => !f.kind || (r.kind || 'doctor') === f.kind);
    render($('#rf-body', root), html`
      <p class="muted small" style="margin:0">Everyone switched on here appears in the “Referred by” box on bookings and walk-ins. Only staff set who referred a patient; customers don’t choose it. Phlebotomists and pharmacy collection points can have a fee per sample they take.</p>
      ${list.length ? html`<div class="table-wrap"><table class="table admin-table report-table" id="rf-list">
        <thead><tr><th>Name</th><th>Type</th><th>Phone</th><th class="num">Fee</th><th>In the list</th><th><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${list.map((r) => html`<tr data-referrer="${r.id}">
          <td data-label="Name"><b>${r.name}</b>${r.place ? html`<span class="sub">${r.place}</span>` : ''}</td>
          <td data-label="Type">${kindName(r.kind)}</td>
          <td data-label="Phone">${r.phone ? html`<a href="tel:+91${r.phone}">+91 ${r.phone}</a>` : html`<span class="muted">—</span>`}</td>
          <td data-label="Fee" class="num">${Number(r.fee_per_sample) ? `${money(r.fee_per_sample)} / sample` : html`<span class="muted">—</span>`}</td>
          <td data-label="In the list"><label class="switch"><input type="checkbox" data-active="${r.id}" ${r.active ? 'checked' : ''} aria-label="${r.name} in the Referred by list"><span></span></label></td>
          <td class="row-actions"><button class="icon-btn" data-edit="${r.id}" aria-label="Edit ${r.name}">${icon('edit')}</button></td>
        </tr>`)}</tbody></table></div>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('users')}</div><h2>Nobody here yet</h2><p>Add the doctors, pharmacies, labs and phlebotomists who send you patients.</p></div>`}`);
  };

  const draw = () => {
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === f.tab));
    root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-selected', b.dataset.period === f.period));
    root.querySelectorAll('[data-kind]').forEach((b) => { const on = b.dataset.kind === f.kind; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $('#rf-dates', root).hidden = f.period !== 'custom' || f.tab === 'list';
    $('#rf-kinds', root).hidden = f.tab === 'fees';
    const [sf, st] = range();
    render($('#money-strip', root), profitStrip({ invoices, expenses: money_.expenses, payouts }, sf, st, { q: periodQ().toString() }));
    $('#rf-periods', root).hidden = f.tab === 'list';
    root.querySelectorAll('[data-print],[data-csv]').forEach((b) => { b.hidden = f.tab === 'list'; });
    $('#rf-title', root).textContent = f.tab === 'list' ? '' : `${f.tab === 'fees' ? 'Service fees' : 'Referral report'} · ${rangeText()}`;
    if (f.tab === 'fees') drawFees(); else if (f.tab === 'list') drawList(); else drawReport();
    const p = new URLSearchParams();
    if (f.tab !== 'fees') p.set('tab', f.tab);
    if (f.kind && f.tab !== 'fees') p.set('kind', f.kind);
    if (f.period !== 'month') p.set('period', f.period);
    if (f.period === 'custom') { if (f.from) p.set('from', f.from); if (f.to) p.set('to', f.to); }
    history.replaceState(null, '', `#/admin/referrals${p.toString() ? `?${p}` : ''}`);
  };
  draw();

  const linkBookings = async (ids, referrerId) => {
    for (const id of ids) { const b = await api.updateBooking(id, { referrer_id: referrerId }); bookings = bookings.map((x) => (x.id === id ? b : x)); }
  };

  const payDialog = ({ key, id, name, summary, amount = '', work = '' }) => {
    if (f.period === 'all') { toast('Choose a month or dates first, so the payment covers a period', 'error'); return; }
    const [from, to] = range();
    const m = modal(html`<h2>Payment to ${name}</h2>
      <p class="muted small">For ${fmtDate(from)} to ${fmtDate(to)} · ${summary}.</p>
      <form id="payout-form" novalidate>
        <div class="field-row">
          <div class="field"><label for="po-amount">Amount (₹)</label><input id="po-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" required value="${amount}"></div>
          <div class="field"><label for="po-date">Paid on</label><input id="po-date" name="paid_on" type="date" value="${todayISO()}" required></div>
        </div>
        <div class="field"><label for="po-mode">Paid by</label><select id="po-mode" name="mode">${PAYMENT_MODES.map((x) => html`<option>${x}</option>`)}<option>Cheque</option></select></div>
        <div class="field"><label for="po-note">Note <span class="muted small">(optional)</span></label><input id="po-note" name="note" maxlength="200" autocomplete="off"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Save payment</button></div>
      </form>`);
    const form = m.el.querySelector('#payout-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      if (!(d.amount > 0)) { toast('Enter the amount paid', 'error'); form.elements.amount.focus(); return; }
      if (!d.paid_on) { toast('Enter the date', 'error'); form.elements.paid_on.focus(); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        await api.savePayout({ [key]: id, period_from: from, period_to: to, amount: Math.round(d.amount), paid_on: d.paid_on, mode: d.mode, note: d.note, work_note: work });
        payouts = await api.listPayouts(); money_.payouts = payouts; m.close(); toast('Payment saved'); draw();
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  };

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'rf-from') { f.from = e.target.value; draw(); return; }
    if (e.target.id === 'rf-to') { f.to = e.target.value; draw(); return; }
    const act = e.target.dataset.active;
    if (act) {
      const r = referrers.find((x) => x.id === act);
      try { await api.saveReferrer({ ...r, active: e.target.checked }); toast(e.target.checked ? `${r.name} is on the Referred by list` : `${r.name} hidden from the Referred by list`); referrers = await api.listReferrers(); draw(); }
      catch (ex) { toast(ex.message, 'error'); e.target.checked = !e.target.checked; }
      return;
    }
    const li = e.target.dataset.link;
    if (li !== undefined && e.target.value) {
      const u = rep.unmatched[li]; const r = referrers.find((x) => x.id === e.target.value);
      if (!(await confirmBox(`Link ${u.ids.length} booking${u.ids.length === 1 ? '' : 's'} for “${u.name}” to ${r.name}?`, { okText: 'Link' }))) { e.target.value = ''; return; }
      e.target.disabled = true;
      try { await linkBookings(u.ids, r.id); toast(`Linked to ${r.name}`); } catch (ex) { toast(ex.message, 'error'); }
      draw();
    }
  });
  root.addEventListener('click', async (e) => {
    const tab = e.target.closest('[data-tab]'); if (tab) { f.tab = tab.dataset.tab; draw(); return; }
    const per = e.target.closest('[data-period]'); if (per) { f.period = per.dataset.period; draw(); if (f.period === 'custom') $('#rf-from', root).focus(); return; }
    const kind = e.target.closest('[data-kind]'); if (kind) { f.kind = kind.dataset.kind; draw(); return; }
    if (e.target.closest('[data-print]')) { window.print(); return; }
    if (e.target.closest('[data-add-ref]')) { if (await referrerForm()) { referrers = await api.listReferrers(); draw(); } return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { if (await referrerForm(referrers.find((r) => r.id === ed.dataset.edit))) { referrers = await api.listReferrers(); draw(); } return; }
    const pf = e.target.closest('[data-pay-fee]');
    if (pf) {
      const r = frep.rows.find((x) => x.id === pf.dataset.payFee);
      payDialog({ key: r.key, id: r.id, name: r.name, amount: r.due || '', work: workNote(r),
        summary: `${workNote(r)}${r.rate ? ` at ${money(r.rate)} = ${money(r.earned)}` : ''}, ${money(r.paid)} already paid` });
      return;
    }
    const rt = e.target.closest('[data-rate]');
    if (rt) {
      const r = frep.rows.find((x) => x.id === rt.dataset.rate);
      if (r.type === 'partner') { if (await referrerForm(r.person)) { referrers = await api.listReferrers(); draw(); } return; }
      const v = await rateDialog(r);
      if (v !== null) {
        try { await api.setStaffRate(r.id, v); people = await api.listCustomers(); toast(`${r.name}: ${money(v)} per sample`); draw(); } catch (ex) { toast(ex.message, 'error'); }
      }
      return;
    }
    const add = e.target.closest('[data-add-unmatched]');
    if (add) {
      const u = rep.unmatched[add.dataset.addUnmatched];
      const saved = await referrerForm({ name: u.name, kind: /^dr\b/i.test(u.name) ? 'doctor' : /medic|pharma/i.test(u.name) ? 'pharmacy' : 'doctor' });
      if (!saved) return;
      referrers = await api.listReferrers();
      try { await linkBookings(u.ids, saved.id); } catch (ex) { toast(ex.message, 'error'); }
      draw(); return;
    }
    const del = e.target.closest('[data-del-pay]');
    if (del) {
      if (!(await confirmBox('Delete this payment record?', { okText: 'Delete', danger: true }))) return;
      try { await api.deletePayout(del.dataset.delPay); payouts = payouts.filter((p) => p.id !== del.dataset.delPay); toast('Payment deleted'); draw(); }
      catch (ex) { toast(ex.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-csv]')) {
      const [from, to] = range();
      const span = f.period === 'all' ? 'all-time' : `${from}-to-${to}`;
      if (f.tab === 'fees') {
        downloadCsv(`service-fees-${span}.csv`, [['Name', 'Role', 'Phone', 'Samples', 'Rate per sample', 'Earned', 'Paid', 'Due'],
          ...frep.rows.map((r) => [r.name, roleName(r), r.person.phone || '', r.samples, r.rate, r.earned, r.paid, r.due])]);
      } else {
        downloadCsv(`referrals-${span}.csv`, [['Referred by', 'Type', 'Place', 'Bookings', 'Patients', 'Billed (paid invoices)', 'Not paid yet'],
          ...rep.rows.map((r) => [r.referrer.name, kindName(r.referrer.kind), r.referrer.place, r.bookings, r.patients, r.billed, r.unbilled])]);
      }
    }
  });
}
