// Admin home: the work queue. One tab per step (Confirm, Collect, Set tests, Take payment, Upload, Send),
// every row with its one button; "All" finds any booking. Replaces the old dashboard, bookings and reports pages:
//   #/admin                      opens the first step with work in it
//   #/admin?tab=pay              a step; ?q= search; on "All": &when= &type= &status=
//   #/admin/bookings?...         old links: same page (status=… picks the matching tab)
//   #/admin/reports              old link: the Upload tab
import { html, render, $, money, fmtDate, todayISO, addDays, debounce, normalizePhone, statusBadge } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { rxOnly } from '../../items.js';
import { STAGES, stageOf, billOf } from '../../stage.js';
import { shell, whenText, testsText, redraw, rowsPage, moreRows, growRows } from './shared.js';
import { wireActions, stepButton } from './actions.js';
import { recurringMonth, monthOf } from '../../money.js';
import { lowStock } from '../../inventory.js';
import { labsOf } from '../../labs.js';
import { store } from '../../store.js';
import { mountAppCard } from '../../app-card.js';

const WHEN = [['all', 'Any date'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['upcoming', 'Upcoming'], ['week', 'Next 7 days'], ['past', 'Past']];
const STATUS = [['any', 'Any status'], ['pending', 'New'], ['confirmed', 'Confirmed'], ['sample_collected', 'Sample taken'], ['completed', 'Completed'], ['no_show', 'No-show'], ['ghosted', 'Unpaid'], ['cancelled', 'Cancelled']];
// old ?status= links → the step that shows them
const FROM_STATUS = { pending: 'confirm', confirmed: 'collect', remaining: '' };

export default async function todayPage(root, { query, params }) {
  setTitle('Today · Admin');
  const section = (params?.rest || '').split('/')[0];
  const [bookings, invoices, collectors, items, lines, expenses, stock, requests] = await Promise.all([
    api.listBookings(), api.listInvoices().catch(() => []), api.listCollectors().catch(() => []), api.listItems({ includeInactive: true }).catch(() => []),
    api.listRecurring().catch(() => []), api.listExpenses().catch(() => []), api.listStock().catch(() => ({ items: [], moves: [] })), api.listRequests().catch(() => []),
  ]);
  const today = todayISO();
  const invOf = (b) => invoices.find((i) => i.booking_id === b.id);
  const stageCache = new Map(bookings.map((b) => [b.id, stageOf(b, invOf(b), today)]));
  const st = (b) => stageCache.get(b.id);

  const oldStatus = query.get('status');
  const f = {
    tab: query.get('tab') || (section === 'reports' ? 'upload' : oldStatus && oldStatus in FROM_STATUS ? FROM_STATUS[oldStatus] : oldStatus ? 'all' : ''),
    q: query.get('q') || '',
    when: query.get('when') || 'all',
    type: query.get('type') || 'all',
    status: oldStatus && !(oldStatus in FROM_STATUS) && oldStatus !== 'all' ? oldStatus : query.get('st') || 'any',
    rx: query.get('tests') === 'none', // booked with a prescription, tests not set yet
    costs: query.get('costs') === 'todo', // reports this month without costs entered
  };

  const searchHit = (b) => {
    if (!f.q) return true;
    const q = f.q.toLowerCase(); const digits = normalizePhone(f.q);
    const hay = `${b.booking_no} ${b.patient_name} ${(b.items || []).map((l) => l.name).join(' ')}`.toLowerCase();
    return hay.includes(q) || (digits.length >= 4 && (b.phone || '').includes(digits));
  };
  // a report uploaded this month whose costs (sampler, materials, other lab) weren't entered
  const costsTodo = (b) => b.status === 'completed' && !b.costs_checked_at && monthOf((b.report_uploaded_at || '').slice(0, 10)) === monthOf(today);
  const inTab = (b, tab) => tab === 'all' || st(b).key === tab;
  const allFilters = (b) => {
    if (f.type !== 'all' && b.collection_type !== f.type) return false;
    if (f.status !== 'any' && b.status !== f.status) return false;
    if (f.rx && (b.items || []).length) return false;
    if (f.costs && !costsTodo(b)) return false;
    const d = b.slot_date;
    if (f.when === 'today' && d !== today) return false;
    if (f.when === 'tomorrow' && d !== addDays(today, 1)) return false;
    if (f.when === 'upcoming' && d < today) return false;
    if (f.when === 'week' && (d < today || d > addDays(today, 7))) return false;
    if (f.when === 'past' && d >= today) return false;
    return true;
  };
  const count = (tab) => bookings.filter((b) => inTab(b, tab) && searchHit(b)).length;

  // open on the first step with work for today (or earlier); else the first with anything at all
  if (!f.tab) {
    const now = (b) => b.slot_date <= today;
    f.tab = STAGES.map(([k]) => k).find((k) => bookings.some((b) => st(b).key === k && (k !== 'collect' || now(b))))
      || STAGES.map(([k]) => k).find((k) => bookings.some((b) => st(b).key === k)) || 'all';
  }

  // a few things worth a nudge (the rest is the tabs)
  const live = bookings.filter((b) => b.status !== 'cancelled');
  const todays = live.filter((b) => b.slot_date === today);
  const noCollector = (d) => live.filter((b) => b.collection_type === 'home' && b.slot_date === d && ['pending', 'confirmed'].includes(b.status) && !b.collector_id).length;
  const staleUnpaid = bookings.filter((b) => st(b).key === 'pay' && b.slot_date < addDays(today, -7)).length;
  const rxToRead = live.filter((b) => ['pending', 'confirmed', 'sample_collected'].includes(b.status) && rxOnly(b)).length;
  const emptyPkgs = items.filter((i) => i.type === 'package' && i.active && !(i.includes || []).length).length;
  const costsMissing = bookings.filter(costsTodo).length;
  const low = lowStock(stock.items, stock.moves, labsOf(store.settings));
  const overdue = recurringMonth(lines, expenses, monthOf(today), today).filter((r) => r.overdue).length;
  const openRequests = requests.filter((r) => r.status !== 'done').length;
  const notes = [
    [openRequests, `data request${openRequests === 1 ? '' : 's'} or complaint${openRequests === 1 ? '' : 's'} to answer: reply within 48 hours`, '#/admin/requests', 'shield'],
    [rxToRead, `prescription booking${rxToRead === 1 ? '' : 's'} to read: call the patient and set the tests`, '#/admin?tab=all&tests=none', 'file'],
    [noCollector(today), 'home visits today without a collector', `#/admin/routes?date=${today}`, 'home'],
    [noCollector(addDays(today, 1)), 'home visits tomorrow without a collector', `#/admin/routes?date=${addDays(today, 1)}`, 'home'],
    [staleUnpaid, 'samples over a week old, not paid: if the patient isn’t answering, open it and choose “Didn’t pay”', '#/admin?tab=pay', 'clock'],
    [low.length, `stock item${low.length === 1 ? '' : 's'} running low: ${low.slice(0, 3).map((x) => `${x.item.name} (${x.left} left)`).join(', ')}${low.length > 3 ? '…' : ''}`, '#/admin/stock', 'box'],
    [costsMissing, `report${costsMissing === 1 ? '' : 's'} this month without costs: who took the sample and what it used`, '#/admin?tab=all&costs=todo', 'box'],
    [overdue, `rent or salar${overdue === 1 ? 'y' : 'ies'} past the due day this month`, '#/admin/rent', 'rupee'],
    [emptyPkgs, `package${emptyPkgs === 1 ? '' : 's'} with no tests listed: add what ${emptyPkgs === 1 ? 'it includes' : 'they include'}`, '#/admin/tests?type=package&missing=tests', 'flask'],
  ].filter(([n]) => n);
  const revenue = invoices.flatMap((i) => i.payments || []).filter((p) => (p.paid_on || '').startsWith(today.slice(0, 7))).reduce((s, p) => s + Number(p.amount || 0), 0);

  render(root, shell('', 'Today', html`
    <p class="today-sub">${fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })} · <b>${todays.length}</b> visit${todays.length === 1 ? '' : 's'} today ·
      <a href="#/admin/invoices">${money(revenue)} received this month</a></p>
    ${notes.length ? html`<ul class="today-notes" aria-label="Worth a look">${notes.map(([n, t, href, ic]) => html`<li><a href="${href}">${icon(ic)}<b class="num">${n}</b> ${t}<span class="go">${icon('chevron')}</span></a></li>`)}</ul>` : ''}
    <div class="app-slot" data-app-slot></div>
    <div class="filter-bar card card-pad">
      <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
        <input id="td-q" type="search" placeholder="Name, phone or booking no…" aria-label="Search bookings" value="${f.q}" autocomplete="off" spellcheck="false"></div>
      <div class="chips-scroll stage-tabs" role="group" aria-label="Step">
        ${[...STAGES, ['all', 'All']].map(([k, t]) => html`<button class="chip" data-tab="${k}" aria-pressed="false">${t}<span class="chip-count" data-count="${k}"></span></button>`)}
      </div>
      <div class="filter-row" id="td-all" hidden>
        <label class="sr-only" for="td-when">Date</label>
        <select id="td-when" class="input">${WHEN.map(([k, t]) => html`<option value="${k}" ${f.when === k ? 'selected' : ''}>${t}</option>`)}</select>
        <label class="sr-only" for="td-status">Status</label>
        <select id="td-status" class="input">${STATUS.map(([k, t]) => html`<option value="${k}" ${f.status === k ? 'selected' : ''}>${t}</option>`)}</select>
        <div class="segmented" role="tablist" aria-label="Collection type">
          ${[['all', 'All'], ['home', 'Home'], ['lab', 'Lab']].map(([k, t]) => html`<button role="tab" data-type="${k}" aria-selected="${f.type === k}">${t}</button>`)}
        </div>
      </div>
    </div>
    ${f.costs ? html`<p class="notice" id="td-costs">${icon('box')} <span>Only reports this month without costs. Open one and choose “Enter costs & materials”. <button class="link-btn" data-all-costs>Show all</button></span></p>` : ''}
    ${f.rx ? html`<p class="notice" id="td-rx">${icon('file')} <span>Only bookings made with a prescription whose tests aren’t set yet. <button class="link-btn" data-all-tests>Show all</button></span></p>` : ''}
    <p class="muted small result-line" id="td-count" aria-live="polite"></p>
    <div id="td-list"></div>`));
  if (bookings.length) mountAppCard($('[data-app-slot]', root), 'admin'); // not on an empty first look

  const row = (b) => {
    const s = st(b); const bill = billOf(b, invOf(b));
    return html`<tr data-key="${b.id}"${s.late ? html` class="late"` : ''}>
      <td data-label="Booking" class="c-top"><a class="strong-link" href="#/admin/booking/${b.id}" translate="no">${b.booking_no}</a>${b.source === 'walkin' ? html`<span class="mini-tag">Walk-in</span>` : ''}</td>
      <td data-label="Patient"><b>${b.patient_name}</b><span class="sub">+91 ${b.phone}</span></td>
      <td data-label="When">${whenText(b)}<span class="sub">${icon(b.collection_type === 'home' ? 'home' : 'pin')} ${b.collection_type === 'home' ? 'Home' : 'Lab'}</span></td>
      <td data-label="Tests" class="tests-cell">${rxOnly(b) ? html`<span class="muted">From the prescription</span>` : testsText(b)}</td>
      <td data-label="Amount" class="num c-end">${money(bill.total)}${s.key === 'pay' && bill.paid ? html`<span class="sub">${money(bill.paid)} paid</span>` : ''}</td>
      <td data-label="Status" class="c-state">${statusBadge(b.status)}</td>
      <td class="row-actions">${stepButton(b, invOf(b))}</td>
    </tr>`;
  };
  const table = (list) => html`<div class="table-wrap"><table class="table admin-table card-rows">
    <thead><tr><th>Booking</th><th>Patient</th><th>When</th><th>Tests</th><th class="num">Amount</th><th>Status</th><th><span class="sr-only">Next step</span></th></tr></thead>
    <tbody>${list.map(row)}</tbody></table></div>`;

  const byWhen = (a, b) => (a.slot_date + (a.slot_time || '')).localeCompare(b.slot_date + (b.slot_time || ''));
  const draw = () => {
    for (const [k] of [...STAGES, ['all']]) {
      const n = count(k); const el = root.querySelector(`[data-count="${k}"]`); if (el) el.textContent = n ? ` ${n}` : '';
      const chip = root.querySelector(`[data-tab="${k}"]`);
      chip.classList.toggle('active', f.tab === k); chip.setAttribute('aria-pressed', f.tab === k);
      chip.hidden = k === 'set_tests' && !n && f.tab !== k; // a rare step: only when there is something
    }
    root.querySelectorAll('[data-type]').forEach((c) => c.setAttribute('aria-selected', c.dataset.type === f.type));
    $('#td-all', root).hidden = f.tab !== 'all';
    let list = bookings.filter((b) => inTab(b, f.tab) && searchHit(b) && (f.tab !== 'all' || allFilters(b)));
    // the work goes oldest first; "All" newest first, like a logbook
    list = f.tab === 'all' && f.when !== 'upcoming' && f.when !== 'week' && f.when !== 'today' && f.when !== 'tomorrow' ? list.sort((a, b) => byWhen(b, a)) : list.sort(byWhen);
    const label = f.tab === 'all' ? 'booking' : 'to do';
    $('#td-count', root).textContent = `${list.length} ${label === 'booking' ? `booking${list.length === 1 ? '' : 's'}` : 'to do'}${f.tab === 'pay' && list.length ? ` · ${money(list.reduce((s, b) => s + billOf(b, invOf(b)).due, 0))} due` : ''}`;
    let body;
    if (!bookings.length) { // a new lab: nothing to filter yet
      body = html`<div class="empty card card-pad"><div class="empty-icon">${icon('calendar')}</div><h2>No bookings yet</h2>
        <p>Bookings made on the website and the ones you enter at the lab show here, step by step: confirm, collect, payment, report.</p>
        <a class="btn btn-primary" href="#/admin/new">${icon('plus')} New booking</a></div>`;
    } else if (!list.length) {
      body = html`<div class="empty card card-pad"><div class="empty-icon">${icon('check')}</div><h2>${f.q || f.tab === 'all' ? 'Nothing matches' : 'All done here'}</h2>
        <p>${f.tab === 'all' ? 'Try another date or status.' : 'Pick another step above, or start a new booking.'}</p></div>`;
    } else if (f.tab === 'confirm' || f.tab === 'collect') { // by day, with missed days first
      const groups = [['Earlier days, still open', list.filter((b) => b.slot_date < today)], ['Today', list.filter((b) => b.slot_date === today)],
        ['Tomorrow', list.filter((b) => b.slot_date === addDays(today, 1))], ['Later', list.filter((b) => b.slot_date > addDays(today, 1))]].filter(([, l]) => l.length);
      body = groups.map(([t, l]) => html`<section class="day-group${t.startsWith('Earlier') ? ' late' : ''}"><h2 class="section-sub">${t} · ${l.length}</h2>${table(l)}</section>`); // open work: all of it
    } else body = html`${table(rowsPage('today', JSON.stringify(f), list))}${moreRows('today', list)}`;
    render($('#td-list', root), body);
    const p = new URLSearchParams();
    p.set('tab', f.tab);
    if (f.q) p.set('q', f.q);
    if (f.tab === 'all') { if (f.when !== 'all') p.set('when', f.when); if (f.type !== 'all') p.set('type', f.type); if (f.status !== 'any') p.set('st', f.status); if (f.rx) p.set('tests', 'none'); if (f.costs) p.set('costs', 'todo'); }
    history.replaceState(null, '', `#/admin?${p}`); // no re-render
  };
  draw();

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-more-rows]')) { growRows(root, 'today', draw); return; }
    const t = e.target.closest('[data-tab]'); if (t) { f.tab = t.dataset.tab; draw(); return; }
    const ty = e.target.closest('[data-type]'); if (ty) { f.type = ty.dataset.type; draw(); return; }
    if (e.target.closest('[data-all-costs]')) { f.costs = false; $('#td-costs', root)?.remove(); draw(); }
    if (e.target.closest('[data-all-tests]')) { f.rx = false; $('#td-rx', root)?.remove(); draw(); }
  });
  $('#td-when', root).addEventListener('change', (e) => { f.when = e.target.value; draw(); });
  $('#td-status', root).addEventListener('change', (e) => { f.status = e.target.value; draw(); });
  $('#td-q', root).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 150));
  wireActions(root, async (id) => { const b = bookings.find((x) => x.id === id); return { b, inv: b && invOf(b), collectors }; }, () => redraw());
}
