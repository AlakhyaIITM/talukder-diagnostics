// Admin: create or edit an invoice — charged price per line, extra tests, home charge,
// extra discount (₹ or %) with a reason, payment status and mode. Totals update as you type.
import { html, render, modal, formData, busy, money, toast } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, itemById } from '../../store.js';
import { priceOf, invoiceLines, invoiceTotals } from '../../pricing.js';
import { searchItems } from '../../search.js';
import { PAYMENT_MODES } from '../../invoice.js';

/**
 * Opens the invoice dialog. `booking` is required for a new invoice; pass `invoice` to edit one.
 * Resolves with the saved invoice, or null if the dialog was closed.
 */
export function invoiceDialog({ booking, invoice }) {
  const src = invoice || booking;
  const st = {
    lines: (src.items || []).map((l) => ({ id: l.id, name: l.name, price: Number(l.price), final: Number(l.final ?? l.price) })),
    coupon: Number(src.coupon_discount) || 0,
  };
  const isHome = src.collection_type === 'home';
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>${invoice ? `Edit invoice ${invoice.invoice_no}` : 'Create invoice'}</h2>
      <p class="muted small" style="margin-top:-6px">${src.patient_name} · Booking ${src.booking_no}</p>
      <form id="invoice-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <span class="label">Tests (change the charged price if needed)</span>
        <ul class="inv-lines" id="inv-lines"></ul>
        <div class="field inv-add">
          <label for="inv-q" class="sr-only">Add a test</label>
          <input id="inv-q" type="search" placeholder="Add a test done at the visit…" autocomplete="off" spellcheck="false">
          <ul id="inv-results" class="pick-list" aria-label="Search results"></ul>
        </div>
        <div class="field-row">
          <div class="field"><label for="inv-home">Home collection charge (₹)</label>
            <input id="inv-home" name="home_charge" type="number" min="0" step="1" inputmode="numeric" value="${Number(src.home_charge) || 0}">
            ${isHome ? '' : html`<span class="hint">Lab visit: usually ₹0.</span>`}</div>
          <div class="field"><span class="label" id="inv-disc-l">Extra discount</span>
            <div class="inv-disc">
              <div class="segmented" role="radiogroup" aria-labelledby="inv-disc-l">
                ${[['flat', '₹'], ['percent', '%']].map(([k, t]) => html`<button type="button" role="radio" data-dtype="${k}" aria-checked="${(src.extra_discount_type || 'flat') === k}" aria-selected="${(src.extra_discount_type || 'flat') === k}" aria-label="${k === 'flat' ? 'Rupees off' : 'Percent off'}">${t}</button>`)}
              </div>
              <input type="hidden" name="extra_discount_type" value="${src.extra_discount_type || 'flat'}">
              <input id="inv-disc" name="extra_discount_value" type="number" min="0" step="1" inputmode="numeric" aria-labelledby="inv-disc-l" value="${Number(src.extra_discount_value) || ''}" placeholder="0">
            </div></div>
        </div>
        <div class="field"><label for="inv-note">Reason for the extra discount</label>
          <input id="inv-note" name="discount_note" value="${src.discount_note || ''}" placeholder="e.g. Senior citizen, staff family, regular patient…" maxlength="80"></div>
        <div class="field-row">
          <div class="field"><span class="label">Payment</span>
            <div class="row" style="gap:16px;min-height:44px">
              <label class="check"><input type="radio" name="payment_status" value="unpaid" ${src.payment_status !== 'paid' ? 'checked' : ''}> Not paid yet</label>
              <label class="check"><input type="radio" name="payment_status" value="paid" ${src.payment_status === 'paid' ? 'checked' : ''}> Paid</label>
            </div></div>
          <div class="field"><label for="inv-mode">Paid by</label>
            <select id="inv-mode" name="payment_mode"><option value="">—</option>${PAYMENT_MODES.map((p) => html`<option ${src.payment_mode === p ? 'selected' : ''}>${p}</option>`)}</select></div>
        </div>
        <div class="summary" id="inv-sum" aria-live="polite"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">${invoice ? 'Save changes' : 'Create invoice'}</button></div>
      </form>`, { wide: true, onClose: () => resolve(saved) });

    const form = m.el.querySelector('#invoice-form');
    const $ = (s) => m.el.querySelector(s);

    const drawLines = () => render($('#inv-lines'), st.lines.map((l, i) => html`<li>
      <span class="inv-name"><b>${l.name}</b>${l.final < l.price ? html`<span class="sub">List ${money(l.price)}</span>` : ''}</span>
      <label class="inv-price"><span class="sr-only">Charged for ${l.name} (₹)</span>
        <input type="number" min="0" step="1" inputmode="numeric" class="num" data-line="${i}" value="${l.final}"></label>
      <button type="button" class="icon-btn" data-drop="${i}" aria-label="Remove ${l.name}">${icon('trash')}</button></li>`));

    const totals = () => {
      const d = formData(form);
      const lines = invoiceLines(st.lines);
      const coupon = Math.min(st.coupon, lines.subtotal - lines.offer_discount);
      const t = invoiceTotals({ ...lines, coupon_discount: coupon, home_charge: d.home_charge || 0, extra_discount_type: d.extra_discount_type, extra_discount_value: d.extra_discount_value || 0 });
      return { d, lines, coupon, t };
    };
    const drawSum = () => {
      const { d, lines, coupon, t } = totals();
      render($('#inv-sum'), html`
        <div class="summary-line"><span>Tests</span><span class="num">${money(lines.subtotal)}</span></div>
        ${lines.offer_discount ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(lines.offer_discount)}</span></div>` : ''}
        ${coupon ? html`<div class="summary-line discount"><span>Coupon ${src.coupon_code || ''}</span><span class="num">−${money(coupon)}</span></div>` : ''}
        ${t.extra_discount ? html`<div class="summary-line discount"><span>Extra discount${d.discount_note ? ` (${d.discount_note})` : ''}</span><span class="num">−${money(t.extra_discount)}</span></div>` : ''}
        ${Number(d.home_charge) ? html`<div class="summary-line"><span>Home collection</span><span class="num">${money(d.home_charge)}</span></div>` : ''}
        <div class="summary-line total"><span>Total</span><span class="num" id="inv-total">${money(t.total)}</span></div>`);
    };
    drawLines(); drawSum();

    const drawResults = (q) => {
      const res = q ? searchItems(store.items, q, itemById).filter((it) => !st.lines.some((x) => x.id === it.id)).slice(0, 6) : [];
      render($('#inv-results'), res.map((it) => html`<li><button type="button" data-add="${it.id}">
        <span><b>${it.name}</b><span class="sub">${it.type === 'package' ? 'Package' : it.category}</span></span>
        <span class="num">${money(priceOf(it, store.offers).final)}</span>${icon('plus')}</button></li>`));
    };

    form.addEventListener('input', (e) => {
      e.target.removeAttribute('aria-invalid');
      if (e.target.id === 'inv-q') { drawResults(e.target.value.trim()); return; }
      if (e.target.dataset.line !== undefined) {
        const v = e.target.value === '' ? 0 : Number(e.target.value);
        st.lines[Number(e.target.dataset.line)].final = Number.isFinite(v) ? v : 0;
      }
      drawSum();
    });
    form.addEventListener('change', drawSum);
    form.addEventListener('click', (e) => {
      const seg = e.target.closest('[data-dtype]');
      if (seg) {
        form.elements.extra_discount_type.value = seg.dataset.dtype;
        form.querySelectorAll('[data-dtype]').forEach((b) => { const on = b === seg; b.setAttribute('aria-checked', on); b.setAttribute('aria-selected', on); });
        drawSum(); return;
      }
      const drop = e.target.closest('[data-drop]');
      if (drop) { st.lines.splice(Number(drop.dataset.drop), 1); drawLines(); drawSum(); return; }
      const add = e.target.closest('[data-add]');
      if (add) {
        const it = itemById(add.dataset.add); const p = priceOf(it, store.offers);
        st.lines.push({ id: it.id, name: it.name, price: p.base, final: p.final });
        $('#inv-q').value = ''; drawResults(''); drawLines(); drawSum();
        $('#inv-q').focus();
      }
    });
    // a payment mode implies "paid"
    form.elements.payment_mode.addEventListener('change', (e) => { if (e.target.value) form.querySelector('input[name="payment_status"][value="paid"]').checked = true; });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { d, lines, t } = totals();
      const err = form.querySelector('.form-error');
      const bad = (msg, el) => { err.textContent = msg; err.hidden = false; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
      if (!st.lines.length) return bad('Add at least one test.', $('#inv-q'));
      const badIdx = st.lines.findIndex((l) => !(l.final >= 0));
      if (badIdx >= 0) return bad('Charged prices must be ₹0 or more.', form.querySelector(`[data-line="${badIdx}"]`));
      if (d.home_charge != null && d.home_charge < 0) return bad('Home collection charge must be ₹0 or more.', form.elements.home_charge);
      const dv = Number(d.extra_discount_value) || 0;
      if (dv < 0) return bad('The extra discount must be 0 or more.', form.elements.extra_discount_value);
      if (d.extra_discount_type === 'percent' && dv > 100) return bad('A % discount can’t be more than 100.', form.elements.extra_discount_value);
      if (t.extra_discount > 0 && !d.discount_note) return bad('Please give a reason for the extra discount. It is printed on the invoice.', form.elements.discount_note);
      if (d.payment_status === 'paid' && !d.payment_mode) return bad('How was it paid? Choose cash, UPI, card or bank transfer.', form.elements.payment_mode);
      const payload = {
        items: lines.items, home_charge: Number(d.home_charge) || 0,
        extra_discount_type: d.extra_discount_type, extra_discount_value: dv, discount_note: dv ? d.discount_note : '',
        payment_status: d.payment_status, payment_mode: d.payment_status === 'paid' ? d.payment_mode : '',
      };
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = invoice ? await api.updateInvoice(invoice.id, payload) : await api.createInvoice(booking.id, payload);
        toast(invoice ? `Invoice ${saved.invoice_no} saved` : `Invoice ${saved.invoice_no} created`);
        m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

/** Quick "mark as paid": one tap per payment mode. Resolves with the updated invoice, or null. */
export function markPaidDialog(inv) {
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>Mark ${inv.invoice_no} as paid</h2>
      <p class="muted">${money(inv.total)} from ${inv.patient_name}. How was it paid?</p>
      <div class="pay-modes">${PAYMENT_MODES.map((p) => html`<button class="btn btn-outline" data-mode="${p}">${p}</button>`)}</div>`,
    { onClose: () => resolve(saved) });
    m.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      busy(b, true, 'Saving…');
      try { saved = await api.updateInvoice(inv.id, { payment_status: 'paid', payment_mode: b.dataset.mode }); toast(`${saved.invoice_no}: paid by ${saved.payment_mode}`); m.close(); }
      catch (ex) { busy(b, false); toast(ex.message, 'error'); }
    });
  });
}
