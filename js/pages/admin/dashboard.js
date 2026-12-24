// Admin dashboard: today at a glance, what needs attention, recent bookings.
import { html, render, money, todayISO, addDays, toast } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle, go } from '../../nav.js';
import { shell, ACTIVE, bookingTable, statTile, statusPatch } from './shared.js';
import { confirmDialog } from './confirm.js';
import { dueOf } from '../../pricing.js';

export default async function dashboard(root) {
  setTitle('Admin');
  const [bookings, invoices, items] = await Promise.all([api.listBookings(), api.listInvoices().catch(() => []), api.listItems({ includeInactive: true }).catch(() => [])]);
  const today = todayISO();
  const month = today.slice(0, 7);
  const live = bookings.filter((b) => b.status !== 'cancelled');
  const todays = live.filter((b) => b.slot_date === today).sort((a, b) => (a.slot_time || '').localeCompare(b.slot_time || ''));
  const remaining = bookings.filter((b) => ACTIVE.includes(b.status));
  const completedMonth = bookings.filter((b) => b.status === 'completed' && (b.report_uploaded_at || b.updated_at || '').startsWith(month));
  // money received this month, by the date each payment came in (an advance and its balance can fall in different months)
  const revenue = invoices.flatMap((i) => i.payments || []).filter((p) => (p.paid_on || '').startsWith(month)).reduce((s, p) => s + Number(p.amount || 0), 0);
  const unconfirmed = bookings.filter((b) => b.status === 'pending' && b.slot_date >= today);
  const waitingReport = bookings.filter((b) => b.status === 'sample_collected' && !b.report_path);
  // a week after the draw and still not fully paid: the patient may have ghosted (close it from the booking)
  const stale = waitingReport.filter((b) => b.slot_date < addDays(today, -7) && invoices.find((i) => i.booking_id === b.id)?.payment_status !== 'paid');
  const missed = bookings.filter((b) => ['pending', 'confirmed'].includes(b.status) && b.slot_date < today);
  const unbilled = bookings.filter((b) => b.status === 'completed' && !b.invoice_id);
  const unpaid = invoices.filter((i) => dueOf(i) > 0);
  const tomorrow = addDays(today, 1);
  const noCollector = (d) => live.filter((b) => b.collection_type === 'home' && b.slot_date === d && ['pending', 'confirmed'].includes(b.status) && !b.collector_id).length;
  // a package with no tests listed shows customers an empty card
  const emptyPkgs = items.filter((i) => i.type === 'package' && i.active && !(i.includes || []).length);
  // booked with only a prescription: someone has to read it, call the patient and set the tests
  const rxTodo = live.filter((b) => ACTIVE.includes(b.status) && !(b.items || []).length);
  const recent = [...bookings].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);

  const attention = [
    [rxTodo.length, `prescription booking${rxTodo.length === 1 ? '' : 's'} to read: call the patient and set the tests`, '#/admin/bookings?status=remaining&when=all&tests=none', 'file'],
    [unconfirmed.length, 'new bookings to confirm', '#/admin/bookings?status=pending&when=upcoming', 'calendar'],
    [waitingReport.length, 'samples waiting for a report', '#/admin/reports', 'file'],
    [stale.length, 'samples over a week old, not paid: open each one, and if the patient isn’t answering, choose “Didn’t pay”', '#/admin/reports', 'clock'],
    [noCollector(today), 'home visits today without a collector', `#/admin/routes?date=${today}`, 'home'],
    [noCollector(tomorrow), 'home visits tomorrow without a collector', `#/admin/routes?date=${tomorrow}`, 'home'],
    [missed.length, 'past visits still open: mark collected, or “Didn’t show up” on the booking', '#/admin/bookings?status=remaining&when=past', 'clock'],
    [unbilled.length, 'completed bookings without an invoice', '#/admin/bookings?status=completed&when=all&invoice=none', 'file'],
    [emptyPkgs.length, `package${emptyPkgs.length === 1 ? '' : 's'} with no tests listed: add what ${emptyPkgs.length === 1 ? 'it includes' : 'they include'}`, '#/admin/tests?type=package&missing=tests', 'flask'],
    [unpaid.length, `invoices with a balance due (${money(unpaid.reduce((s, i) => s + dueOf(i), 0))})`, '#/admin/invoices?period=all&pay=due', 'rupee'],
  ].filter(([n]) => n);

  render(root, shell('', 'Dashboard', html`
    <div class="admin-stats">
      ${statTile('Today’s visits', todays.length, '#/admin/bookings?when=today&status=all')}
      ${statTile('Home collections today', todays.filter((b) => b.collection_type === 'home').length, `#/admin/routes?date=${today}`)}
      ${statTile('Remaining', remaining.length, '#/admin/bookings', remaining.length ? 'warn' : '')}
      ${statTile('Completed this month', completedMonth.length, '#/admin/bookings?status=completed&when=all')}
      ${statTile('Collected this month', money(revenue), '#/admin/invoices', 'ok')}
    </div>

    ${attention.length ? html`<section class="attention card card-pad" aria-label="Needs attention">
      <h2 class="side-title">Needs attention</h2>
      <ul>${attention.map(([n, t, href, ic]) => html`<li><a href="${href}">${icon(ic)}<b class="num">${n}</b> ${t}<span class="go">${icon('chevron')}</span></a></li>`)}</ul>
    </section>` : ''}

    <section class="admin-section">
      <div class="row-between"><h2 class="section-sub">Today · ${todays.length} visit${todays.length === 1 ? '' : 's'}</h2>
        <a class="btn btn-sm btn-ghost" href="#/admin/bookings?when=today&status=all">See all</a></div>
      ${todays.length ? bookingTable(todays, invoices) : html`<div class="empty card card-pad"><p>No visits booked for today.</p><a class="btn btn-primary btn-sm" href="#/admin/new">${icon('plus')} New walk-in booking</a></div>`}
    </section>

    <section class="admin-section">
      <div class="row-between"><h2 class="section-sub">Latest bookings</h2><a class="btn btn-sm btn-ghost" href="#/admin/bookings?status=all&when=all">All bookings</a></div>
      ${bookingTable(recent, invoices)}
    </section>`, html`<a class="btn btn-primary btn-sm" href="#/admin/new">${icon('plus')} New booking</a>`));

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-next]');
    if (!btn) return;
    if (btn.dataset.to === 'confirmed') { if (await confirmDialog(bookings.find((b) => b.id === btn.dataset.next))) go('#/admin'); return; }
    btn.disabled = true;
    try { await api.updateBooking(btn.dataset.next, statusPatch(bookings.find((b) => b.id === btn.dataset.next), btn.dataset.to)); toast('Status updated'); go('#/admin'); }
    catch (ex) { btn.disabled = false; toast(ex.message, 'error'); }
  });
}
