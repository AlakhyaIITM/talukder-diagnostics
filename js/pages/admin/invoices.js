// Admin: invoices — period and payment filters, search, totals, record payments, CSV export.
import { html, render, $, money, fmtDate, debounce, normalizePhone, todayISO, downloadCsv, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { shell, statTile, rowsPage, moreRows, growRows } from './shared.js';
import { recordPaymentDialog } from './invoice-form.js';
import { loadMoney, profitStrip } from './money-shared.js';
import { PERIODS, periodRange, labDay as dayOf, payBadge } from '../../invoice.js';
import { paidOf, dueOf, writtenOffOf, PAY_STATUS } from '../../pricing.js';

export default async function invoicesPage(root, { query }) {
  setTitle('Invoices · Admin');
  let data = await loadMoney();
  let invoices = data.invoices;
  const f = {
    period: PERIODS.some(([k]) => k === query.get('period')) ? query.get('period') : 'month',
    pay: ['all', 'due', 'paid'].includes(query.get('pay')) ? query.get('pay') : query.get('pay') === 'unpaid' ? 'due' : 'all',
    from: query.get('from') || '', to: query.get('to') || '', q: query.get('q') || '',
  };

  render(root, shell('invoices', 'Bills', html`
    <div id="money-strip"></div>
    <div class="filter-bar card card-pad">
      <div class="segmented" role="tablist" aria-label="Period">${PERIODS.map(([k, t]) => html`<button role="tab" data-period="${k}" aria-selected="${f.period === k}">${t}</button>`)}</div>
      <div class="field-row inv-dates" id="inv-dates" ${f.period === 'custom' ? '' : 'hidden'}>
        <div class="field"><label for="iv-from">From</label><input id="iv-from" type="date" value="${f.from}"></div>
        <div class="field"><label for="iv-to">To</label><input id="iv-to" type="date" value="${f.to}"></div>
      </div>
      <div class="row filter-row">
        <div class="chips" role="group" aria-label="Payment">${[['all', 'All'], ['due', 'Balance due'], ['paid', 'Fully paid']].map(([k, t]) => html`<button class="chip ${f.pay === k ? 'active' : ''}" data-pay="${k}" aria-pressed="${f.pay === k}">${t}</button>`)}</div>
        <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
          <input id="iv-q" type="search" value="${f.q}" placeholder="Name, phone, invoice or booking no.…" aria-label="Search invoices" autocomplete="off" spellcheck="false"></div>
      </div>
    </div>
    <div class="admin-stats" id="iv-stats"></div>
    <div class="row-between"><p class="muted small result-line" id="iv-count" aria-live="polite"></p>
      <button class="btn btn-ghost btn-sm" data-csv>${icon('download')} Download CSV</button></div>
    <div id="iv-list"></div>`));

  const filtered = () => {
    const [from, to] = periodRange(f.period, todayISO(), f.from, f.to);
    const q = f.q.toLowerCase(), digits = normalizePhone(f.q);
    return invoices.filter((i) => {
      const d = dayOf(i.created_at);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (f.pay === 'paid' && i.payment_status !== 'paid') return false;
      if (f.pay === 'due' && !(dueOf(i) > 0)) return false;
      if (q && !(i.patient_name.toLowerCase().includes(q) || i.invoice_no.toLowerCase().includes(q) || (i.booking_no || '').toLowerCase().includes(q)
        || (digits.length >= 3 && (i.phone || '').includes(digits)))) return false;
      return true;
    });
  };

  const draw = () => {
    const [pf, pt] = periodRange(f.period, todayISO(), f.from, f.to);
    const pq = new URLSearchParams(); if (f.period !== 'month') pq.set('period', f.period); if (f.period === 'custom') { if (f.from) pq.set('from', f.from); if (f.to) pq.set('to', f.to); }
    render($('#money-strip', root), profitStrip({ ...data, invoices }, pf, pt, { q: pq.toString() }));
    const list = filtered();
    const sum = (arr, fn) => arr.reduce((s, i) => s + Number(fn(i) || 0), 0);
    const due = list.filter((i) => dueOf(i) > 0);
    render($('#iv-stats', root), html`
      ${statTile('Billed', money(sum(list, (i) => i.total)))}
      ${statTile('Collected on these bills', money(sum(list, paidOf)), '', 'ok')}
      ${statTile(`Balance due · ${due.length} invoice${due.length === 1 ? '' : 's'}`, money(sum(due, dueOf)), '', due.length ? 'warn' : '')}
      ${sum(list, writtenOffOf) ? statTile('Written off (unpaid / no-show)', money(sum(list, writtenOffOf))) : ''}
      ${statTile('Discounts given', money(sum(list, (i) => Number(i.offer_discount) + Number(i.coupon_discount) + Number(i.extra_discount))))}`);
    $('#iv-count', root).textContent = `${list.length} invoice${list.length === 1 ? '' : 's'}`;
    render($('#iv-list', root), list.length ? html`<div class="table-wrap"><table class="table admin-table card-rows">
      <thead><tr><th>Invoice</th><th>Patient</th><th class="num">Amount</th><th>Payment</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rowsPage('invoices', JSON.stringify(f), list).map((i) => html`<tr>
        <td data-label="Invoice" class="c-top"><a href="#/invoice/${i.id}"><b translate="no">${i.invoice_no}</b></a><span class="sub">${fmtDate(i.created_at)}${i.booking_no ? ` · ${i.booking_no}` : ''}</span></td>
        <td data-label="Patient"><b>${i.patient_name}</b>${i.phone ? html`<span class="sub">+91 ${i.phone}</span>` : ''}</td>
        <td data-label="Amount" class="num c-end"><b>${money(i.total)}</b>${Number(i.extra_discount) ? html`<span class="sub">−${money(i.extra_discount)} extra</span>` : ''}</td>
        <td data-label="Payment" class="c-state">${payBadge(i)}${i.payment_status === 'partial' ? html`<span class="sub">${money(paidOf(i))} paid</span>` : ''}</td>
        <td class="row-actions">
          ${dueOf(i) > 0 ? html`<button class="btn btn-sm btn-outline" data-paid="${i.id}">Record payment</button>` : ''}
          <a class="icon-btn" href="#/invoice/${i.id}" aria-label="Open invoice ${i.invoice_no}">${icon('printer')}</a>
        </td></tr>`)}</tbody></table></div>${moreRows('invoices', list)}`
      : html`<div class="empty card card-pad"><h2>No invoices here</h2><p>Invoices are created from a booking: open it and tap “Create invoice”.</p></div>`);
    root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-selected', b.dataset.period === f.period));
    root.querySelectorAll('[data-pay]').forEach((b) => { const on = b.dataset.pay === f.pay; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    reveal($('#inv-dates', root), f.period === 'custom');
    const p = new URLSearchParams();
    if (f.period !== 'month') p.set('period', f.period);
    if (f.pay !== 'all') p.set('pay', f.pay);
    if (f.period === 'custom') { if (f.from) p.set('from', f.from); if (f.to) p.set('to', f.to); }
    if (f.q) p.set('q', f.q);
    history.replaceState(null, '', `#/admin/invoices${p.size ? `?${p}` : ''}`);
  };
  draw();

  $('#iv-q', root).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 150));
  $('#iv-from', root).addEventListener('change', (e) => { f.from = e.target.value; draw(); });
  $('#iv-to', root).addEventListener('change', (e) => { f.to = e.target.value; draw(); });
  root.addEventListener('click', async (e) => {
    const more = e.target.closest('[data-more-rows]'); if (more) { growRows(root, 'invoices', draw); return; }
    const per = e.target.closest('[data-period]'); if (per) { f.period = per.dataset.period; draw(); if (f.period === 'custom') $('#iv-from', root).focus(); return; }
    const pay = e.target.closest('[data-pay]'); if (pay) { f.pay = pay.dataset.pay; draw(); return; }
    const mp = e.target.closest('[data-paid]');
    if (mp) {
      const saved = await recordPaymentDialog(invoices.find((i) => i.id === mp.dataset.paid));
      if (saved) { invoices = invoices.map((i) => (i.id === saved.id ? saved : i)); draw(); }
      return;
    }
    if (e.target.closest('[data-csv]')) {
      const cols = [['Invoice', 'invoice_no'], ['Date', (i) => dayOf(i.created_at)], ['Booking', 'booking_no'], ['Patient', 'patient_name'], ['Phone', 'phone'],
        ['Tests', (i) => i.items.map((l) => l.name).join('; ')], ['List price', 'subtotal'], ['Offer discount', 'offer_discount'], ['Coupon', 'coupon_code'],
        ['Coupon discount', 'coupon_discount'], ['Extra discount', 'extra_discount'], ['Discount reason', 'discount_note'], ['Home charge', 'home_charge'],
        ['Total', 'total'], ['Paid', paidOf], ['Balance', dueOf], ['Written off', writtenOffOf], ['Payment', (i) => PAY_STATUS[i.payment_status] || i.payment_status], ['Paid by', (i) => [...new Set((i.payments || []).map((p) => p.mode))].join(' + ') || i.payment_mode], ['Referred by', 'referred_by']];
      downloadCsv(`invoices-${todayISO()}.csv`, [cols.map(([h]) => h), ...filtered().map((i) => cols.map(([, k]) => (typeof k === 'function' ? k(i) : i[k])))]);
    }
  });
}
