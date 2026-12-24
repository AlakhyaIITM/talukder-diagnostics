// Admin bookings list: status / date / type filters, search, quick status change.
import { html, render, $, money, todayISO, addDays, toast, debounce, normalizePhone } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { shell, ACTIVE, bookingTable, statusPatch } from './shared.js';
import { confirmDialog } from './confirm.js';

const STATUS_FILTERS = [
  ['remaining', 'Remaining'], ['pending', 'New'], ['confirmed', 'Confirmed'], ['sample_collected', 'Collected'],
  ['completed', 'Completed'], ['no_show', 'No-show'], ['ghosted', 'Unpaid'], ['cancelled', 'Cancelled'], ['all', 'All'],
];
const WHEN = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['upcoming', 'Upcoming'], ['week', 'Next 7 days'], ['past', 'Past'], ['all', 'Any date']];

export default async function bookingsPage(root, { query }) {
  setTitle('Bookings · Admin');
  const [all, invoices] = await Promise.all([api.listBookings(), api.listInvoices().catch(() => [])]);
  const f = {
    status: query.get('status') || 'remaining',
    when: query.get('when') || 'all',
    type: query.get('type') || 'all',
    q: query.get('q') || '',
    unbilled: query.get('invoice') === 'none', // from the dashboard: completed but not billed yet
    rx: query.get('tests') === 'none', // from the dashboard: booked with a prescription, tests not set
  };
  const today = todayISO();

  // status = which status chip to apply; pass 'all' to count bookings per chip
  const matches = (b, status = f.status) => {
    if (status === 'remaining' ? !ACTIVE.includes(b.status) : status !== 'all' && b.status !== status) return false;
    if (f.type !== 'all' && b.collection_type !== f.type) return false;
    if (f.unbilled && b.invoice_id) return false;
    if (f.rx && (b.items || []).length) return false;
    const d = b.slot_date;
    if (f.when === 'today' && d !== today) return false;
    if (f.when === 'tomorrow' && d !== addDays(today, 1)) return false;
    if (f.when === 'upcoming' && d < today) return false;
    if (f.when === 'week' && (d < today || d > addDays(today, 7))) return false;
    if (f.when === 'past' && d >= today) return false;
    if (f.q) {
      const q = f.q.toLowerCase(); const digits = normalizePhone(f.q);
      const hay = `${b.booking_no} ${b.patient_name} ${b.items.map((l) => l.name).join(' ')}`.toLowerCase();
      if (!hay.includes(q) && !(digits.length >= 4 && b.phone.includes(digits))) return false;
    }
    return true;
  };
  // upcoming first by slot; past newest first
  const sortFor = (list) => (f.when === 'past' || ['completed', 'cancelled', 'all'].includes(f.status) && f.when === 'all'
    ? list.sort((a, b) => (b.slot_date + (b.slot_time || '')).localeCompare(a.slot_date + (a.slot_time || '')))
    : list.sort((a, b) => (a.slot_date + (a.slot_time || '')).localeCompare(b.slot_date + (b.slot_time || ''))));

  const syncUrl = () => {
    const p = new URLSearchParams();
    if (f.status !== 'remaining') p.set('status', f.status);
    if (f.when !== 'all') p.set('when', f.when);
    if (f.type !== 'all') p.set('type', f.type);
    if (f.q) p.set('q', f.q);
    if (f.unbilled) p.set('invoice', 'none');
    if (f.rx) p.set('tests', 'none');
    history.replaceState(null, '', `#/admin/bookings${p.toString() ? '?' + p : ''}`); // no re-render
  };

  render(root, shell('bookings', 'Bookings', html`
    <div class="filter-bar card card-pad">
      <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
        <input id="bk-q" type="search" placeholder="Name, phone or booking no…" aria-label="Search bookings" value="${f.q}" autocomplete="off" spellcheck="false"></div>
      <div class="filter-row">
        <label class="sr-only" for="bk-when">Date</label>
        <select id="bk-when" class="input">${WHEN.map(([k, t]) => html`<option value="${k}" ${f.when === k ? 'selected' : ''}>${t}</option>`)}</select>
        <div class="segmented" role="tablist" aria-label="Collection type">
          ${[['all', 'All'], ['home', 'Home'], ['lab', 'Lab']].map(([k, t]) => html`<button role="tab" data-type="${k}" aria-selected="${f.type === k}">${t}</button>`)}
        </div>
      </div>
      <div class="chips-scroll" role="group" aria-label="Status">
        ${STATUS_FILTERS.map(([k, t]) => html`<button class="chip ${f.status === k ? 'active' : ''}" data-status="${k}" aria-pressed="${f.status === k}">${t}<span class="chip-count" data-count="${k}"></span></button>`)}
      </div>
    </div>
    ${f.unbilled ? html`<p class="notice" id="bk-unbilled">${icon('file')} <span>Only bookings without an invoice. <button class="link-btn" data-all-invoices>Show all</button></span></p>` : ''}
    ${f.rx ? html`<p class="notice" id="bk-rx">${icon('file')} <span>Only bookings made with a prescription whose tests aren’t set yet. <button class="link-btn" data-all-tests>Show all</button></span></p>` : ''}
    <p class="muted small result-line" id="bk-count" aria-live="polite"></p>
    <div id="bk-list"></div>`, html`<a class="btn btn-primary btn-sm" href="#/admin/new">${icon('plus')} New booking</a>`));

  const draw = () => {
    const base = all.filter((b) => matches(b, 'all'));
    // counts per status chip, for the current date/type/search
    for (const [k] of STATUS_FILTERS) {
      const n = k === 'all' ? base.length : k === 'remaining' ? base.filter((b) => ACTIVE.includes(b.status)).length : base.filter((b) => b.status === k).length;
      const el = root.querySelector(`[data-count="${k}"]`); if (el) el.textContent = n ? ` ${n}` : '';
    }
    root.querySelectorAll('[data-status]').forEach((c) => { const on = c.dataset.status === f.status; c.classList.toggle('active', on); c.setAttribute('aria-pressed', on); });
    root.querySelectorAll('[data-type]').forEach((c) => c.setAttribute('aria-selected', c.dataset.type === f.type));
    const list = sortFor(all.filter((b) => matches(b)));
    const total = list.filter((b) => b.status !== 'cancelled').reduce((s, b) => s + Number(b.total || 0), 0);
    $('#bk-count', root).textContent = `${list.length} booking${list.length === 1 ? '' : 's'}${list.length ? ` · ${money(total)}` : ''}`;
    render($('#bk-list', root), list.length ? bookingTable(list.slice(0, 300), invoices)
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('calendar')}</div><h2>No bookings match</h2><p>Try another status or date.</p></div>`);
    syncUrl();
  };
  draw();

  root.addEventListener('click', async (e) => {
    const st = e.target.closest('[data-status]'); if (st) { f.status = st.dataset.status; draw(); return; }
    const ty = e.target.closest('[data-type]'); if (ty) { f.type = ty.dataset.type; draw(); return; }
    if (e.target.closest('[data-all-invoices]')) { f.unbilled = false; $('#bk-unbilled', root)?.remove(); draw(); return; }
    if (e.target.closest('[data-all-tests]')) { f.rx = false; $('#bk-rx', root)?.remove(); draw(); return; }
    const nx = e.target.closest('[data-next]');
    if (nx && nx.dataset.to === 'confirmed') { // confirming: check the booking and set who referred them
      const upd = await confirmDialog(all.find((b) => b.id === nx.dataset.next));
      if (upd) { Object.assign(all.find((b) => b.id === upd.id), upd); draw(); }
      return;
    }
    if (nx) {
      nx.disabled = true;
      try {
        const upd = await api.updateBooking(nx.dataset.next, statusPatch(all.find((b) => b.id === nx.dataset.next), nx.dataset.to));
        Object.assign(all.find((b) => b.id === upd.id), upd);
        toast(`${upd.booking_no}: ${nx.textContent.trim()}`); draw();
      } catch (ex) { nx.disabled = false; toast(ex.message, 'error'); }
    }
  });
  $('#bk-when', root).addEventListener('change', (e) => { f.when = e.target.value; draw(); });
  $('#bk-q', root).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 150));
}
