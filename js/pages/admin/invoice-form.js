// Admin: create or edit an invoice — charged price per line, extra tests, home charge,
// extra discount (₹ or %) with a reason, and payments (an advance now, the balance later…).
// Totals update as you type.
import { html, render, modal, formData, busy, money, toast, todayISO, fmtDate } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, itemById } from '../../store.js';
import { priceOf, invoiceLines, invoiceTotals, paidOf, dueOf } from '../../pricing.js';
import { searchItems } from '../../search.js';
import { PAYMENT_MODES, paymentNote } from '../../invoice.js';

/**
 * Opens the invoice dialog. `booking` is required for a new invoice; pass `invoice` to edit one.
 * Resolves with the saved invoice, or null if the dialog was closed.
 */
export function invoiceDialog({ booking, invoice }) {
  const src = invoice || booking;
  const st = {
    lines: (src.items || []).map((l) => ({ id: l.id, name: l.name, price: Number(l.price), final: Number(l.final ?? l.price) })),
    coupon: Number(src.coupon_discount) || 0,
    payments: (invoice?.payments || []).map((x) => ({ ...x })),
  };
  // a home visit where the collector already took money: start with that as the first payment
  const atVisit = !invoice && Number(booking.amount_collected) > 0 && booking.collected_mode && booking.collected_mode !== 'Not paid';
  const isHome = src.collection_type === 'home';
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>${invoice ? `Edit bill ${invoice.invoice_no}` : 'Bill'}</h2>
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
        <fieldset class="field inv-pay-box"><legend class="label">Payments</legend>
          <ul class="pay-list" id="inv-pays"></ul>
          <div class="field-row">
            <div class="field"><label for="inv-paid">${invoice ? 'Add a payment now (₹)' : 'Paid now (₹)'}</label>
              <input id="inv-paid" name="paid_now" type="number" min="0" step="1" inputmode="numeric" placeholder="0" value="${atVisit ? Number(booking.amount_collected) : ''}">
              <span class="hint"><button type="button" class="link-btn" data-pay-full>Full amount</button> · <button type="button" class="link-btn" data-pay-none>Nothing now</button>${atVisit ? html` · collected at the home visit` : ''}</span></div>
            <div class="field"><label for="inv-mode">Paid by</label>
              <select id="inv-mode" name="payment_mode"><option value="">—</option>${PAYMENT_MODES.map((p) => html`<option ${atVisit && booking.collected_mode === p ? 'selected' : ''}>${p}</option>`)}</select></div>
          </div>
          <div class="field"><label for="inv-pnote">Payment note</label>
            <input id="inv-pnote" name="pay_note" maxlength="80" placeholder="e.g. Advance at blood draw" value="${atVisit ? 'Collected at home visit' : ''}"></div>
        </fieldset>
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
      const paid = paidBefore() + (Number(d.paid_now) > 0 ? Number(d.paid_now) : 0);
      render($('#inv-sum'), html`
        <div class="summary-line"><span>Tests</span><span class="num">${money(lines.subtotal)}</span></div>
        ${lines.offer_discount ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(lines.offer_discount)}</span></div>` : ''}
        ${coupon ? html`<div class="summary-line discount"><span>Coupon ${src.coupon_code || ''}</span><span class="num">−${money(coupon)}</span></div>` : ''}
        ${t.extra_discount ? html`<div class="summary-line discount"><span>Extra discount${d.discount_note ? ` (${d.discount_note})` : ''}</span><span class="num">−${money(t.extra_discount)}</span></div>` : ''}
        ${Number(d.home_charge) ? html`<div class="summary-line"><span>Home collection</span><span class="num">${money(d.home_charge)}</span></div>` : ''}
        <div class="summary-line total"><span>Total</span><span class="num" id="inv-total">${money(t.total)}</span></div>
        ${paid ? html`<div class="summary-line"><span>Paid</span><span class="num">${money(paid)}</span></div>
          <div class="summary-line ${t.total - paid > 0 ? 'due' : ''}"><span>${t.total - paid > 0 ? 'Balance due' : 'Fully paid'}</span><span class="num" id="inv-due">${money(Math.max(0, t.total - paid))}</span></div>` : ''}`);
    };
    const paidBefore = () => st.payments.reduce((sum, x) => sum + Number(x.amount), 0);
    const drawPays = () => render($('#inv-pays'), st.payments.map((x, i) => html`<li>
      <span><b>${money(x.amount)}</b> · ${x.mode} · ${fmtDate(x.paid_on)}${x.note ? html` <span class="muted">· ${x.note}</span>` : ''}</span></li>`));
    let noteTouched = atVisit;
    const autoNote = () => {
      if (noteTouched) return;
      const { t } = totals(); const now = Number(form.elements.paid_now.value) || 0;
      form.elements.pay_note.value = now > 0 ? paymentNote({ payments: st.payments, total: t.total, amount_paid: paidBefore() }, now) : '';
    };
    drawLines(); drawPays(); drawSum();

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
      if (e.target.id === 'inv-pnote') noteTouched = true;
      if (e.target.id === 'inv-paid') autoNote();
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
      if (e.target.closest('[data-pay-full]')) { const { t } = totals(); form.elements.paid_now.value = Math.max(0, Math.round(t.total - paidBefore())); autoNote(); drawSum(); form.elements.payment_mode.focus(); return; }
      if (e.target.closest('[data-pay-none]')) { form.elements.paid_now.value = ''; autoNote(); drawSum(); return; }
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
      const now = Number(d.paid_now) || 0;
      if (now < 0) return bad('The amount paid must be ₹0 or more.', form.elements.paid_now);
      if (now > 0 && !d.payment_mode) return bad('How was it paid? Choose cash, UPI, card or bank transfer.', form.elements.payment_mode);
      if (paidBefore() + now > t.total + 0.005) return bad(`Payments add up to ${money(paidBefore() + now)}, more than the total of ${money(t.total)}.`, form.elements.paid_now);
      const payload = {
        items: lines.items, home_charge: Number(d.home_charge) || 0,
        extra_discount_type: d.extra_discount_type, extra_discount_value: dv, discount_note: dv ? d.discount_note : '',
        payments: [...st.payments, ...(now > 0 ? [{ amount: Math.round(now * 100) / 100, mode: d.payment_mode, paid_on: todayISO(), note: (d.pay_note || '').trim() }] : [])],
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

/**
 * Record one payment: an advance at the blood draw, the balance when the report is collected…
 * The amount starts at the balance. Resolves with the updated invoice, or null.
 */
export function recordPaymentDialog(inv, { booking = null } = {}) {
  const due = dueOf(inv);
  return new Promise((resolve) => {
    let saved = null; let reprice = false;
    const m = modal(html`<h2>Record a payment</h2>
      <p class="muted small" style="margin-top:-6px">${inv.invoice_no} · ${inv.patient_name}</p>
      <div class="summary pay-summary">
        <div class="summary-line"><span>Total <button type="button" class="link-btn" data-reprice>Change prices</button></span><span class="num">${money(inv.total)}</span></div>
        ${paidOf(inv) ? html`<div class="summary-line"><span>Paid so far</span><span class="num">${money(paidOf(inv))}</span></div>` : ''}
        <div class="summary-line total due"><span>Balance due</span><span class="num">${money(due)}</span></div>
      </div>
      <form id="pay-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field-row">
          <div class="field"><label for="pay-amount">Amount (₹)</label>
            <input id="pay-amount" name="amount" type="number" min="1" step="1" inputmode="numeric" value="${due}" required></div>
          <div class="field"><label for="pay-date">Date</label>
            <input id="pay-date" name="paid_on" type="date" value="${todayISO()}" max="${todayISO()}" required></div>
        </div>
        <fieldset class="field"><legend class="label">Paid by</legend>
          <div class="chips" role="radiogroup" aria-label="Paid by">${PAYMENT_MODES.map((p, i) => html`<label class="chip pay-chip"><input type="radio" name="mode" value="${p}" ${i === 0 ? 'checked' : ''} class="sr-only">${p}</label>`)}</div></fieldset>
        <div class="field"><label for="pay-note">Note (printed on the invoice)</label>
          <input id="pay-note" name="note" maxlength="80" value="${paymentNote(inv, due)}" placeholder="e.g. Advance at blood draw"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit">Save payment</button></div>
      </form>`, { onClose: async () => {
      if (!reprice) { resolve(saved); return; }
      // a price changed after the blood was drawn: the bill with each test's price, then back here with the new total
      const edited = await invoiceDialog({ booking: booking || inv, invoice: inv });
      const now = edited || inv;
      resolve(dueOf(now) > 0 ? (await recordPaymentDialog(now, { booking })) || edited : edited);
    } });
    m.el.querySelector('[data-reprice]')?.addEventListener('click', () => { reprice = true; m.close(); });
    const form = m.el.querySelector('#pay-form');
    const err = form.querySelector('.form-error');
    let noteTouched = false;
    form.addEventListener('input', (e) => {
      if (e.target.name === 'note') noteTouched = true;
      if (e.target.name === 'amount' && !noteTouched) form.elements.note.value = paymentNote(inv, Number(e.target.value) || 0);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      const bad = (msg, el) => { err.textContent = msg; err.hidden = false; el?.setAttribute('aria-invalid', 'true'); el?.focus(); };
      if (!(Number(d.amount) > 0)) return bad('Enter the amount received.', form.elements.amount);
      if (Number(d.amount) > due + 0.005) return bad(`That's more than the balance of ${money(due)}.`, form.elements.amount);
      if (!d.paid_on || d.paid_on > todayISO()) return bad('Choose the date it was paid (today or earlier).', form.elements.paid_on);
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.addPayment(inv.id, { amount: Number(d.amount), mode: d.mode, paid_on: d.paid_on, note: (d.note || '').trim() });
        toast(saved.payment_status === 'paid' ? `${saved.invoice_no} is fully paid` : `${money(d.amount)} received · balance ${money(dueOf(saved))}`);
        m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}
