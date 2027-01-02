// The steps of a booking as dialogs, shared by the Today queue and the booking page.
// A button anywhere is <button data-act="<step>" data-id="<booking id>">; wireActions() runs it.
// Steps: confirm, collect, set_tests, pay, upload, send, noshow, unpaid, reopen, restore, edit_bill, costs.
// After an upload the costs window opens (who took the sample, materials used, another lab's charge).
import { html, render, money, fmtDate, toast, busy, modal, confirmBox, todayISO, formData, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { rxOnly } from '../../items.js';
import { searchItems } from '../../search.js';
import { store, itemById } from '../../store.js';
import { cartTotals, priceOf, paidOf, dueOf, unpaidOf } from '../../pricing.js';
import { PAYMENT_MODES } from '../../invoice.js';
import { stageOf, billOf, collectorPayment } from '../../stage.js';
import { whenText, waTemplates } from './shared.js';
import { confirmDialog } from './confirm.js';
import { invoiceDialog, recordPaymentDialog } from './invoice-form.js';
import { costsDialog } from './costs.js';

/** The booking's bill; made from the booking (with any money the collector took) if there isn't one yet. */
export async function ensureInvoice(b) {
  const fresh = await api.getBooking(b.id);
  const find = async () => {
    const again = await api.getBooking(b.id);
    if (again.invoice_id) return api.getInvoice(again.invoice_id);
    return (await api.listInvoices()).find((i) => i.booking_id === b.id) || null;
  };
  if (fresh.invoice_id) return api.getInvoice(fresh.invoice_id);
  try { return await api.createInvoice(fresh.id, { payments: collectorPayment(fresh, fresh.total) }); }
  catch (e) { const inv = await find(); if (inv) return inv; throw e; } // someone else made it at the same moment
}

/** "Sample taken": marks the sample collected and asks about money in the same dialog. */
export function collectDialog(b, inv, collectors = []) {
  const bill = billOf(b, inv);
  const noTests = rxOnly(b);
  const drawnDefault = b.drawn_by || b.collector_id || '';
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>Sample taken</h2>
      <p class="muted small" style="margin-top:-6px">${b.patient_name} · <span translate="no">${b.booking_no}</span> · ${whenText(b)}</p>
      <form id="collect-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        ${collectors.length ? html`<div class="field"><label for="cl-drawn">Who took the sample</label>
          <select id="cl-drawn" name="drawn_by" class="input"><option value="">Owner (no incentive)</option>
            ${collectors.map((c) => html`<option value="${c.id}" ${c.id === drawnDefault ? 'selected' : ''}>${c.name}</option>`)}</select></div>` : ''}
        ${noTests ? html`<p class="notice small" role="note">${icon('file')} <span>Booked with a prescription: set the tests next, then take the payment.</span></p>`
        : bill.due > 0 ? html`<fieldset class="field"><legend class="label">Payment now${bill.paid ? html` <span class="muted small">(${money(bill.paid)} paid earlier)</span>` : ''}</legend>
            <div class="chips" role="radiogroup" aria-label="Payment now">
              <label class="chip pay-chip"><input type="radio" name="paid" value="full" class="sr-only" checked>Paid ${money(bill.due)}</label>
              <label class="chip pay-chip"><input type="radio" name="paid" value="part" class="sr-only">Part paid</label>
              <label class="chip pay-chip"><input type="radio" name="paid" value="none" class="sr-only">Nothing yet</label></div></fieldset>
          <div class="field" id="cl-amount-f" hidden><label for="cl-amount">Amount paid (₹)</label>
            <input id="cl-amount" name="amount" type="number" min="1" max="${bill.due}" step="1" inputmode="numeric"></div>
          <fieldset class="field" id="cl-mode-f"><legend class="label">Paid by</legend>
            <div class="chips" role="radiogroup" aria-label="Paid by">${PAYMENT_MODES.map((p, i) => html`<label class="chip pay-chip"><input type="radio" name="mode" value="${p}" ${i === 0 ? 'checked' : ''} class="sr-only">${p}</label>`)}</div></fieldset>
          <p class="small muted" style="margin:0">Payments are final. The report can be uploaded once the bill is fully paid.</p>`
        : html`<p class="small muted">Already paid in full (${money(bill.paid)}).</p>`}
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#collect-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('change', (e) => {
      if (e.target.name !== 'paid') return;
      reveal(form.querySelector('#cl-amount-f'), e.target.value === 'part');
      reveal(form.querySelector('#cl-mode-f'), e.target.value !== 'none');
      if (e.target.value === 'part') form.elements.amount.focus();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      const amount = noTests || !(bill.due > 0) || d.paid === 'none' ? 0 : d.paid === 'full' ? bill.due : Number(d.amount);
      const bad = (msg, el) => { err.textContent = msg; err.hidden = false; el?.focus(); };
      if (d.paid === 'part' && !(amount > 0 && amount < bill.due)) return bad(`Enter the amount paid, less than ${money(bill.due)}.`, form.elements.amount);
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        // with no bill yet the money is recorded on the visit, then becomes the bill's first payment
        await api.markCollected(b.id, inv ? {} : { amount: amount || null, mode: amount ? d.mode : '' });
        const drawn = form.elements.drawn_by ? form.elements.drawn_by.value || null : undefined;
        saved = drawn !== undefined ? await api.updateBooking(b.id, { drawn_by: drawn }) : await api.getBooking(b.id);
        if (amount > 0) {
          if (inv) await api.addPayment(inv.id, { amount, mode: d.mode, paid_on: todayISO(), note: 'Paid at the blood draw' });
          else await ensureInvoice(saved);
          saved = await api.getBooking(b.id);
        }
        toast(amount > 0 ? `Sample taken · ${money(amount)} received` : 'Sample taken'); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

/** Take the balance (making the bill first if needed). */
export async function payDialog(b) {
  const inv = await ensureInvoice(b);
  if (!(dueOf(inv) > 0)) { toast('Already fully paid'); return inv; }
  return recordPaymentDialog(inv, { booking: b });
}

/** Upload (or replace) the report. Uploading completes the booking and puts it in the Send list. */
export async function uploadDialog(b) {
  const inv = await ensureInvoice(b);
  if (dueOf(inv) > 0) { toast(`Take the balance of ${money(dueOf(inv))} first`, 'error'); return null; }
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>${b.report_path ? 'Replace report' : 'Upload report'}</h2>
      <p class="muted small" style="margin-top:-6px">${b.patient_name} · <span translate="no">${b.booking_no}</span></p>
      <form id="report-form" class="report-form" novalidate>
        <label class="sr-only" for="rep-file">Report file</label>
        <input id="rep-file" name="file" type="file" accept="application/pdf,image/*">
        <p class="small muted" style="margin:0">PDF or photo, up to 10 MB.${b.report_path ? ' The customer will see the new file.' : ' The patient can download it from their account.'}</p>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">${icon('download', 'flip')} Upload</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#report-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = form.elements.file.files[0];
      if (!file) { toast('Choose the report file first', 'error'); form.elements.file.focus(); return; }
      if (file.size > 10 * 1024 * 1024) { toast('Please use a file under 10 MB', 'error'); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Uploading…');
      try {
        saved = await api.uploadReport(b, file, { ...(b.status !== 'completed' ? { status: 'completed' } : {}), report_sent_at: null });
        toast('Report uploaded. Now send it on WhatsApp'); m.close();
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  });
}

/** The WhatsApp link for a step (the message a patient needs now). */
export function waFor(b, inv, key) {
  const want = key === 'send' || key === 'upload' || key === 'pay' || key === 'done' ? 'report' : 'confirm';
  return waTemplates(b, inv).find((t) => t.k === want);
}

/**
 * One click handler for every step button inside `root`.
 * ctx(id) → { b, inv, collectors } for that booking; done(id) runs after a step changed something.
 */
export function wireActions(root, ctx, done) {
  root.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    const { b, inv, collectors } = await ctx(el.dataset.id);
    if (!b) return;
    const act = el.dataset.act;
    if (act === 'send') { // the link opens WhatsApp; note that the patient was told
      api.updateBooking(b.id, { report_sent_at: new Date().toISOString() }).then(() => done(b.id)).catch((ex) => toast(ex.message, 'error'));
      return;
    }
    e.preventDefault();
    let r = null;
    try {
      if (act === 'confirm') r = await confirmDialog(b);
      else if (act === 'collect') r = await collectDialog(b, inv, collectors);
      else if (act === 'set_tests') r = await testsDialog(b);
      else if (act === 'pay') r = await payDialog(b);
      else if (act === 'upload') { r = await uploadDialog(b); if (r && !r.costs_checked_at) r = (await costsDialog(r)) || r; }
      else if (act === 'costs') r = await costsDialog(b);
      else if (act === 'edit_bill') r = inv ? await invoiceDialog({ booking: b, invoice: inv }) : await invoiceDialog({ booking: b });
      else if (act === 'noshow') r = await noShowDialog(b, inv);
      else if (act === 'unpaid') r = await ghostDialog(b, inv);
      else if (act === 'reopen') r = await reopenDialog(b, el.dataset.listed === '1');
      else if (act === 'restore' || act === 'cancel' || act === 'undo') {
        const to = { restore: 'pending', cancel: 'cancelled', undo: 'sample_collected' }[act];
        if (act === 'cancel' && !(await confirmBox(`Cancel booking ${b.booking_no} for ${b.patient_name}?${inv && paidOf(inv) > 0 ? ` The ${money(paidOf(inv))} already paid stays as received: payments are final.` : ''}`, { okText: 'Cancel booking', danger: true }))) return;
        busy(el, true, 'Saving…');
        try { r = await api.updateBooking(b.id, { status: to }); toast({ restore: 'Booking restored', cancel: 'Booking cancelled', undo: 'Back to sample taken' }[act]); }
        catch (ex) { busy(el, false); throw ex; }
      }
    } catch (ex) { toast(ex.message, 'error'); return; }
    if (r) done(b.id);
  });
}

/** For the queue rows: the step's button (a WhatsApp link for "send"). */
export function stepButton(b, inv, cls = 'btn-sm btn-outline') {
  const st = stageOf(b, inv);
  if (st.key === 'done' || st.key === 'closed') return html`<a class="btn ${cls.replace('btn-outline', 'btn-ghost')}" href="#/admin/booking/${b.id}">Open</a>`;
  if (st.key === 'send') { const wa = waFor(b, inv, 'send'); return html`<a class="btn ${cls.replace('btn-outline', 'btn-wa')}" data-act="send" data-id="${b.id}" href="${wa.href}" target="_blank" rel="noopener">${icon('whatsapp')} Send report</a>`; }
  return html`<button class="btn ${cls}" data-act="${st.key}" data-id="${b.id}">${st.label}</button>`;
}

/**
 * Set or change a booking's tests (mainly for bookings made with a prescription only). Prices come
 * from the catalogue with today's offers, like checkout; the booking's coupon is kept if it still applies.
 */
export function testsDialog(b) {
  return new Promise((resolve) => {
    let saved = null;
    const s = store.settings;
    const st = { ids: b.items.map((l) => l.id).filter((id) => itemById(id)) };
    const coupon = b.coupon_code ? store.offers.find((o) => o.coupon_code === b.coupon_code) || null : null;
    const m = modal(html`<h2>${rxOnly(b) ? 'Set the tests' : 'Change tests'}</h2>
      <p class="muted small" style="margin-top:-6px">${b.patient_name} · Booking <span translate="no">${b.booking_no}</span>${b.prescription_path ? html` · <button type="button" class="link-btn" data-tf-rx>Open the prescription</button>` : ''}</p>
      <form id="tests-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <span class="label" id="tf-l">Tests</span>
        <ul class="inv-lines" id="tf-lines" aria-labelledby="tf-l"></ul>
        <div class="field inv-add">
          <label for="tf-q">Add a test or package</label>
          <input id="tf-q" type="search" placeholder="Search by name or code…" autocomplete="off" spellcheck="false">
          <ul id="tf-results" class="pick-list" aria-label="Search results"></ul>
        </div>
        <div class="summary" id="tf-sum" aria-live="polite"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">Save tests</button></div>
      </form>`, { wide: true, onClose: () => resolve(saved) });
    const $m = (q) => m.el.querySelector(q);
    const form = $m('#tests-form');
    const totals = () => cartTotals(st.ids.map(itemById), store.offers, coupon, s, b.collection_type);
    const draw = () => {
      render($m('#tf-lines'), st.ids.length ? st.ids.map((id, i) => { const it = itemById(id); const p = priceOf(it, store.offers); return html`<li>
        <span class="inv-name"><b>${it.name}</b>${p.final < p.base ? html`<span class="sub">List ${money(p.base)}</span>` : ''}</span>
        <span class="num">${money(p.final)}</span>
        <button type="button" class="icon-btn" data-drop="${i}" aria-label="Remove ${it.name}">${icon('trash')}</button></li>`; })
        : html`<li class="muted small">No tests yet. Search below.</li>`);
      const t = totals();
      render($m('#tf-sum'), html`<div class="summary-line"><span>Tests</span><span class="num">${money(t.subtotal)}</span></div>
        ${t.offerDiscount ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(t.offerDiscount)}</span></div>` : ''}
        ${t.couponDiscount ? html`<div class="summary-line discount"><span>Coupon ${coupon.coupon_code}</span><span class="num">−${money(t.couponDiscount)}</span></div>` : ''}
        ${b.collection_type === 'home' ? html`<div class="summary-line"><span>Home collection</span><span>${t.homeCharge ? money(t.homeCharge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
        <div class="summary-line total"><span>Total to pay at the visit</span><span class="num">${money(t.total)}</span></div>`);
    };
    const drawResults = (q) => {
      const res = q ? searchItems(store.items, q, itemById).filter((it) => it.active !== false && !st.ids.includes(it.id)).slice(0, 6) : [];
      render($m('#tf-results'), res.map((it) => html`<li><button type="button" data-add="${it.id}">
        <span><b>${it.name}</b><span class="sub">${it.type === 'package' ? 'Package' : it.category}</span></span>
        <span class="num">${money(priceOf(it, store.offers).final)}</span>${icon('plus')}</button></li>`));
    };
    draw();
    form.addEventListener('input', (e) => { if (e.target.id === 'tf-q') drawResults(e.target.value.trim()); });
    m.el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-tf-rx]')) {
        const w = window.open('', '_blank');
        try { const url = await api.prescriptionUrl(b.prescription_path); if (w) { w.opener = null; w.location = url; } else location.href = url; }
        catch (ex) { w?.close(); toast(ex.message, 'error'); }
        return;
      }
      const drop = e.target.closest('[data-drop]');
      if (drop) { st.ids.splice(Number(drop.dataset.drop), 1); draw(); return; }
      const add = e.target.closest('[data-add]');
      if (add) { st.ids.push(add.dataset.add); $m('#tf-q').value = ''; drawResults(''); draw(); $m('#tf-q').focus(); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = form.querySelector('.form-error');
      if (!st.ids.length) { err.textContent = 'Add at least one test.'; err.hidden = false; $m('#tf-q').focus(); return; }
      const t = totals();
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.updateBooking(b.id, { items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, coupon_discount: t.couponDiscount, coupon_code: t.couponDiscount ? coupon.coupon_code : null, home_charge: t.homeCharge, total: t.total });
        toast(`Tests saved · ${money(t.total)}`); m.close();
      } catch (ex) { busy(btn, false); err.textContent = ex.message; err.hidden = false; }
    });
  });
}

/** The blacklist line for a number: money owed, or only missed visits. */
export const blackText = (x) => `${x.name || 'This patient'} ${Number(x.amount_due) > 0 ? `left ${money(x.amount_due)} unpaid` : 'missed a booking'}${x.reason ? ` (${x.reason})` : ''}.`;

/** Earlier bookings from the same number that were closed as no-show or unpaid. */
async function missedBefore(b) {
  const all = await api.listBookings().catch(() => []);
  return all.filter((x) => x.id !== b.id && x.phone === b.phone && ['no_show', 'ghosted'].includes(x.status))
    .sort((x, y) => String(y.slot_date).localeCompare(String(x.slot_date)));
}
const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const historyNote = (b, past) => past.length
  ? html`<p class="notice notice-warn small" role="note"><b>${ordinal(past.length + 1)} time for +91 ${b.phone}.</b> Also ${past.map((x, i) => html`${i ? ', ' : ''}<a href="#/admin/booking/${x.id}" translate="no">${x.booking_no}</a> (${x.status === 'no_show' ? 'no-show' : 'unpaid'}, ${fmtDate(x.slot_date)})`)}.</p>`
  : html`<p class="muted small">First time for +91 ${b.phone}: no earlier no-shows or unpaid bookings.</p>`;
const blacklistBox = (b, checked) => html`<label class="check"><input type="checkbox" name="blacklist" ${checked ? 'checked' : ''}> Blacklist +91 ${b.phone}: they can’t book online until you remove them, and staff see a warning on walk-ins</label>`;

/** "Didn't show up": nobody came for the visit (no sample). An advance is kept as a no-show charge: no refunds. */
export async function noShowDialog(b, inv) {
  const past = await missedBefore(b);
  return new Promise((resolve) => {
    let done = false;
    const paid = inv ? paidOf(inv) : 0;
    const m = modal(html`<h2>Patient didn’t show up</h2>
      <p>Use this when <b>${b.patient_name}</b> wasn’t there for the ${b.collection_type === 'home' ? 'home visit' : 'lab visit'} (${whenText(b)}) and no sample was taken. The booking is closed as a <b>no-show</b>; nothing is deleted, and you can reopen it if they want the visit again.</p>
      ${historyNote(b, past)}
      <form id="noshow-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        ${paid > 0 ? html`<p class="notice small noshow-advance" role="note">${icon('rupee')} <span>The advance of <b>${money(paid)}</b> is kept as a no-show charge. Payments are final.</span></p>` : ''}
        ${blacklistBox(b, past.length > 0)}
        <div class="field" style="margin-top:12px"><label for="ns-reason">Note (optional)</label>
          <input id="ns-reason" name="reason" maxlength="200" placeholder="e.g. Door locked, phone switched off…"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-danger" type="submit">Close as no-show</button></div>
      </form>`, { onClose: () => resolve(done) });
    const form = m.el.querySelector('#noshow-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const black = form.elements.blacklist.checked;
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Closing…');
      try {
        await api.noShowBooking(b.id, { blacklist: black, reason: form.elements.reason.value.trim() });
        done = true;
        toast(`Closed as no-show${paid > 0 ? `; ${money(paid)} kept` : ''}${black ? `; +91 ${b.phone} is blacklisted` : ''}`); m.close();
      } catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
}

/** "Didn't pay": the blood was drawn but the patient never paid the balance or came back. */
export async function ghostDialog(b, inv) {
  const past = await missedBefore(b);
  return new Promise((resolve) => {
    let done = false;
    const paid = inv ? paidOf(inv) : 0;
    const unpaid = inv ? unpaidOf(inv) : Number(b.total);
    const m = modal(html`<h2>Patient didn’t pay</h2>
      <p>Use this when the blood was drawn but <b>${b.patient_name}</b> stopped answering and never paid the balance. The booking is closed as <b>unpaid</b> and no report goes out; nothing is deleted, and you can reopen it if they come back and pay.</p>
      <div class="summary ghost-sum">
        <div class="summary-line"><span>Bill</span><span class="num">${money(inv ? inv.total : b.total)}</span></div>
        <div class="summary-line"><span>Paid${paid ? ' (kept)' : ''}</span><span class="num">${money(paid)}</span></div>
        <div class="summary-line total due"><span>Written off</span><span class="num">${money(unpaid)}</span></div>
      </div>
      ${historyNote(b, past)}
      <form id="ghost-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        ${blacklistBox(b, past.length > 0 || paid <= 0)}
        <div class="field" style="margin-top:12px"><label for="gh-reason">Note (optional)</label>
          <input id="gh-reason" name="reason" maxlength="200" placeholder="e.g. Not answering calls since 3 Dec…"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-danger" type="submit">Close as unpaid</button></div>
      </form>`, { onClose: () => resolve(done) });
    const form = m.el.querySelector('#ghost-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Closing…');
      try {
        await api.ghostBooking(b.id, { blacklist: form.elements.blacklist.checked, reason: form.elements.reason.value.trim() });
        done = true; toast(form.elements.blacklist.checked ? `Closed as unpaid; +91 ${b.phone} is blacklisted` : 'Closed as unpaid'); m.close();
      } catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
}

/** The patient came back: reopen the booking and, usually, take them off the blacklist. */
export function reopenDialog(b, listed) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal(html`<h2>Reopen booking</h2>
      ${b.status === 'no_show'
        ? html`<p><b>${b.patient_name}</b> wants the visit after all? The booking goes back to <b>Confirmed</b>. Change the day or time with them if needed. Any advance they paid still counts.</p>`
        : html`<p><b>${b.patient_name}</b> came back? The booking goes back to <b>Sample collected</b> and the unpaid balance is due again. Record their payment, then upload the report.</p>`}
      <form id="reopen-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        ${listed ? html`<label class="check"><input type="checkbox" name="unblacklist" checked> Remove +91 ${b.phone} from the blacklist</label>` : ''}
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">Reopen</button></div>
      </form>`, { onClose: () => resolve(done) });
    const form = m.el.querySelector('#reopen-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Reopening…');
      try { await api.reopenBooking(b.id, { unblacklist: !!form.elements.unblacklist?.checked }); done = true; toast('Booking reopened'); m.close(); }
      catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
}
