// Admin booking page: one sheet.
//   1. Who, when, Call / WhatsApp, and the one next step (stage.js) with the closing actions as quiet links.
//   2. Tests & bill: what was booked, what is paid and due, the report.
//   3. Details (folded): lab, phlebotomist, referred by, drawn by, prescription, notes.
// Every step button runs from actions.js, the same code the Today queue uses.
import { html, raw, render, $, money, fmtDateTime, toast, busy, saving, rowSaving, statusBadge, STATUS, normalizePhone, confirmBox } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { GENDER } from '../../people.js';
import { shell, waTemplates, priceChanges, whenText, redraw } from './shared.js';
import { payBadge, paymentRows } from '../../invoice.js';
import { paidOf, unpaidOf } from '../../pricing.js';
import { rxOnly } from '../../items.js';
import { store } from '../../store.js';
import { labsOf, labById, placeOf, mapsSearch } from '../../labs.js';
import { NEW as NEW_REFERRER } from '../../referrals.js';
import { referrerForm } from './referrals.js';
import { stageOf, billOf, CLOSED } from '../../stage.js';
import { wireActions, waFor, blackText } from './actions.js';
import { bookingCost, categoryName, SAMPLE_POINT_KINDS } from '../../money.js';
import { expenseDialog } from './money-shared.js';

const FLOW = ['pending', 'confirmed', 'sample_collected', 'completed'];
const OPEN_KEY = 'td_booking_details_open'; // Details stays open or closed as you left it

