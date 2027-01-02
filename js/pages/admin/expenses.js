// Admin → Money → Expenses: everything that went out in a period. Day-to-day costs are added and
// edited here; rent and salary payments come from their own tab; service fees from Service fees.
//   #/admin/expenses?period=last&cat=kits
import { html, render, $, money, fmtDate, toast, rowSaving, confirmBox, todayISO, downloadCsv, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { shell, rowsPage, moreRows, growRows } from './shared.js';
import { PERIODS, periodRange } from '../../invoice.js';
import { CATEGORIES, categoryName, categoryTotals } from '../../money.js';
import { loadMoney, profitStrip, expenseDialog } from './money-shared.js';

const FEES = 'fees'; // the service-fee payouts, shown read-only

export default async function expensesPage(root, { query }) {
  setTitle('Expenses · Admin');
  let data = await loadMoney();
  let [bookings, referrers, people] = await Promise.all([api.listBookings(), api.listReferrers(), api.listCustomers()]);
  const f = {
    period: PERIODS.some(([k]) => k === query.get('period')) ? query.get('period') : 'month',
    from: query.get('from') || '', to: query.get('to') || '',
    cat: [...CATEGORIES.map(([k]) => k), FEES].includes(query.get('cat')) ? query.get('cat') : '',
  };
  const range = () => { const [a, b] = periodRange(f.period, todayISO(), f.from, f.to); return [a || '0000-01-01', b || '9999-12-31']; };
  const periodQ = () => { const p = new URLSearchParams(); if (f.period !== 'month') p.set('period', f.period); if (f.period === 'custom') { if (f.from) p.set('from', f.from); if (f.to) p.set('to', f.to); } return p; };

  render(root, shell('expenses', 'Expenses', html`
    <div id="money-strip"></div>
    <div class="filter-bar card card-pad">
      <div class="segmented" role="tablist" aria-label="Period">${PERIODS.map(([k, t]) => html`<button role="tab" data-period="${k}" aria-selected="${f.period === k}">${t}</button>`)}</div>
      <div class="field-row inv-dates" id="ex-dates" ${f.period === 'custom' ? '' : 'hidden'}>
        <div class="field"><label for="ex-from">From</label><input id="ex-from" type="date" value="${f.from}"></div>
        <div class="field"><label for="ex-to">To</label><input id="ex-to" type="date" value="${f.to}"></div>
      </div>
      <div class="chips" id="ex-cats" role="group" aria-label="Category"></div>
    </div>
    <div class="row-between"><p class="muted small result-line" id="ex-count" aria-live="polite"></p>
      <button class="btn btn-ghost btn-sm" data-csv>${icon('download')} Download CSV</button></div>
    <div id="ex-list"></div>`,
  html`<button class="btn btn-primary btn-sm" data-add>${icon('plus')} Add expense</button>`));

  const nameOf = (p) => (p.referrer_id ? referrers.find((r) => r.id === p.referrer_id)?.name : people.find((x) => x.id === p.staff_id)?.name) || 'Removed';
  const rows = () => {
    const [from, to] = range();
    const ex = data.expenses.filter((e) => e.spent_on >= from && e.spent_on <= to).map((e) => ({ kind: 'expense', day: e.spent_on, amount: Number(e.amount), cat: e.category, e }));
    const fees = data.payouts.filter((p) => p.paid_on >= from && p.paid_on <= to).map((p) => ({ kind: 'fee', day: p.paid_on, amount: Number(p.amount), cat: FEES, p }));
    return [...ex, ...fees].sort((a, b) => b.day.localeCompare(a.day));
  };

  const draw = () => {
    const [from, to] = range();
    render($('#money-strip', root), profitStrip(data, from, to, { q: periodQ().toString() }));
    const all = rows();
    const totals = categoryTotals(data.expenses, from, to);
    const feeTotal = all.filter((r) => r.kind === 'fee').reduce((s, r) => s + r.amount, 0);
    const chips = [['', 'All', all.reduce((s, r) => s + r.amount, 0)], ...totals.map((t) => [t.key, t.name, t.total]), ...(feeTotal ? [[FEES, 'Service fees', feeTotal]] : [])];
    render($('#ex-cats', root), chips.map(([k, t, v]) => html`<button class="chip ${f.cat === k ? 'active' : ''}" data-cat="${k}" aria-pressed="${f.cat === k}">${t}<span class="chip-count">${money(v)}</span></button>`));
    const list = all.filter((r) => !f.cat || r.cat === f.cat);
    $('#ex-count', root).textContent = `${list.length} item${list.length === 1 ? '' : 's'} · ${money(list.reduce((s, r) => s + r.amount, 0))}`;
    render($('#ex-list', root), list.length ? html`<div class="table-wrap"><table class="table admin-table card-rows" id="ex-table">
      <thead><tr><th>Date</th><th>What for</th><th class="num">Amount</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rowsPage('expenses', JSON.stringify(f), list).map((r) => {
        if (r.kind === 'fee') {
          return html`<tr data-fee="${r.p.id}">
            <td data-label="Date" class="c-end c-muted">${fmtDate(r.day)}</td>
            <td data-label="What for" class="c-top"><b>Service fee · ${nameOf(r.p)}</b><span class="sub">${r.p.work_note || 'Service fee'}${r.p.mode ? ` · ${r.p.mode}` : ''}</span></td>
            <td data-label="Amount" class="num c-state"><b>${money(r.amount)}</b></td>
            <td class="row-actions"><a class="btn btn-ghost btn-sm" href="#/admin/referrals">Open</a></td></tr>`;
        }
        const e = r.e; const b = e.booking_id && bookings.find((x) => x.id === e.booking_id);
        const fixed = !!e.recurring_id;
        return html`<tr data-expense="${e.id}">
          <td data-label="Date" class="c-end c-muted">${fmtDate(e.spent_on)}</td>
          <td data-label="What for" class="c-top"><b>${categoryName(e.category)}</b>${e.note || b || e.mode ? html`<span class="sub">${e.note}${b ? html`${e.note ? ' · ' : ''}<a href="#/admin/booking/${b.id}">${b.booking_no} ${b.patient_name}</a>` : ''}${e.mode ? ` · ${e.mode}` : ''}</span>` : ''}</td>
          <td data-label="Amount" class="num c-state"><b>${money(e.amount)}</b></td>
          <td class="row-actions">${fixed ? html`<a class="btn btn-ghost btn-sm" href="#/admin/rent?month=${e.for_month}">Open</a>` : html`<button class="icon-btn" data-edit="${e.id}" aria-label="Edit expense of ${money(e.amount)}">${icon('edit')}</button>`}
            <button class="icon-btn" data-del="${e.id}" aria-label="Delete expense of ${money(e.amount)}">${icon('trash')}</button></td></tr>`;
      })}</tbody></table></div>${moreRows('expenses', list)}`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('rupee')}</div><h2>Nothing spent in this period</h2><p>Add what the lab spends (kits, tests sent out, electricity, fuel…) and Money shows your profit. Rent and salaries have their own tab.</p><button class="btn btn-primary" data-add>${icon('plus')} Add expense</button></div>`);
    root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-selected', b.dataset.period === f.period));
    reveal($('#ex-dates', root), f.period === 'custom');
    const p = periodQ(); if (f.cat) p.set('cat', f.cat);
    history.replaceState(null, '', `#/admin/expenses${p.size ? `?${p}` : ''}`);
  };
  draw();

  const refresh = async () => { data = await loadMoney(); draw(); };
  $('#ex-from', root).addEventListener('change', (e) => { f.from = e.target.value; draw(); });
  $('#ex-to', root).addEventListener('change', (e) => { f.to = e.target.value; draw(); });
  root.addEventListener('click', async (e) => {
    const more = e.target.closest('[data-more-rows]'); if (more) { growRows(root, 'expenses', draw); return; }
    const per = e.target.closest('[data-period]'); if (per) { f.period = per.dataset.period; draw(); if (f.period === 'custom') $('#ex-from', root).focus(); return; }
    const cat = e.target.closest('[data-cat]'); if (cat) { f.cat = cat.dataset.cat; draw(); return; }
    if (e.target.closest('[data-add]')) { if (await expenseDialog()) await refresh(); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { if (await expenseDialog(data.expenses.find((x) => x.id === ed.dataset.edit))) await refresh(); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      const x = data.expenses.find((y) => y.id === del.dataset.del);
      if (!(await confirmBox(`Delete the ${categoryName(x.category).toLowerCase()} expense of ${money(x.amount)} on ${fmtDate(x.spent_on)}?`, { okText: 'Delete', danger: true }))) return;
      rowSaving(del);
      try { await api.deleteExpense(x.id); toast('Expense deleted'); await refresh(); } catch (ex) { rowSaving(del, false); toast(ex.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-csv]')) {
      const [from, to] = range();
      downloadCsv(`expenses-${f.period === 'all' ? 'all-time' : `${from}-to-${to}`}.csv`, [['Date', 'Category', 'Note', 'Booking', 'Paid by', 'Amount'],
        ...rows().filter((r) => !f.cat || r.cat === f.cat).map((r) => (r.kind === 'fee'
          ? [r.day, 'Service fee', `${nameOf(r.p)}${r.p.work_note ? ` · ${r.p.work_note}` : ''}`, '', r.p.mode, r.amount]
          : [r.day, categoryName(r.e.category), r.e.note, bookings.find((b) => b.id === r.e.booking_id)?.booking_no || '', r.e.mode, r.amount]))]);
    }
  });
}
