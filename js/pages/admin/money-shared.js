// Shared by the Money tabs: the profit strip at the top, and the add/edit expense dialog
// (also used by the booking page's "+ Add cost").
import { html, raw, money, toast, busy, formData, modal, todayISO } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { PAYMENT_MODES } from '../../invoice.js';
import { profitFor, DAY_TO_DAY } from '../../money.js';

export const loadMoney = async () => {
  const [invoices, expenses, payouts] = await Promise.all([api.listInvoices(), api.listExpenses(), api.listPayouts()]);
  return { invoices, expenses, payouts };
};

/**
 * Received − expenses − rent & salaries − service fees = profit, for [from, to].
 * `q` is the period part of the address (e.g. "period=last") so the links keep it.
 */
export function profitStrip(data, from, to, { q = '', label = '' } = {}) {
  const p = profitFor({ ...data, from: from || '0000-01-01', to: to || '9999-12-31' });
  const link = (page) => `#/admin/${page}${q ? `?${q}` : ''}`;
  const tile = (name, value, href, tone = '') => html`<a class="profit-tile ${tone}" ${href ? raw(`href="${href}"`) : ''}><span>${name}</span><b class="num">${value}</b></a>`;
  return html`<section class="profit-strip" id="profit-strip" aria-label="Profit${label ? ` · ${label}` : ''}">
    ${tile('Received', money(p.received), link('invoices'), 'in')}
    ${tile('Expenses', `− ${money(p.expenses)}`, link('expenses'))}
    ${tile('Rent & salaries', `− ${money(p.rentSalaries)}`, link('rent'))}
    ${tile('Service fees', `− ${money(p.fees)}`, link('referrals'))}
    ${tile('Profit', money(p.profit), '', p.profit < 0 ? 'loss' : 'profit')}
  </section>`;
}

/**
 * Add or edit a day-to-day expense. `preset` can carry booking_id (+ bookingLabel) and category.
 * Resolves to the saved expense, or null.
 */
export function expenseDialog(x = {}, { bookingLabel = '' } = {}) {
  return new Promise((resolve) => {
    let saved = null;
    const cat = x.category || (x.booking_id ? 'outsourced' : 'kits');
    const m = modal(html`<h2>${x.id ? 'Edit expense' : x.booking_id ? 'Add a cost for this booking' : 'Add an expense'}</h2>
      ${bookingLabel ? html`<p class="muted small" style="margin-top:-6px">${bookingLabel}</p>` : ''}
      <form id="expense-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <fieldset class="field"><legend class="label">What for</legend>
          <div class="chips" role="radiogroup" aria-label="Category">${DAY_TO_DAY.map(([k, t]) => html`<label class="chip pay-chip ${k === cat ? 'active' : ''}"><input type="radio" class="sr-only" name="category" value="${k}" ${k === cat ? 'checked' : ''}>${t}</label>`)}</div></fieldset>
        <div class="field-row">
          <div class="field"><label for="ex-amount">Amount (₹)</label><input id="ex-amount" name="amount" type="number" inputmode="decimal" min="1" step="any" required value="${x.amount || ''}"></div>
          <div class="field"><label for="ex-date">Date</label><input id="ex-date" name="spent_on" type="date" max="${todayISO()}" value="${x.spent_on || todayISO()}" required></div>
        </div>
        <div class="field"><label for="ex-mode">Paid by</label><select id="ex-mode" name="mode">${[...PAYMENT_MODES, 'Cheque'].map((p) => html`<option ${p === (x.mode || 'Cash') ? 'selected' : ''}>${p}</option>`)}</select></div>
        <div class="field"><label for="ex-note">Note <span class="muted small">(optional)</span></label><input id="ex-note" name="note" maxlength="200" autocomplete="off" value="${x.note || ''}" placeholder="${x.booking_id ? 'e.g. Sent to GD Lab' : 'e.g. CBC reagent pack, 2 boxes'}"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#expense-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('change', (e) => {
      if (e.target.name === 'category') form.querySelectorAll('.pay-chip').forEach((c) => c.classList.toggle('active', c.querySelector('input').checked));
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; const el = n && form.elements[n]; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
      if (!(Number(d.amount) > 0)) return bad('Enter the amount spent.', 'amount');
      if (!d.spent_on) return bad('Enter the date.', 'spent_on');
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.saveExpense({ ...(x.id ? { id: x.id } : {}), booking_id: x.booking_id || null, category: d.category, amount: Number(d.amount), spent_on: d.spent_on, mode: d.mode, note: d.note });
        toast(x.id ? 'Expense saved' : `${money(saved.amount)} added`); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}
