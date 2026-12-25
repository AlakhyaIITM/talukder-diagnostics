// Admin → Money → Rent & salaries: lines set up once (rent for each place, each person's salary),
// then one tap a month. A line can be paid in parts (a salary advance); once the month's amount is
// paid the line shows Paid. Each payment is an expense (category rent / salaries).
//   #/admin/rent?month=2026-12-01
import { html, render, $, money, fmtDate, toast, busy, formData, modal, confirmBox, todayISO } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { store } from '../../store.js';
import { labsOf, labById } from '../../labs.js';
import { shell } from './shared.js';
import { PAYMENT_MODES } from '../../invoice.js';
import { recurringMonth, monthOf, addMonths, lastDayOf } from '../../money.js';
import { loadMoney, profitStrip } from './money-shared.js';

const monthName = (m) => new Date(`${m}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/** Set up or change a rent or salary line. Resolves to the saved line, or null. */
function lineDialog(line, staff) {
  return new Promise((resolve) => {
    let saved = null;
    const rent = line.kind === 'rent';
    const labs = labsOf(store.settings);
    const m = modal(html`<h2>${line.id ? `Edit ${line.name}` : rent ? 'Add rent' : 'Add a salary'}</h2>
      <form id="line-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        ${!rent && staff.length ? html`<div class="field"><label for="ln-staff">Staff member <span class="muted small">(optional)</span></label>
          <select id="ln-staff" name="staff_id"><option value="">Someone without a login</option>${staff.map((p) => html`<option value="${p.id}" ${p.id === line.staff_id ? 'selected' : ''}>${p.name}</option>`)}</select></div>` : ''}
        <div class="field"><label for="ln-name">${rent ? 'Place' : 'Name'}</label><input id="ln-name" name="name" required maxlength="80" autocomplete="off" value="${line.name || ''}" placeholder="${rent ? 'e.g. Falakata lab' : 'e.g. Front desk'}"></div>
        ${labs.length > 1 ? html`<div class="field"><label for="ln-lab">Lab</label><select id="ln-lab" name="lab_id"><option value="">Both / not set</option>${labs.map((l) => html`<option value="${l.id}" ${l.id === line.lab_id ? 'selected' : ''}>${l.name}</option>`)}</select></div>` : ''}
        <div class="field-row">
          <div class="field"><label for="ln-amount">Every month (₹)</label><input id="ln-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" required value="${line.amount || ''}"></div>
          <div class="field"><label for="ln-day">Due on day</label><input id="ln-day" name="due_day" type="number" inputmode="numeric" min="1" max="28" step="1" required value="${line.due_day || (rent ? 5 : 1)}"></div>
        </div>
        ${line.id ? html`<label class="check"><input type="checkbox" name="active" ${line.active === false ? '' : 'checked'}> Still paying this every month</label>` : ''}
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#line-form');
    const err = form.querySelector('.form-error');
    form.querySelector('#ln-staff')?.addEventListener('change', (e) => {
      const p = staff.find((x) => x.id === e.target.value);
      if (p && !form.elements.name.value) form.elements.name.value = p.name;
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; const el = n && form.elements[n]; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
      if (!(d.name || '').trim()) return bad(rent ? 'Which place is the rent for?' : 'Whose salary is it?', 'name');
      if (!(Number(d.amount) > 0)) return bad('Enter the monthly amount.', 'amount');
      const day = Number(d.due_day);
      if (!(Number.isInteger(day) && day >= 1 && day <= 28)) return bad('The due day must be between 1 and 28.', 'due_day');
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.saveRecurring({ ...(line.id ? { id: line.id } : {}), kind: line.kind, name: d.name, staff_id: d.staff_id || null, lab_id: d.lab_id || '', amount: Number(d.amount), due_day: day, active: line.id ? !!d.active : true });
        toast(line.id ? `${saved.name} saved` : `${saved.name} added`); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

/** Pay this month's rent or salary (or part of it: an advance). Resolves to the saved expense, or null. */
function payDialog(row, month) {
  return new Promise((resolve) => {
    let saved = null;
    const { line, left, paid } = row;
    const today = todayISO();
    const day = today; // paid today, whatever month it's for
    const m = modal(html`<h2>${line.kind === 'rent' ? 'Rent' : 'Salary'} · ${line.name}</h2>
      <p class="muted small" style="margin-top:-6px">For ${monthName(month)} · ${money(line.amount)} a month${paid ? ` · ${money(paid)} paid already` : ''}</p>
      <form id="rent-pay-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field-row">
          <div class="field"><label for="rp-amount">Amount (₹)</label><input id="rp-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" required value="${left || ''}"></div>
          <div class="field"><label for="rp-date">Paid on</label><input id="rp-date" name="spent_on" type="date" max="${today}" value="${day}" required></div>
        </div>
        <p class="hint" style="margin-top:-6px">Less than ${money(left || line.amount)} is saved as an advance; the rest stays due.</p>
        <div class="field"><label for="rp-mode">Paid by</label><select id="rp-mode" name="mode">${[...PAYMENT_MODES, 'Cheque'].map((p) => html`<option>${p}</option>`)}</select></div>
        <div class="field"><label for="rp-note">Note <span class="muted small">(optional)</span></label><input id="rp-note" name="note" maxlength="200" autocomplete="off"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Save payment</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#rent-pay-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; const el = n && form.elements[n]; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
      if (!(Number(d.amount) > 0)) return bad('Enter the amount paid.', 'amount');
      if (!d.spent_on) return bad('Enter the date.', 'spent_on');
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.saveExpense({ recurring_id: line.id, for_month: month, amount: Number(d.amount), spent_on: d.spent_on, mode: d.mode, note: d.note || (Number(d.amount) < left ? 'Advance' : '') });
        toast(`${money(saved.amount)} paid to ${line.name}`); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

export default async function rentPage(root, { query }) {
  setTitle('Rent & salaries · Admin');
  let data = await loadMoney();
  let [lines, people] = await Promise.all([api.listRecurring(), api.listCustomers()]);
  const staff = () => people.filter((p) => p.role === 'collector').sort((a, b) => a.name.localeCompare(b.name));
  const today = todayISO();
  let month = /^\d{4}-\d{2}-01$/.test(query.get('month') || '') ? query.get('month') : monthOf(today);

  render(root, shell('rent', 'Rent & salaries', html`
    <div id="money-strip"></div>
    <div class="month-nav card card-pad">
      <button class="icon-btn" data-month="-1" aria-label="Previous month">${icon('chevron')}</button>
      <h2 class="side-title" id="rs-month" aria-live="polite"></h2>
      <button class="icon-btn" data-month="1" aria-label="Next month">${icon('chevron')}</button>
    </div>
    <div id="rs-body" class="stack"></div>`,
  html`<button class="btn btn-primary btn-sm" data-add="rent">${icon('plus')} Add rent</button>
    <button class="btn btn-outline btn-sm" data-add="salary">${icon('plus')} Add salary</button>`));

  let rows = [];
  const section = (kind, title) => {
    const list = rows.filter((r) => r.line.kind === kind);
    const s = store.settings;
    return html`<section class="card card-pad rs-section" id="rs-${kind}">
      <div class="row-between"><h2 class="side-title">${title}</h2>${list.length ? html`<span class="muted small num">${money(list.reduce((t, r) => t + r.paid, 0))} of ${money(list.reduce((t, r) => t + Number(r.line.amount), 0))} paid</span>` : ''}</div>
      ${list.length ? html`<ul class="rs-list">${list.map((r) => html`<li data-line="${r.line.id}" class="${r.overdue ? 'overdue' : ''}">
        <div class="rs-who"><b>${r.line.name}</b>
          <span class="sub">${money(r.line.amount)} a month · due on the ${r.line.due_day}${[1, 21].includes(r.line.due_day) ? 'st' : [2, 22].includes(r.line.due_day) ? 'nd' : [3, 23].includes(r.line.due_day) ? 'rd' : 'th'}${r.line.lab_id && labById(s, r.line.lab_id) ? ` · ${labById(s, r.line.lab_id).name}` : ''}${r.line.active ? '' : ' · stopped'}</span>
          ${r.payments.length ? html`<span class="sub">${r.payments.map((p) => `${money(p.amount)} on ${fmtDate(p.spent_on)}${p.mode ? ` (${p.mode})` : ''}${p.note ? ` · ${p.note}` : ''}`).join(' · ')}</span>` : ''}</div>
        <div class="rs-act">
          ${r.left > 0 ? html`${r.overdue ? html`<span class="badge st-pending">Overdue</span>` : ''}<button class="btn btn-sm ${r.overdue ? 'btn-primary' : 'btn-outline'}" data-pay="${r.line.id}">Pay ${money(r.left)}</button>`
          : html`<span class="badge st-completed">Paid</span><button class="link-btn small" data-pay="${r.line.id}">Pay more</button>`}
          ${r.payments.length ? html`<button class="icon-btn" data-undo="${r.line.id}" aria-label="Delete the last payment to ${r.line.name}">${icon('trash')}</button>` : ''}
          <button class="icon-btn" data-edit="${r.line.id}" aria-label="Edit ${r.line.name}">${icon('edit')}</button></div>
      </li>`)}</ul>`
      : html`<p class="muted small" style="margin:0">${kind === 'rent' ? 'No rent set up. Add each place you rent, once.' : 'No salaries set up. Add each person on a monthly salary, once.'}</p>
        <button class="btn btn-outline btn-sm" data-add="${kind}">${icon('plus')} ${kind === 'rent' ? 'Add rent' : 'Add salary'}</button>`}
    </section>`;
  };

  const draw = () => {
    rows = recurringMonth(lines, data.expenses, month, today);
    const to = lastDayOf(month) < today ? lastDayOf(month) : today;
    render($('#money-strip', root), profitStrip(data, month, to < month ? month : to, { q: '', label: monthName(month) }));
    $('#rs-month', root).textContent = monthName(month);
    root.querySelector('[data-month="1"]').disabled = month >= monthOf(today);
    render($('#rs-body', root), html`${section('rent', 'Rent')}${section('salary', 'Salaries')}
      <p class="muted small" style="margin:0">Per-sample fees for staff and collection points are under <a href="#/admin/referrals">Service fees</a>.</p>`);
    history.replaceState(null, '', `#/admin/rent${month === monthOf(today) ? '' : `?month=${month}`}`);
  };
  draw();

  const refresh = async () => { [data, lines] = await Promise.all([loadMoney(), api.listRecurring()]); draw(); };
  root.addEventListener('click', async (e) => {
    const mv = e.target.closest('[data-month]'); if (mv) { month = addMonths(month, Number(mv.dataset.month)); draw(); return; }
    const add = e.target.closest('[data-add]'); if (add) { if (await lineDialog({ kind: add.dataset.add }, staff())) await refresh(); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { if (await lineDialog(lines.find((l) => l.id === ed.dataset.edit), staff())) await refresh(); return; }
    const pay = e.target.closest('[data-pay]'); if (pay) { if (await payDialog(rows.find((r) => r.line.id === pay.dataset.pay), month)) await refresh(); return; }
    const undo = e.target.closest('[data-undo]');
    if (undo) {
      const r = rows.find((x) => x.line.id === undo.dataset.undo); const last = r.payments[r.payments.length - 1];
      if (!(await confirmBox(`Delete the payment of ${money(last.amount)} to ${r.line.name} on ${fmtDate(last.spent_on)}?`, { okText: 'Delete', danger: true }))) return;
      try { await api.deleteExpense(last.id); toast('Payment deleted'); await refresh(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });
}
