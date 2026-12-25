// Admin booking detail: status steps, WhatsApp/call templates, report upload, notes, price-change warning, invoice.
import { html, render, $, money, fmtDate, fmtDateTime, toast, busy, confirmBox, statusBadge, STATUS, modal, normalizePhone } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle, go } from '../../nav.js';
import { GENDER } from '../../people.js';
import { shell, NEXT, waTemplates, priceChanges, whenText, statusPatch, uploadButton } from './shared.js';
import { invoiceDialog, recordPaymentDialog } from './invoice-form.js';
import { payBadge, paymentRows, reportBlock } from '../../invoice.js';
import { dueOf, paidOf, unpaidOf, cartTotals, priceOf } from '../../pricing.js';
import { rxOnly } from '../../items.js';
import { searchItems } from '../../search.js';
import { store, itemById } from '../../store.js';
import { labsOf, labById, placeOf, mapsSearch } from '../../labs.js';
import { NEW as NEW_REFERRER } from '../../referrals.js';
import { referrerForm } from './referrals.js';
import { confirmDialog } from './confirm.js';

const FLOW = ['pending', 'confirmed', 'sample_collected', 'completed'];

export default async function bookingAdmin(root, { id, query }) {
  let b;
  try { b = await api.getBooking(id); } catch {
    render(root, shell('bookings', 'Booking not found', html`<div class="empty card card-pad"><a class="btn btn-primary" href="#/admin/bookings">Back to bookings</a></div>`));
    return;
  }
  const [invoices, collectors, referrers, blacklist] = await Promise.all([api.listInvoices().catch(() => []), api.listCollectors().catch(() => []), api.listReferrers().catch(() => []), api.listBlacklist().catch(() => [])]);
  const s = store.settings;
  const labs = labsOf(s);
  const collector = collectors.find((c) => c.id === b.collector_id);
  // this lab's collectors first
  const sortedCollectors = [...collectors].sort((x, y) => (y.lab_id === b.lab_id) - (x.lab_id === b.lab_id) || x.name.localeCompare(y.name));
  const openStop = ['pending', 'confirmed'].includes(b.status);
  const inv = invoices.find((i) => i.booking_id === b.id);
  // reports go out only once the bill is fully paid (the database checks this too)
  const lock = b.status === 'cancelled' ? 'Cancelled bookings don’t get a report.'
    : b.status === 'ghosted' ? 'Closed as unpaid: the patient didn’t pay or come back. Reopen it if they return and pay.'
    : b.status === 'no_show' ? 'Closed as a no-show: no sample was taken. Reopen it if they book the visit again.' : reportBlock(inv);
  const closed = ['ghosted', 'no_show'].includes(b.status);
  const listed = blacklist.find((x) => x.phone === normalizePhone(b.phone));
  setTitle(`${b.booking_no} · Admin`);
  const home = b.collection_type === 'home';
  const changes = priceChanges(b);
  const next = NEXT[b.status];
  const idx = FLOW.indexOf(b.status);
  const noTests = rxOnly(b);
  // tests can change until the bill is made (after that the invoice is the record)
  const canSetTests = !inv && ['pending', 'confirmed', 'sample_collected'].includes(b.status);

  render(root, shell('bookings', html`Booking <span translate="no">${b.booking_no}</span>`, html`
    <a class="back-link" href="#/admin/bookings">${icon('chevron', 'flip')} Bookings</a>
    <div class="detail-grid">
      <div class="stack">
        <section class="card card-pad">
          <div class="row-between"><div>${statusBadge(b.status)} ${b.source === 'walkin' ? html`<span class="mini-tag">Walk-in / phone</span>` : html`<span class="mini-tag">Online</span>`}</div>
            <span class="muted small">Booked ${fmtDateTime(b.created_at)}</span></div>
          ${listed ? html`<p class="notice notice-bad" style="margin:12px 0 0" role="note"><b>Blacklisted number.</b> ${blackText(listed)} Manage it in <a href="#/admin/customers">Customers</a>.</p>` : ''}
          ${b.status === 'cancelled' ? html`<p class="notice" style="margin:16px 0 0">This booking is cancelled.</p>`
          : b.status === 'ghosted' ? html`<p class="notice notice-bad" style="margin:16px 0 0">Closed as unpaid: the patient ghosted after the blood draw.${inv ? ` ${money(paidOf(inv))} was paid, ${money(unpaidOf(inv))} written off.` : ` ${money(b.total)} not paid.`}</p>`
          : b.status === 'no_show' ? html`<p class="notice notice-bad" style="margin:16px 0 0">Closed as a no-show: the patient didn’t come for the visit.${inv && paidOf(inv) > 0 ? ` The advance of ${money(paidOf(inv))} was kept as a no-show charge.` : ''} See Lab notes for what happened.</p>` : html`
            <ol class="steps" aria-label="Status">${FLOW.map((s, i) => html`<li class="${i < idx ? 'done' : i === idx ? 'current' : ''}">${STATUS[s].label}</li>`)}</ol>`}
          <div class="status-actions">
            ${b.status === 'pending' ? html`<button class="btn btn-primary" data-confirm>${icon('check')} Confirm…</button>`
            : next ? html`<button class="btn btn-primary" data-status="${next[0]}">${icon('check')} ${next[1]}</button>` : ''}
            ${b.status === 'sample_collected' ? (!reportBlock(inv) ? html`<span class="up-step">${uploadButton(b, inv, 'btn-primary')}</span>`
              // the report waits for the money: the next step is the bill, not a greyed-out upload
              : inv ? html`<button class="btn btn-primary" data-inv-pay>${icon('rupee')} Record payment · ${money(dueOf(inv))} due</button>`
              : noTests ? (canSetTests ? html`<button class="btn btn-primary" data-set-tests>Set the tests</button>` : '')
              : html`<button class="btn btn-primary" data-inv-new>${icon('file')} Create invoice</button>`) : ''}
            ${b.status === 'cancelled' ? html`<button class="btn btn-outline" data-status="pending">Restore booking</button>` : ''}
            ${b.status === 'completed' ? html`<button class="btn btn-ghost" data-status="sample_collected">Undo completed</button>` : ''}
            ${closed ? html`<button class="btn btn-outline" data-reopen>Reopen booking…</button>` : ''}
          </div>
          ${['pending', 'confirmed', 'sample_collected'].includes(b.status) ? html`<div class="status-more">
            ${openStop ? html`<button class="link-btn" data-noshow>Didn’t show up…</button>` : ''}
            ${b.status === 'sample_collected' && inv?.payment_status !== 'paid' ? html`<button class="link-btn" data-ghost>Didn’t pay…</button>` : ''}
            <button class="link-btn danger-text" data-status="cancelled">Cancel booking</button>
          </div>` : ''}
        </section>

        ${noTests && b.status !== 'cancelled' ? html`<div class="notice notice-warn rx-todo" role="note">${icon('file')}
          <div><b>Booked with a prescription. No tests set yet.</b>
            <p class="small" style="margin:4px 0 10px">Open the prescription, call ${b.patient_name.split(' ')[0]} on +91 ${b.phone} with the tests and the price, then set the tests here. The confirmation message and the collector’s list use them.</p>
            <div class="row" style="gap:8px">${b.prescription_path ? html`<button class="btn btn-outline btn-sm" data-rx>${icon('file')} Open prescription</button>` : ''}
              <a class="btn btn-outline btn-sm" href="tel:+91${b.phone}">${icon('phone')} Call</a>
              ${canSetTests ? html`<button class="btn btn-primary btn-sm" data-set-tests>Set the tests</button>` : ''}</div></div></div>` : ''}

        ${changes.length ? html`<div class="notice notice-warn">${icon('tag')} <b>Prices changed since this booking:</b>
          ${changes.map((c) => html`<div class="small">${c.name}: booked ${money(c.final)}, ${c.now === null ? 'no longer in the catalogue' : `now ${money(c.now)}`}</div>`)}
          <div class="small">The booked prices are kept. You can adjust them on the invoice.</div></div>` : ''}

        <section class="card card-pad">
          <h2 class="side-title">Patient & visit</h2>
          <dl class="detail-facts">
            <div><dt>Patient</dt><dd><b>${b.patient_name}</b>${b.patient_age != null ? ` · ${b.patient_age} yrs` : ''}${GENDER[b.patient_gender] ? ` · ${GENDER[b.patient_gender]}` : ''}</dd></div>
            <div><dt>Phone</dt><dd><a href="tel:+91${b.phone}">+91 ${b.phone}</a></dd></div>
            <div><dt>${home ? 'Home collection' : 'Lab visit'}</dt><dd>${whenText(b)}</dd></div>
            ${home ? html`<div><dt>Address</dt><dd>${b.address}${b.lat != null ? html` <span class="mini-tag">${icon('pin')} Location shared</span>` : ''} <a class="small" href="${mapsSearch(placeOf(b))}" target="_blank" rel="noopener">Open in Maps</a></dd></div>` : ''}
            ${labs.length > 1 || b.lab_id ? html`<div><dt>Lab</dt><dd><label class="sr-only" for="bk-lab">Lab</label><select id="bk-lab" class="input" data-lab-select>
              ${!labById(s, b.lab_id) ? html`<option value="" selected>Not set</option>` : ''}
              ${labs.map((l) => html`<option value="${l.id}" ${l.id === b.lab_id ? 'selected' : ''}>${l.name}</option>`)}</select></dd></div>` : ''}
            ${b.collected_at ? html`<div><dt>Collected</dt><dd>${fmtDateTime(b.collected_at)}${collector ? ` by ${collector.name}` : ''}${b.amount_collected != null ? html` · <b>${money(b.amount_collected)}</b>` : ''}${b.collected_mode ? ` (${b.collected_mode})` : ''}</dd></div>` : ''}
            ${html`<div><dt><label for="bk-referrer">Referred by</label></dt><dd><select id="bk-referrer" class="input">
                <option value="" ${b.referrer_id ? '' : 'selected'}>${!b.referrer_id && b.referred_by ? `“${b.referred_by}” (not on your list)` : 'Nobody / self'}</option>
                ${referrers.filter((r) => r.active || r.id === b.referrer_id).map((r) => html`<option value="${r.id}" ${r.id === b.referrer_id ? 'selected' : ''}>${r.name}${r.place ? ` · ${r.place}` : ''}</option>`)}
                <option value="${NEW_REFERRER}">+ Add a new referrer…</option></select></dd></div>`}
            ${collectors.length && b.status !== 'cancelled' ? html`<div><dt><label for="bk-drawn">Sample drawn by</label></dt><dd><select id="bk-drawn" class="input">
                <option value="">${b.drawn_by && !collectors.some((c) => c.id === b.drawn_by) ? 'A former staff member' : 'Owner (no incentive)'}</option>
                ${collectors.map((c) => html`<option value="${c.id}" ${c.id === b.drawn_by ? 'selected' : ''}>${c.name}</option>`)}</select></dd></div>` : ''}
            ${b.notes ? html`<div><dt>Customer notes</dt><dd>${b.notes}</dd></div>` : ''}
            <div><dt>Prescription</dt><dd>${b.prescription_path ? html`<button class="link-btn" data-rx>View prescription</button> · ` : ''}<label class="link-btn rx-upload">${b.prescription_path ? 'Replace' : 'Attach a photo or PDF'}<input id="bk-rx" type="file" class="sr-only" accept="image/*,application/pdf" aria-label="${b.prescription_path ? 'Replace' : 'Attach'} prescription"></label></dd></div>
          </dl>
        </section>

        ${home && (openStop || collector) ? html`<section class="card card-pad" id="collector-box">
          <h2 class="side-title">Sample collector</h2>
          ${collectors.length ? html`<div class="row" style="gap:10px;align-items:flex-end">
            <div class="field" style="margin:0;flex:1;min-width:200px"><label for="bk-collector">Assigned to</label>
              <select id="bk-collector" class="input" ${openStop ? '' : 'disabled'}>
                <option value="">Not assigned</option>
                ${sortedCollectors.map((c) => html`<option value="${c.id}" ${c.id === b.collector_id ? 'selected' : ''}>${c.name}${labById(s, c.lab_id) ? ` · ${labById(s, c.lab_id).name}` : ''}</option>`)}</select></div>
            <a class="btn btn-ghost btn-sm" href="#/admin/routes?date=${b.slot_date}&lab=${b.lab_id || ''}">${icon('pin')} Day’s route</a></div>
            <p class="small muted" style="margin:8px 0 0">${openStop ? 'They’ll see this visit in their route on their phone.' : 'This visit is done.'}</p>`
          : html`<p class="small muted" style="margin:0">No collectors yet. Open <a href="#/admin/customers">Customers</a> and choose “Make collector” for a staff member’s account.</p>`}
        </section>` : ''}

        <section class="card card-pad" id="report-box">
          <h2 class="side-title">Report</h2>
          ${lock ? html`<div class="notice notice-warn due-notice report-lock" role="note">${icon('rupee')} <span>${lock}${inv && paidOf(inv) > 0 ? ` ${money(paidOf(inv))} was paid earlier.` : ''}</span></div>` : ''}
          ${b.report_path ? html`<div class="report-row"><span>${icon('file')} Uploaded ${fmtDateTime(b.report_uploaded_at)}</span><button class="btn btn-sm btn-outline" data-report>View</button></div>` : html`<p class="muted small" style="margin-top:0">No report uploaded yet.</p>`}
          ${lock ? '' : html`<form id="report-form" class="report-form" novalidate>
            <label class="sr-only" for="rep-file">Report file</label>
            <input id="rep-file" name="file" type="file" accept="application/pdf,image/*">
            ${b.status !== 'completed' ? html`<p class="small muted" style="margin:0">Uploading the report completes the booking.</p>` : ''}
            <button class="btn btn-primary" type="submit">${icon('download', 'flip')} ${b.report_path ? 'Replace report' : 'Upload report'}</button>
          </form>`}
        </section>

        <section class="card card-pad">
          <h2 class="side-title">Lab notes <span class="muted small">(only staff see these)</span></h2>
          <form id="notes-form"><label class="sr-only" for="adm-notes">Lab notes</label>
            <textarea id="adm-notes" name="admin_notes" class="input" rows="3" placeholder="e.g. patient prefers a call before arriving…">${b.admin_notes || ''}</textarea>
            <button class="btn btn-outline btn-sm" type="submit" style="margin-top:10px">Save notes</button></form>
        </section>
      </div>

      <aside class="stack sticky-side">
        <section class="card card-pad">
          <h2 class="side-title">Contact</h2>
          <div class="stack">
            <a class="btn btn-outline btn-block" href="tel:+91${b.phone}">${icon('phone')} Call ${b.patient_name.split(' ')[0]}</a>
            ${(() => {
              // the message for this step first; the others stay one tap away
              const now = ['sample_collected', 'completed'].includes(b.status) ? ['report', 'review'] : ['pending', 'confirmed'].includes(b.status) ? ['confirm', ...(home ? ['onway'] : [])] : [];
              const all = waTemplates(b, inv);
              const btn = (t, cls) => html`<a class="btn ${cls} btn-block" href="${t.href}" target="_blank" rel="noopener" data-wa="${t.k}">${icon('whatsapp')} ${t.label}</a>`;
              const rest = all.filter((t) => !now.includes(t.k));
              return html`${all.filter((t) => now.includes(t.k)).map((t) => btn(t, 'btn-wa'))}
                ${rest.length ? html`<details class="wa-more"><summary>Other WhatsApp messages</summary><div class="stack">${rest.map((t) => btn(t, 'btn-outline'))}</div></details>` : ''}`;
            })()}
          </div>
        </section>
        <section class="card card-pad">
          <div class="row-between"><h2 class="side-title">Tests & amount</h2>${canSetTests && !noTests ? html`<button class="link-btn small" data-set-tests>Change tests</button>` : ''}</div>
          ${noTests ? html`<p class="small muted" style="margin:0 0 10px">From the prescription: not set yet.</p>` : ''}
          <ul class="price-lines">${b.items.map((l) => html`<li><span>${l.name}</span><span class="num">${Number(l.final) < Number(l.price) ? html`<span class="strike muted small">${money(l.price)}</span> ` : ''}${money(l.final)}</span></li>`)}</ul>
          <div class="summary">
            <div class="summary-line"><span>Tests</span><span class="num">${money(b.subtotal)}</span></div>
            ${Number(b.offer_discount) ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(b.offer_discount)}</span></div>` : ''}
            ${Number(b.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon ${b.coupon_code || ''}</span><span class="num">−${money(b.coupon_discount)}</span></div>` : ''}
            ${home ? html`<div class="summary-line"><span>Home collection</span><span>${Number(b.home_charge) ? money(b.home_charge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
            <div class="summary-line total"><span>Total</span><span class="num">${money(b.total)}</span></div>
          </div>
          <div class="inv-box" id="inv-box">
          ${inv ? html`<p class="small" style="margin:0">${icon('file')} Invoice <b translate="no">${inv.invoice_no}</b> · ${money(inv.total)} · ${payBadge(inv)}</p>
            ${paymentRows(inv)}
            ${paidOf(inv) > 0 && dueOf(inv) > 0 ? html`<div class="summary-line due"><span>Balance due</span><span class="num">${money(dueOf(inv))}</span></div>` : ''}
            <div class="row" style="gap:8px;margin-top:10px">
              <a class="btn btn-outline btn-sm" href="#/invoice/${inv.id}">${icon('printer')} Open / print</a>
              ${dueOf(inv) > 0 ? html`<button class="btn btn-primary btn-sm" data-inv-pay>${icon('check')} Record payment</button>` : ''}
            </div>`
            : b.status === 'cancelled' ? html`<p class="small muted" style="margin:0">Cancelled bookings aren’t billed.</p>`
            : noTests ? html`<p class="small muted" style="margin:0 0 10px">Set the tests from the prescription first. The invoice starts from them.</p>
              ${canSetTests ? html`<button class="btn btn-primary btn-block" data-set-tests>Set the tests</button>` : ''}`
            : html`<p class="small muted" style="margin:0 0 10px">No invoice yet. Check the prices, add any extra tests or a discount, then print or send it.</p>
              <button class="btn btn-primary btn-block" data-inv-new>${icon('file')} Create invoice</button>`}
          </div>
        </section>
      </aside>
    </div>`));

  const setStatus = async (to, btn) => {
    if (to === 'cancelled' && !(await confirmBox(`Cancel booking ${b.booking_no} for ${b.patient_name}?${inv && paidOf(inv) > 0 ? ` The ${money(paidOf(inv))} already paid stays as received: payments are final.` : ''}`, { okText: 'Cancel booking', danger: true }))) return;
    busy(btn, true, 'Saving…');
    try { await api.updateBooking(b.id, statusPatch(b, to)); toast(`Status: ${STATUS[to].label}`); go(`#/admin/booking/${b.id}`); }
    catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
  };
  // "Upload report" (here or from a list, ?report=1) jumps to the report form
  const goToReport = () => { $('#report-box', root).scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#rep-file', root)?.focus({ preventScroll: true }); };
  if (query?.get('report')) requestAnimationFrame(goToReport);
  const openFile = async (getUrl) => {
    const w = window.open('', '_blank');
    try { const url = await getUrl(); if (w) { w.opener = null; w.location = url; } else location.href = url; }
    catch (ex) { w?.close(); toast(ex.message, 'error'); }
  };

  root.addEventListener('click', (e) => {
    const s = e.target.closest('[data-status]'); if (s) setStatus(s.dataset.status, s);
    if (e.target.closest('[data-upload]')) { e.preventDefault(); goToReport(); return; }
    if (e.target.closest('[data-report]')) openFile(() => api.reportUrl(b));
    if (e.target.closest('[data-rx]')) openFile(() => api.prescriptionUrl(b.prescription_path));
    if (e.target.closest('[data-confirm]')) { confirmDialog(b).then((saved) => saved && go(`#/admin/booking/${b.id}`)); return; }
    if (e.target.closest('[data-noshow]')) { noShowDialog(b, inv).then((done) => done && go(`#/admin/booking/${b.id}`)); return; }
    if (e.target.closest('[data-ghost]')) { ghostDialog(b, inv).then((done) => done && go(`#/admin/booking/${b.id}`)); return; }
    if (e.target.closest('[data-reopen]')) { reopenDialog(b, listed).then((done) => done && go(`#/admin/booking/${b.id}`)); return; }
    if (e.target.closest('[data-set-tests]')) { testsDialog(b).then((saved) => { if (saved) go(`#/admin/booking/${b.id}`); }); return; }
    if (e.target.closest('[data-inv-new]')) {
      invoiceDialog({ booking: b }).then((saved) => { if (saved) go(`#/invoice/${saved.id}`); });
    }
    if (e.target.closest('[data-inv-pay]')) {
      recordPaymentDialog(inv).then((saved) => { if (saved) go(`#/admin/booking/${b.id}`); });
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'bk-collector') {
      const sel = e.target; sel.disabled = true;
      // a new assignment goes to the end of that collector's day; reorder on the Routes page
      try { b = await api.updateBooking(b.id, { collector_id: sel.value || null, route_order: null }); toast(sel.value ? `Assigned to ${sel.selectedOptions[0].textContent.split(' · ')[0]}` : 'Collector removed'); }
      catch (ex) { toast(ex.message, 'error'); sel.value = b.collector_id || ''; }
      sel.disabled = false;
    }
    if (e.target.id === 'bk-referrer') {
      const sel = e.target;
      let pick = sel.value;
      if (pick === NEW_REFERRER) { // add them to the list, then link this booking to them
        const typed = !b.referrer_id && b.referred_by ? b.referred_by : '';
        const saved = await referrerForm(typed ? { name: typed, kind: /^dr\b/i.test(typed) ? 'doctor' : 'pharmacy' } : {});
        if (!saved) { sel.value = b.referrer_id || ''; sel.focus(); return; }
        pick = saved.id;
      }
      sel.disabled = true;
      try {
        b = await api.updateBooking(b.id, pick ? { referrer_id: pick } : { referrer_id: null, referred_by: '' });
        if (pick !== sel.value) { go(`#/admin/booking/${b.id}`); toast(`Referred by ${b.referred_by}`); return; } // the new referrer joins the list
        toast(sel.value ? `Referred by ${b.referred_by}` : 'Referrer removed');
      } catch (ex) { toast(ex.message, 'error'); sel.value = b.referrer_id || ''; }
      sel.disabled = false;
    }
    if (e.target.id === 'bk-drawn') {
      const sel = e.target; sel.disabled = true;
      try { b = await api.updateBooking(b.id, { drawn_by: sel.value || null }); toast(sel.value ? `Drawn by ${sel.selectedOptions[0].textContent}` : 'Drawn by the owner'); }
      catch (ex) { toast(ex.message, 'error'); sel.value = b.drawn_by || ''; }
      sel.disabled = false;
    }
    if (e.target.id === 'bk-rx') {
      const file = e.target.files[0]; if (!file) return;
      if (file.size > 3 * 1024 * 1024) { e.target.value = ''; toast('Please choose a file under 3 MB', 'error'); return; }
      try { await api.attachPrescription(b.id, await api.uploadPrescription(file, b)); toast('Prescription attached'); go(`#/admin/booking/${b.id}`); }
      catch (ex) { e.target.value = ''; toast(ex.message, 'error'); }
    }
    if (e.target.id === 'bk-lab') {
      const sel = e.target;
      try { b = await api.updateBooking(b.id, { lab_id: sel.value }); toast(`Lab: ${sel.selectedOptions[0].textContent}`); }
      catch (ex) { toast(ex.message, 'error'); sel.value = b.lab_id || ''; }
    }
  });

  $('#report-form', root)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target; const file = form.elements.file.files[0];
    if (!file) { toast('Choose the report file first', 'error'); form.elements.file.focus(); return; }
    if (file.size > 10 * 1024 * 1024) { toast('Please use a file under 10 MB', 'error'); return; }
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Uploading…');
    try {
      await api.uploadReport(b, file, b.status !== 'completed' ? { status: 'completed' } : {});
      toast('Report uploaded'); go(`#/admin/booking/${b.id}`);
    } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
  });

  $('#notes-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try { b = await api.updateBooking(b.id, { admin_notes: e.target.elements.admin_notes.value.trim() }); toast('Notes saved'); }
    catch (ex) { toast(ex.message, 'error'); }
    busy(btn, false);
  });
}

/**
 * Set or change a booking's tests (mainly for bookings made with a prescription only). Prices come
 * from the catalogue with today's offers, like checkout; the booking's coupon is kept if it still applies.
 */
function testsDialog(b) {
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
async function noShowDialog(b, inv) {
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
async function ghostDialog(b, inv) {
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
function reopenDialog(b, listed) {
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
