// Admin: reports — samples waiting for a report (upload right from the list) and recently uploaded ones.
import { html, render, $, money, fmtDate, fmtDateTime, toast, busy, debounce, normalizePhone, todayISO, addDays } from '../../ui.js';
import { labDay } from '../../invoice.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { store } from '../../store.js';
import { labById } from '../../labs.js';
import { dueOf } from '../../pricing.js';
import { shell, statTile, testsText, waTemplates } from './shared.js';

export default async function reportsPage(root, { query }) {
  setTitle('Reports · Admin');
  let [bookings, invoices] = await Promise.all([api.listBookings(), api.listInvoices().catch(() => [])]);
  const f = { tab: query.get('tab') === 'uploaded' ? 'uploaded' : 'waiting', q: query.get('q') || '' };
  const sent = new Set(); // bookings uploaded on this visit: show the WhatsApp button prominently
  const invOf = (b) => invoices.find((i) => i.booking_id === b.id || i.id === b.invoice_id);

  render(root, shell('reports', 'Reports', html`
    <div class="admin-stats" id="rp-stats"></div>
    <div class="filter-bar card card-pad">
      <div class="row filter-row">
        <div class="segmented" role="tablist" aria-label="Reports">
          <button role="tab" data-tab="waiting">Waiting for report</button>
          <button role="tab" data-tab="uploaded">Uploaded</button></div>
        <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
          <input id="rp-q" type="search" value="${f.q}" placeholder="Name, phone, booking no." aria-label="Search reports" autocomplete="off" spellcheck="false"></div>
      </div>
    </div>
    <p class="muted small result-line" id="rp-count" aria-live="polite"></p>
    <div id="rp-list"></div>`));

  const waiting = () => bookings.filter((b) => b.status === 'sample_collected' && !b.report_path)
    .sort((a, b) => (a.slot_date + (a.slot_time || '')).localeCompare(b.slot_date + (b.slot_time || '')));
  const uploaded = () => bookings.filter((b) => b.report_path)
    .sort((a, b) => (b.report_uploaded_at || '').localeCompare(a.report_uploaded_at || ''));

  const matches = (b) => {
    if (!f.q) return true;
    const q = f.q.toLowerCase(), digits = normalizePhone(f.q);
    return b.patient_name.toLowerCase().includes(q) || b.booking_no.toLowerCase().includes(q) || (digits.length >= 3 && (b.phone || '').includes(digits));
  };

  const dueTag = (b) => { const inv = invOf(b); const due = inv ? dueOf(inv) : 0; return due > 0 ? html`<span class="due-tag">Collect ${money(due)} at pickup</span>` : ''; };
  const reportWa = (b) => waTemplates(b, invOf(b)).find((t) => t.k === 'report');

  const card = (b) => {
    const lab = labById(store.settings, b.lab_id);
    const done = !!b.report_path;
    const wa = reportWa(b);
    return html`<li class="card report-item" id="rp-${b.id}">
      <div class="report-info">
        <b><a href="#/admin/booking/${b.id}">${b.patient_name}</a></b>
        <span>${testsText(b, 3)}</span>
        <span class="muted small"><span translate="no">${b.booking_no}</span> · sample ${fmtDate(b.slot_date)}${lab ? ` · ${lab.name}` : ''}${b.phone ? ` · +91 ${b.phone}` : ''}</span>
        ${done ? html`<span class="sub ok">${icon('check')} Uploaded ${fmtDateTime(b.report_uploaded_at)}</span>` : ''}
        ${dueTag(b)}
      </div>
      <div class="report-act">
        <form class="rp-upload" data-up="${b.id}" novalidate>
          <label class="btn btn-sm ${done ? 'btn-ghost' : 'btn-outline'} file-pick">${icon('file')} <span data-fname>${done ? 'Replace file…' : 'Choose file…'}</span>
            <input type="file" name="file" class="sr-only" accept="application/pdf,image/*" aria-label="Report file for ${b.patient_name}, ${b.booking_no}"></label>
          <button class="btn btn-sm btn-primary" type="submit">${icon('download', 'flip')} ${done ? 'Replace' : 'Upload'}</button>
        </form>
        <div class="row" style="gap:6px">
          ${done ? html`<button class="btn btn-sm btn-outline" data-view="${b.id}">View</button>` : ''}
          ${done && wa && b.phone ? html`<a class="btn btn-sm ${sent.has(b.id) ? 'btn-wa' : 'btn-ghost'}" href="${wa.href}" target="_blank" rel="noopener">${icon('whatsapp')} Tell patient</a>` : ''}
        </div>
      </div>
    </li>`;
  };

  const draw = () => {
    const w = waiting(), u = uploaded();
    const all = f.tab === 'waiting' ? w : u;
    const list = all.filter(matches);
    const shown = f.tab === 'uploaded' && !f.q ? list.slice(0, 50) : list;
    const today = todayISO();
    render($('#rp-stats', root), html`
      ${statTile('Waiting for report', w.length, '', w.length ? 'warn' : '')}
      ${statTile('Waiting over 2 days', w.filter((b) => b.slot_date < addDays(today, -2)).length)}
      ${statTile('Uploaded today', u.filter((b) => b.report_uploaded_at && labDay(b.report_uploaded_at) === today).length, '', 'ok')}`);
    $('#rp-count', root).textContent = f.tab === 'waiting'
      ? `${list.length} sample${list.length === 1 ? '' : 's'} waiting${f.q ? ' (filtered)' : ''}`
      : `${list.length} report${list.length === 1 ? '' : 's'}${shown.length < list.length ? `, latest ${shown.length} shown — search to find older ones` : ''}`;
    render($('#rp-list', root), shown.length ? html`<ul class="report-list">${shown.map(card)}</ul>`
      : html`<div class="empty card card-pad"><h2>${f.q ? 'Nothing matches' : f.tab === 'waiting' ? 'All caught up' : 'No reports yet'}</h2>
          <p>${f.tab === 'waiting' ? 'Bookings marked “Sample collected” appear here until their report is uploaded.' : 'Uploaded reports appear here, newest first.'}</p></div>`);
    root.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === f.tab));
    const p = new URLSearchParams();
    if (f.tab !== 'waiting') p.set('tab', f.tab);
    if (f.q) p.set('q', f.q);
    history.replaceState(null, '', `#/admin/reports${p.size ? `?${p}` : ''}`);
  };
  draw();

  $('#rp-q', root).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 150));
  root.addEventListener('change', (e) => {
    if (e.target.name !== 'file') return;
    const name = e.target.files[0]?.name;
    const out = e.target.closest('label').querySelector('[data-fname]');
    if (name) out.textContent = name.length > 24 ? `${name.slice(0, 21)}…` : name;
  });
  root.addEventListener('click', async (e) => {
    const tab = e.target.closest('[data-tab]'); if (tab) { f.tab = tab.dataset.tab; draw(); return; }
    const v = e.target.closest('[data-view]');
    if (v) {
      const b = bookings.find((x) => x.id === v.dataset.view);
      const w = window.open('', '_blank');
      try { const url = await api.reportUrl(b); if (w) { w.opener = null; w.location = url; } else location.href = url; }
      catch (ex) { w?.close(); toast(ex.message, 'error'); }
    }
  });
  root.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-up]'); if (!form) return;
    e.preventDefault();
    const file = form.elements.file.files[0];
    if (!file) { toast('Choose the report file first', 'error'); form.elements.file.closest('label').focus?.(); return; }
    if (file.size > 10 * 1024 * 1024) { toast('Please use a file under 10 MB', 'error'); return; }
    const b = bookings.find((x) => x.id === form.dataset.up);
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Uploading…');
    try {
      // uploading the report finishes the booking (same as the booking page's default)
      const saved = await api.uploadReport(b, file, b.status === 'sample_collected' ? { status: 'completed' } : {});
      bookings = bookings.map((x) => (x.id === saved.id ? saved : x));
      sent.add(saved.id);
      const inv = invOf(saved); const due = inv ? dueOf(inv) : 0;
      toast(due > 0 ? `Report uploaded. Collect ${money(due)} when ${saved.patient_name.split(' ')[0]} picks it up.` : `Report uploaded for ${saved.patient_name}`);
      if (f.tab === 'waiting') { f.tab = 'uploaded'; f.q = saved.booking_no; $('#rp-q', root).value = f.q; }
      draw();
      root.querySelector(`#rp-${saved.id} .btn-wa`)?.focus();
    } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
  });
}
