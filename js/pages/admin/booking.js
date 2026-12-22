// Admin booking detail: status steps, WhatsApp/call templates, report upload, notes, price-change warning, invoice.
import { html, render, $, money, fmtDate, fmtDateTime, toast, busy, confirmBox, statusBadge, STATUS } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle, go } from '../../nav.js';
import { GENDER } from '../../people.js';
import { shell, NEXT, waTemplates, priceChanges, whenText } from './shared.js';
import { invoiceDialog, markPaidDialog } from './invoice-form.js';

const FLOW = ['pending', 'confirmed', 'sample_collected', 'completed'];

export default async function bookingAdmin(root, { id }) {
  let b;
  try { b = await api.getBooking(id); } catch {
    render(root, shell('bookings', 'Booking not found', html`<div class="empty card card-pad"><a class="btn btn-primary" href="#/admin/bookings">Back to bookings</a></div>`));
    return;
  }
  const invoices = await api.listInvoices().catch(() => []);
  const inv = invoices.find((i) => i.booking_id === b.id);
  setTitle(`${b.booking_no} · Admin`);
  const home = b.collection_type === 'home';
  const changes = priceChanges(b);
  const next = NEXT[b.status];
  const idx = FLOW.indexOf(b.status);

  render(root, shell('bookings', html`Booking <span translate="no">${b.booking_no}</span>`, html`
    <a class="back-link" href="#/admin/bookings">${icon('chevron', 'flip')} Bookings</a>
    <div class="detail-grid">
      <div class="stack">
        <section class="card card-pad">
          <div class="row-between"><div>${statusBadge(b.status)} ${b.source === 'walkin' ? html`<span class="mini-tag">Walk-in / phone</span>` : html`<span class="mini-tag">Online</span>`}</div>
            <span class="muted small">Booked ${fmtDateTime(b.created_at)}</span></div>
          ${b.status === 'cancelled' ? html`<p class="notice" style="margin:16px 0 0">This booking is cancelled.</p>` : html`
            <ol class="steps" aria-label="Status">${FLOW.map((s, i) => html`<li class="${i < idx ? 'done' : i === idx ? 'current' : ''}">${STATUS[s].label}</li>`)}</ol>`}
          <div class="status-actions">
            ${next ? html`<button class="btn btn-primary" data-status="${next[0]}">${icon('check')} ${next[1]}</button>` : ''}
            ${b.status === 'cancelled' ? html`<button class="btn btn-outline" data-status="pending">Restore booking</button>` : ''}
            ${b.status === 'completed' ? html`<button class="btn btn-ghost" data-status="sample_collected">Undo completed</button>` : ''}
            ${!['completed', 'cancelled'].includes(b.status) ? html`<button class="btn btn-ghost danger-text" data-status="cancelled">Cancel booking</button>` : ''}
          </div>
        </section>

        ${changes.length ? html`<div class="notice notice-warn">${icon('tag')} <b>Prices changed since this booking:</b>
          ${changes.map((c) => html`<div class="small">${c.name}: booked ${money(c.final)}, ${c.now === null ? 'no longer in the catalogue' : `now ${money(c.now)}`}</div>`)}
          <div class="small">The booked prices are kept. You can adjust them on the invoice.</div></div>` : ''}

        <section class="card card-pad">
          <h2 class="side-title">Patient & visit</h2>
          <dl class="detail-facts">
            <div><dt>Patient</dt><dd><b>${b.patient_name}</b>${b.patient_age != null ? ` · ${b.patient_age} yrs` : ''}${GENDER[b.patient_gender] ? ` · ${GENDER[b.patient_gender]}` : ''}</dd></div>
            <div><dt>Phone</dt><dd><a href="tel:+91${b.phone}">+91 ${b.phone}</a></dd></div>
            <div><dt>${home ? 'Home collection' : 'Lab visit'}</dt><dd>${whenText(b)}</dd></div>
            ${home ? html`<div><dt>Address</dt><dd>${b.address} <a class="small" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}" target="_blank" rel="noopener">Open in Maps</a></dd></div>` : ''}
            ${b.referred_by ? html`<div><dt>Referred by</dt><dd>${b.referred_by}</dd></div>` : ''}
            ${b.notes ? html`<div><dt>Customer notes</dt><dd>${b.notes}</dd></div>` : ''}
            ${b.prescription_path ? html`<div><dt>Prescription</dt><dd><button class="link-btn" data-rx>View prescription</button></dd></div>` : ''}
          </dl>
        </section>

        <section class="card card-pad">
          <h2 class="side-title">Report</h2>
          ${b.report_path ? html`<div class="report-row"><span>${icon('file')} Uploaded ${fmtDateTime(b.report_uploaded_at)}</span><button class="btn btn-sm btn-outline" data-report>View</button></div>` : html`<p class="muted small" style="margin-top:0">No report uploaded yet.</p>`}
          <form id="report-form" class="report-form" novalidate>
            <label class="sr-only" for="rep-file">Report file</label>
            <input id="rep-file" name="file" type="file" accept="application/pdf,image/*">
            ${b.status !== 'completed' ? html`<label class="check"><input type="checkbox" name="complete" checked> Mark booking as completed</label>` : ''}
            <button class="btn btn-primary" type="submit">${icon('download', 'flip')} ${b.report_path ? 'Replace report' : 'Upload report'}</button>
          </form>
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
            ${waTemplates(b).map((t) => html`<a class="btn btn-wa btn-block" href="${t.href}" target="_blank" rel="noopener" data-wa="${t.k}">${icon('whatsapp')} ${t.label}</a>`)}
          </div>
        </section>
        <section class="card card-pad">
          <h2 class="side-title">Tests & amount</h2>
          <ul class="price-lines">${b.items.map((l) => html`<li><span>${l.name}</span><span class="num">${Number(l.final) < Number(l.price) ? html`<span class="strike muted small">${money(l.price)}</span> ` : ''}${money(l.final)}</span></li>`)}</ul>
          <div class="summary">
            <div class="summary-line"><span>Tests</span><span class="num">${money(b.subtotal)}</span></div>
            ${Number(b.offer_discount) ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(b.offer_discount)}</span></div>` : ''}
            ${Number(b.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon ${b.coupon_code || ''}</span><span class="num">−${money(b.coupon_discount)}</span></div>` : ''}
            ${home ? html`<div class="summary-line"><span>Home collection</span><span>${Number(b.home_charge) ? money(b.home_charge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
            <div class="summary-line total"><span>Total</span><span class="num">${money(b.total)}</span></div>
          </div>
          <div class="inv-box" id="inv-box">
          ${inv ? html`<p class="small" style="margin:0">${icon('file')} Invoice <b translate="no">${inv.invoice_no}</b> · ${money(inv.total)} ·
              ${inv.payment_status === 'paid' ? html`<span class="badge st-completed">Paid${inv.payment_mode ? ` · ${inv.payment_mode}` : ''}</span>` : html`<span class="badge st-pending">Unpaid</span>`}</p>
            <div class="row" style="gap:8px;margin-top:10px">
              <a class="btn btn-outline btn-sm" href="#/invoice/${inv.id}">${icon('printer')} Open / print</a>
              ${inv.payment_status === 'paid' ? '' : html`<button class="btn btn-primary btn-sm" data-inv-paid>${icon('check')} Mark paid</button>`}
            </div>`
            : b.status === 'cancelled' ? html`<p class="small muted" style="margin:0">Cancelled bookings aren’t billed.</p>`
            : html`<p class="small muted" style="margin:0 0 10px">No invoice yet. Check the prices, add any extra tests or a discount, then print or send it.</p>
              <button class="btn btn-primary btn-block" data-inv-new>${icon('file')} Create invoice</button>`}
          </div>
        </section>
      </aside>
    </div>`));

  const setStatus = async (to, btn) => {
    if (to === 'cancelled' && !(await confirmBox(`Cancel booking ${b.booking_no} for ${b.patient_name}?`, { okText: 'Cancel booking', danger: true }))) return;
    if (to === 'completed' && !b.report_path && !(await confirmBox('No report has been uploaded. Mark as completed anyway?', { okText: 'Mark completed' }))) return;
    busy(btn, true, 'Saving…');
    try { await api.updateBooking(b.id, { status: to }); toast(`Status: ${STATUS[to].label}`); go(`#/admin/booking/${b.id}`); }
    catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
  };
  const openFile = async (getUrl) => {
    const w = window.open('', '_blank');
    try { const url = await getUrl(); if (w) { w.opener = null; w.location = url; } else location.href = url; }
    catch (ex) { w?.close(); toast(ex.message, 'error'); }
  };

  root.addEventListener('click', (e) => {
    const s = e.target.closest('[data-status]'); if (s) setStatus(s.dataset.status, s);
    if (e.target.closest('[data-report]')) openFile(() => api.reportUrl(b));
    if (e.target.closest('[data-rx]')) openFile(() => api.prescriptionUrl(b.prescription_path));
    if (e.target.closest('[data-inv-new]')) {
      invoiceDialog({ booking: b }).then((saved) => { if (saved) go(`#/invoice/${saved.id}`); });
    }
    if (e.target.closest('[data-inv-paid]')) {
      markPaidDialog(inv).then((saved) => { if (saved) go(`#/admin/booking/${b.id}`); });
    }
  });

  $('#report-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target; const file = form.elements.file.files[0];
    if (!file) { toast('Choose the report file first', 'error'); form.elements.file.focus(); return; }
    if (file.size > 10 * 1024 * 1024) { toast('Please use a file under 10 MB', 'error'); return; }
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Uploading…');
    try {
      await api.uploadReport(b, file, form.elements.complete?.checked ? { status: 'completed' } : {});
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