export default async function bookingAdmin(root, { id, query }) {
  let b;
  try { b = await api.getBooking(id); } catch {
    render(root, shell('', 'Booking not found', html`<div class="empty card card-pad"><a class="btn btn-primary" href="#/admin">Back to Today</a></div>`));
    return;
  }
  const [invoices, collectors, referrers, blacklist, expenses, stock] = await Promise.all([api.listInvoices().catch(() => []), api.listCollectors().catch(() => []), api.listReferrers().catch(() => []), api.listBlacklist().catch(() => []), api.listExpenses().catch(() => []), api.listStock().catch(() => ({ items: [], moves: [] }))]);
  const s = store.settings;
  const labs = labsOf(s);
  const inv = invoices.find((i) => i.booking_id === b.id);
  const stage = stageOf(b, inv);
  const bill = billOf(b, inv);
  const collector = collectors.find((c) => c.id === b.collector_id);
  const sortedCollectors = [...collectors].sort((x, y) => (y.lab_id === b.lab_id) - (x.lab_id === b.lab_id) || x.name.localeCompare(y.name));
  const openStop = ['pending', 'confirmed'].includes(b.status);
  const closed = CLOSED.includes(b.status);
  const listed = blacklist.find((x) => x.phone === normalizePhone(b.phone));
  const home = b.collection_type === 'home';
  const changes = priceChanges(b);
  const noTests = rxOnly(b);
  const canSetTests = !inv && ['pending', 'confirmed', 'sample_collected'].includes(b.status);
  const idx = FLOW.indexOf(b.status);
  const wa = waFor(b, inv, stage.key);
  const otherWa = waTemplates(b, inv).filter((t) => t.k !== wa?.k);
  const detailsOpen = sessionStorage.getItem(OPEN_KEY) === '1' || !!query?.get('details');
  const src = inv || b; // the bill once it exists, the booking before
  const costs = bookingCost(expenses, b.id, bill.total);
  const partners = referrers.filter((r) => r.id === b.sample_partner_id || (SAMPLE_POINT_KINDS.includes(r.kind) && r.active));
  const usedHere = stock.moves.filter((m) => m.booking_id === b.id && m.reason === 'used').map((m) => `${stock.items.find((i) => i.id === m.item_id)?.name || 'Item'} × ${-m.qty}`);
  const drawnDone = ['sample_collected', 'completed', 'ghosted'].includes(b.status);
  setTitle(`${b.booking_no} · Admin`);

  const stepBtn = () => {
    if (stage.key === 'send') return html`<a class="btn btn-wa btn-block btn-lg" data-act="send" data-id="${b.id}" href="${wa.href}" target="_blank" rel="noopener">${icon('whatsapp')} Send report on WhatsApp</a>`;
    if (stage.key === 'done') return html`<p class="step-done">${icon('check')} ${b.report_sent_at ? `Report sent ${fmtDateTime(b.report_sent_at)}.` : 'Done.'}</p>`;
    if (stage.key === 'closed') return b.status === 'cancelled' ? html`<button class="btn btn-outline btn-block" data-act="restore" data-id="${b.id}">Restore booking</button>`
      : html`<button class="btn btn-outline btn-block" data-act="reopen" data-id="${b.id}" data-listed="${listed ? '1' : ''}">Reopen booking…</button>`;
    return html`<button class="btn btn-primary btn-block btn-lg" data-act="${stage.key}" data-id="${b.id}">${stage.label}</button>
      ${stage.hint ? html`<p class="small muted step-hint">${stage.hint}</p>` : ''}`;
  };

  render(root, shell('', html`Booking <span translate="no">${b.booking_no}</span>`, html`
    <a class="back-link" href="#/admin">${icon('chevron', 'flip')} Today</a>
    <div class="sheet">
      <section class="card card-pad sheet-head">
        <div class="row-between"><div>${statusBadge(b.status)} <span class="mini-tag">${b.source === 'walkin' ? 'Walk-in / phone' : 'Online'}</span></div>
          <span class="muted small">Booked ${fmtDateTime(b.created_at)}</span></div>
        <h2 class="sheet-name">${b.patient_name}<span class="muted">${b.patient_age != null ? ` · ${b.patient_age} yrs` : ''}${GENDER[b.patient_gender] ? ` · ${GENDER[b.patient_gender]}` : ''}</span></h2>
        <p class="sheet-when">${icon(home ? 'home' : 'pin')} <span>${home ? 'Home collection' : 'Lab visit'} · ${whenText(b)}${home ? html`<br><span class="muted">${b.address}</span> <a class="small" href="${mapsSearch(placeOf(b))}" target="_blank" rel="noopener">Maps</a>` : labById(s, b.lab_id) ? ` · ${labById(s, b.lab_id).name}` : ''}</span></p>
        <div class="sheet-contact">
          <a class="btn btn-outline btn-sm" href="tel:+91${b.phone}">${icon('phone')} Call +91 ${b.phone}</a>
          ${wa ? html`<a class="btn btn-outline btn-sm" href="${wa.href}" target="_blank" rel="noopener" data-wa="${wa.k}" ${stage.key === 'send' && wa.k === 'report' ? raw(`data-act="send" data-id="${b.id}"`) : ''}>${icon('whatsapp')} ${wa.label}</a>` : ''}
          ${otherWa.length ? html`<details class="wa-more"><summary>More messages</summary><div class="stack">${otherWa.map((t) => html`<a class="btn btn-outline btn-sm" href="${t.href}" target="_blank" rel="noopener" data-wa="${t.k}">${icon('whatsapp')} ${t.label}</a>`)}</div></details>` : ''}
        </div>
        ${listed ? html`<p class="notice notice-bad" role="note"><b>Blacklisted number.</b> ${blackText(listed)} Manage it in <a href="#/admin/customers">Patients</a>.</p>` : ''}
        ${b.status === 'cancelled' ? html`<p class="notice">This booking is cancelled.</p>`
        : b.status === 'ghosted' ? html`<p class="notice notice-bad closed-note">Closed as unpaid: the patient didn’t pay after the blood draw.${inv ? ` ${money(paidOf(inv))} was paid, ${money(unpaidOf(inv))} written off.` : ` ${money(b.total)} not paid.`}</p>`
        : b.status === 'no_show' ? html`<p class="notice notice-bad closed-note">Closed as a no-show: the patient didn’t come for the visit.${inv && paidOf(inv) > 0 ? ` The advance of ${money(paidOf(inv))} was kept.` : ''}</p>`
        : html`<ol class="steps steps-mini" aria-label="Progress">${FLOW.map((x, i) => html`<li class="${i < idx ? 'done' : i === idx ? 'current' : ''}">${x === 'sample_collected' ? 'Sample taken' : STATUS[x].label}</li>`)}</ol>`}
        <div class="sheet-step">${stepBtn()}</div>
        ${!closed && b.status !== 'completed' ? html`<div class="status-more">
          ${openStop ? html`<button class="link-btn" data-act="noshow" data-id="${b.id}">Didn’t show up…</button>` : ''}
          ${b.status === 'sample_collected' && bill.due > 0 ? html`<button class="link-btn" data-act="unpaid" data-id="${b.id}">Didn’t pay…</button>` : ''}
          <button class="link-btn danger-text" data-act="cancel" data-id="${b.id}">Cancel booking</button>
        </div>` : b.status === 'completed' ? html`<div class="status-more"><button class="link-btn" data-act="undo" data-id="${b.id}">Undo completed</button></div>` : ''}
      </section>

      <section class="card card-pad sheet-bill" id="bill-box">
        <div class="row-between"><h2 class="side-title">Tests & bill</h2>${canSetTests && !noTests ? html`<button class="link-btn small" data-act="set_tests" data-id="${b.id}">Change tests</button>` : ''}</div>
        ${noTests && b.status !== 'cancelled' ? html`<div class="notice notice-warn rx-todo" role="note">${icon('file')}
          <div><b>Booked with a prescription. No tests set yet.</b>
            <p class="small" style="margin:4px 0 10px">Open the prescription, call ${b.patient_name.split(' ')[0]} with the tests and the price, then set them here.</p>
            <div class="row" style="gap:8px">${b.prescription_path ? html`<button class="btn btn-outline btn-sm" data-rx>${icon('file')} Open prescription</button>` : ''}
              ${canSetTests ? html`<button class="btn btn-primary btn-sm" data-act="set_tests" data-id="${b.id}">Set the tests</button>` : ''}</div></div></div>` : ''}
        ${changes.length ? html`<div class="notice notice-warn small">${icon('tag')} <span><b>Prices changed since this booking:</b>
          ${changes.map((c) => html`<span class="block">${c.name}: booked ${money(c.final)}, ${c.now === null ? 'no longer in the catalogue' : `now ${money(c.now)}`}</span>`)}
          The booked prices are kept; change them with Edit bill.</span></div>` : ''}
        <ul class="price-lines">${(src.items || []).map((l) => html`<li><span>${l.name}</span><span class="num">${Number(l.final) < Number(l.price) ? html`<span class="strike muted small">${money(l.price)}</span> ` : ''}${money(l.final)}</span></li>`)}</ul>
        <div class="summary">
          ${Number(src.offer_discount) ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(src.offer_discount)}</span></div>` : ''}
          ${Number(src.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon ${b.coupon_code || ''}</span><span class="num">−${money(src.coupon_discount)}</span></div>` : ''}
          ${inv && Number(inv.extra_discount) ? html`<div class="summary-line discount"><span>Discount${inv.discount_note ? ` (${inv.discount_note})` : ''}</span><span class="num">−${money(inv.extra_discount)}</span></div>` : ''}
          ${home ? html`<div class="summary-line"><span>Home collection</span><span>${Number(src.home_charge) ? money(src.home_charge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
          <div class="summary-line total"><span>Total</span><span class="num">${money(bill.total)}</span></div>
          ${inv ? paymentRows(inv) : bill.paid ? html`<p class="small muted" style="margin:6px 0 0">${money(bill.paid)} taken at the visit (${b.collected_mode}): it goes on the bill when the bill is made.</p>` : ''}
          ${bill.paid && bill.due > 0 ? html`<div class="summary-line due"><span>Balance due</span><span class="num">${money(bill.due)}</span></div>` : ''}
        </div>
        ${inv ? html`<p class="small inv-line">${icon('file')} Bill <b translate="no">${inv.invoice_no}</b> · ${payBadge(inv)}</p>` : ''}
        <div class="row bill-actions">
          ${!closed && !noTests && bill.due > 0 && stage.key !== 'pay' ? html`<button class="btn btn-outline btn-sm" data-act="pay" data-id="${b.id}">${icon('rupee')} Take payment</button>` : ''}
          ${b.status !== 'cancelled' && !noTests ? html`<button class="btn btn-ghost btn-sm" data-act="edit_bill" data-id="${b.id}">Edit bill</button>` : ''}
          ${inv ? html`<a class="btn btn-ghost btn-sm" href="#/invoice/${inv.id}">${icon('printer')} Print</a>` : ''}
        </div>
        <div class="bill-costs" id="cost-box">
          ${costs.list.length ? html`<ul class="cost-lines">${costs.list.map((e) => html`<li><span>${categoryName(e.category)}${e.note ? html` <span class="muted small">· ${e.note}</span>` : ''}</span>
              <span class="num">−${money(e.amount)} <button class="icon-btn icon-btn-sm" data-del-cost="${e.id}" aria-label="Delete cost of ${money(e.amount)}">${icon('trash')}</button></span></li>`)}</ul>
            <p class="small cost-margin">Cost <b class="num">${money(costs.cost)}</b> · Margin <b class="num ${costs.margin < 0 ? 'loss' : ''}">${money(costs.margin)}</b></p>` : ''}
          ${usedHere.length ? html`<p class="small muted used-line">${icon('box')} Used: ${usedHere.join(' · ')}</p>` : ''}
          <div class="row cost-actions">
            ${drawnDone ? html`<button class="btn btn-sm ${b.status === 'completed' && !b.costs_checked_at ? 'btn-outline' : 'btn-ghost'}" data-act="costs" data-id="${b.id}">${icon('box')} ${b.costs_checked_at ? 'Change costs & materials' : 'Enter costs & materials'}</button>` : ''}
            ${b.status !== 'cancelled' ? html`<button class="link-btn small" data-add-cost>${icon('plus')} Add cost</button>` : ''}
          </div>
        </div>
        <div class="bill-report" id="report-box">
          ${b.report_path ? html`<span>${icon('file')} Report uploaded ${fmtDateTime(b.report_uploaded_at)}</span>
            <span class="row" style="gap:6px"><button class="btn btn-sm btn-outline" data-report>View</button><button class="btn btn-sm btn-ghost" data-act="upload" data-id="${b.id}">Replace</button></span>`
          : html`<span class="muted small">${icon('file')} No report yet${b.status === 'sample_collected' && bill.due > 0 ? ': it can be uploaded once the bill is paid' : ''}.</span>`}
        </div>
      </section>

      <details class="card sheet-more" id="details" ${detailsOpen ? 'open' : ''}>
        <summary class="card-pad"><span class="side-title">Details</span><span class="muted small">Lab, phlebotomist, referred by, prescription, notes</span></summary>
        <div class="card-pad sheet-more-body">
          <dl class="detail-facts">
            ${labs.length > 1 || b.lab_id ? html`<div><dt><label for="bk-lab">Lab</label></dt><dd><select id="bk-lab" class="input">
              ${!labById(s, b.lab_id) ? html`<option value="" selected>Not set</option>` : ''}
              ${labs.map((l) => html`<option value="${l.id}" ${l.id === b.lab_id ? 'selected' : ''}>${l.name}</option>`)}</select></dd></div>` : ''}
            ${collectors.length ? html`<div><dt><label for="bk-collector">Phlebotomist</label></dt><dd><select id="bk-collector" class="input" ${openStop ? '' : 'disabled'}>
                <option value="">Not assigned</option>
                ${sortedCollectors.map((c) => html`<option value="${c.id}" ${c.id === b.collector_id ? 'selected' : ''}>${c.name}${labById(s, c.lab_id) ? ` · ${labById(s, c.lab_id).name}` : ''}</option>`)}</select>
              ${home ? html`<a class="small" href="#/admin/routes?date=${b.slot_date}&lab=${b.lab_id || ''}">${icon('pin')} Day’s route</a>` : ''}</dd></div>` : ''}
            <div><dt><label for="bk-referrer">Referred by</label></dt><dd><select id="bk-referrer" class="input">
                <option value="" ${b.referrer_id ? '' : 'selected'}>${!b.referrer_id && b.referred_by ? `“${b.referred_by}” (not on your list)` : 'Nobody / self'}</option>
                ${referrers.filter((r) => r.active || r.id === b.referrer_id).map((r) => html`<option value="${r.id}" ${r.id === b.referrer_id ? 'selected' : ''}>${r.name}${r.place ? ` · ${r.place}` : ''}</option>`)}
                <option value="${NEW_REFERRER}">+ Add a new referrer…</option></select></dd></div>
            ${collectors.length && b.status !== 'cancelled' ? html`<div><dt><label for="bk-drawn">Sample drawn by</label></dt><dd><select id="bk-drawn" class="input">
                <option value="">${b.drawn_by && !collectors.some((c) => c.id === b.drawn_by) ? 'A former phlebotomist' : 'Me'}</option>
                ${collectors.map((c) => html`<option value="${c.id}" ${c.id === b.drawn_by ? 'selected' : ''}>${c.name}</option>`)}</select></dd></div>` : ''}
            ${partners.length && b.status !== 'cancelled' ? html`<div><dt><label for="bk-partner">Taken at a pharmacy</label></dt><dd><select id="bk-partner" class="input">
                <option value="">No</option>
                ${partners.map((r) => html`<option value="${r.id}" ${r.id === b.sample_partner_id ? 'selected' : ''}>${r.name}</option>`)}</select></dd></div>` : ''}
            ${b.collected_at ? html`<div><dt>Sample taken</dt><dd>${fmtDateTime(b.collected_at)}${collector ? ` by ${collector.name}` : ''}${b.amount_collected != null ? html` · <b>${money(b.amount_collected)}</b>` : ''}${b.collected_mode ? ` (${b.collected_mode})` : ''}</dd></div>` : ''}
            ${b.sample_fee != null ? html`<div><dt>Fee for taking it</dt><dd><b class="num">${money(b.sample_fee)}</b> <span class="muted small">(change in costs &amp; materials)</span></dd></div>` : ''}
            <div><dt>Prescription</dt><dd>${b.prescription_path ? html`<button class="link-btn" data-rx>View prescription</button> · ` : ''}<label class="link-btn rx-upload">${b.prescription_path ? 'Replace' : 'Attach a photo or PDF'}<input id="bk-rx" type="file" class="sr-only" accept="image/*,application/pdf" aria-label="${b.prescription_path ? 'Replace' : 'Attach'} prescription"></label></dd></div>
            ${b.notes ? html`<div><dt>Customer notes</dt><dd>${b.notes}</dd></div>` : ''}
          </dl>
          <form id="notes-form" class="notes-form"><label for="adm-notes">Lab notes <span class="muted small">(only staff see these)</span></label>
            <textarea id="adm-notes" name="admin_notes" class="input" rows="3" placeholder="e.g. patient prefers a call before arriving…">${b.admin_notes || ''}</textarea>
            <button class="btn btn-outline btn-sm" type="submit">Save notes</button></form>
        </div>
      </details>
    </div>`));

  const reload = () => redraw(`#/admin/booking/${b.id}`);
  wireActions(root, async () => ({ b, inv, collectors }), reload);
  $('#details', root).addEventListener('toggle', (e) => sessionStorage.setItem(OPEN_KEY, e.target.open ? '1' : '0'));
  // an old "Upload report" link (?report=1) opens the upload straight away
  if (query?.get('report') && stage.key === 'upload') requestAnimationFrame(() => root.querySelector('.sheet-step [data-act="upload"]')?.click());

  const openFile = async (getUrl) => {
    const w = window.open('', '_blank');
    try { const url = await getUrl(); if (w) { w.opener = null; w.location = url; } else location.href = url; }
    catch (ex) { w?.close(); toast(ex.message, 'error'); }
  };
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-add-cost]')) { if (await expenseDialog({ booking_id: b.id }, { bookingLabel: `${b.patient_name} · Booking ${b.booking_no}` })) reload(); return; }
    const dc = e.target.closest('[data-del-cost]');
    if (dc) {
      const x = costs.list.find((c) => c.id === dc.dataset.delCost);
      if (!(await confirmBox(`Delete the cost of ${money(x.amount)}?`, { okText: 'Delete', danger: true }))) return;
      rowSaving(dc);
      try { await api.deleteExpense(x.id); toast('Cost deleted'); reload(); } catch (ex) { rowSaving(dc, false); toast(ex.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-report]')) openFile(() => api.reportUrl(b));
    if (e.target.closest('[data-rx]')) openFile(() => api.prescriptionUrl(b.prescription_path));
  });

  root.addEventListener('change', async (e) => {
    const sel = e.target;
    if (sel.id === 'bk-collector') {
      const s = saving(sel);
      // a new assignment goes to the end of that collector's day; reorder on Home visits
      try { b = await api.updateBooking(b.id, { collector_id: sel.value || null, route_order: null }); s.ok(); toast(sel.value ? `Assigned to ${sel.selectedOptions[0].textContent.split(' · ')[0]}` : 'Phlebotomist removed'); }
      catch (ex) { s.fail(); toast(ex.message, 'error'); sel.value = b.collector_id || ''; }
    }
    if (sel.id === 'bk-referrer') {
      let pick = sel.value;
      if (pick === NEW_REFERRER) { // add them to the list, then link this booking to them
        const typed = !b.referrer_id && b.referred_by ? b.referred_by : '';
        const saved = await referrerForm(typed ? { name: typed, kind: /^dr\b/i.test(typed) ? 'doctor' : 'pharmacy' } : {});
        if (!saved) { sel.value = b.referrer_id || ''; sel.focus(); return; }
        pick = saved.id;
      }
      const s = saving(sel);
      try {
        b = await api.updateBooking(b.id, pick ? { referrer_id: pick } : { referrer_id: null, referred_by: '' });
        s.ok();
        if (pick !== sel.value) { reload(); toast(`Referred by ${b.referred_by}`); return; } // the new referrer joins the list
        toast(sel.value ? `Referred by ${b.referred_by}` : 'Referrer removed');
      } catch (ex) { s.fail(); toast(ex.message, 'error'); sel.value = b.referrer_id || ''; }
    }
    if (sel.id === 'bk-drawn') {
      const s = saving(sel);
      try { b = await api.updateBooking(b.id, { drawn_by: sel.value || null }); s.ok(); toast(sel.value ? `Drawn by ${sel.selectedOptions[0].textContent}` : 'Drawn by me'); }
      catch (ex) { s.fail(); toast(ex.message, 'error'); sel.value = b.drawn_by || ''; }
    }
    if (sel.id === 'bk-partner') {
      const s = saving(sel);
      try { b = await api.updateBooking(b.id, { sample_partner_id: sel.value || null }); s.ok(); toast(sel.value ? `Sample taken by ${sel.selectedOptions[0].textContent.split(' · ')[0]}` : 'Taken by the lab'); }
      catch (ex) { s.fail(); toast(ex.message, 'error'); sel.value = b.sample_partner_id || ''; }
    }
    if (sel.id === 'bk-rx') {
      const file = sel.files[0]; if (!file) return;
      if (file.size > 3 * 1024 * 1024) { sel.value = ''; toast('Please choose a file under 3 MB', 'error'); return; }
      const s = saving(sel, 'Uploading…');
      try { await api.attachPrescription(b.id, await api.uploadPrescription(file, b)); s.ok('✓ Attached'); toast('Prescription attached'); reload(); }
      catch (ex) { s.fail('Not attached'); sel.value = ''; toast(ex.message, 'error'); }
    }
    if (sel.id === 'bk-lab') {
      const s = saving(sel);
      try { b = await api.updateBooking(b.id, { lab_id: sel.value }); s.ok(); toast(`Lab: ${sel.selectedOptions[0].textContent}`); }
      catch (ex) { s.fail(); toast(ex.message, 'error'); sel.value = b.lab_id || ''; }
    }
  });

  $('#notes-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try { b = await api.updateBooking(b.id, { admin_notes: e.target.elements.admin_notes.value.trim() }); toast('Notes saved'); }
    catch (ex) { toast(ex.message, 'error'); }
    busy(btn, false);
  });
}
